# Shared application contracts

`shared/types.ts` and `shared/services.ts` are the source of truth. `src/api.ts` implements the typed asynchronous HTTP client. `server/core/services.ts` composes the feature implementations. The frontend does not select mock versus real services; feature owners replace their own implementations in place.

## Representations

- IDs are stable strings. Seed IDs are readable; new records use UUIDs.
- Calendar dates are `YYYY-MM-DD` in `StudentProfile.timezone` (`America/Toronto`). The demo starts on `2026-10-19`; all current-date logic reads `StudentContext.today`.
- Timestamps are ISO 8601 with a UTC offset; availability uses 24-hour `HH:mm` and weekday 1=Monday through 7=Sunday.
- Durations are nonnegative integer minutes. Confidence and difficulty are integers from 1–5. Grades, target grades and assessment weights use 0–100 percentages.
- Assessments have fixed `dueDate`; commitments have fixed start/end timestamps. These are separate from flexible study allocations.
- A timed `StudySession` has `mode: 'timed'`, date, start/end and durationMinutes. A flexible session has `mode: 'flexible'`, date and durationMinutes, with no invented time slot.
- Every session has `planned`, `completed` or `missed` status. StudyLog records actual minutes and the reported result independently of the plan. Completed/past sessions and logs survive regeneration.
- Course currentGrade is the weighted average of graded assessments only. Null grades are ungraded, not zero. AcademicProgress.averageGrade is the simple mean of course currentGrade values in this mock.

## Domain records

| Type | Required fields (optional marked `?`) |
|---|---|
| StudentProfile | id, name, timezone, semesterStart, semesterEnd, preferredSessionMinutes, studyPreference (`morning/afternoon/evening`) |
| Course | id, code, name, color, difficulty, confidence, currentGrade, targetGrade |
| Assessment | id, courseId, title, dueDate, weightPercent, gradePercent (number or null) |
| AcademicGoal | id, courseId, targetGrade, weeklyMinutes |
| Availability | id, weekday, startTime, endTime |
| Commitment | id, title, start, end |
| StudySession | id, courseId, assessmentId?, date, durationMinutes, status, title, mode; start/end for timed sessions |
| StudyLog | id, sessionId, date, actualMinutes, status (`completed/missed`), confidence? |
| DailyCheckIn | id, date, confidence (course ID → 1–5), note |
| DailyBriefing | id, date, text, plannedMinutes, completedMinutes |
| ScheduleChange | id, sessionId, before (session or null), after (session or null), reason |
| ScheduleChangeProposal | id, sourceRevision, reason, changes, severity (`minor/major`), status (`pending/applied`), unscheduledMinutes |

StudentContext contains revision, today, profile, courses, assessments, goals, availability, commitments, sessions, logs, checkIns and proposals. All consumers refetch it after mutations. Polling every two seconds also picks up changes from a separate adapter call.

## Exact service inputs and outputs

Each call takes one input object and returns a Promise of the output. One demo student is implicit; no student ID parameter or authentication is required.

| Method | Input | Output / mock behavior |
|---|---|---|
| getStudentContext | `{}` | `StudentContext` snapshot |
| updateStudentProfile | `{patch: {name?, preferredSessionMinutes?, studyPreference?}}` | Saved `StudentProfile`; identity, dates and timezone stay fixed |
| importSyllabus | `{filename: string, pdfBase64: string}` | `{course: Course, assessments: Assessment[], source: 'mock'|'ai', warnings: string[], draft?: SyllabusDraft}`; real PDF + AI preview, never persists; incomplete values retained in draft (see extension below) |
| generateSemesterPlan | `{start: LocalDate, end: LocalDate}` | Persisted `ScheduleChangeProposal`; mock illustrates a future allocation move, not full semester generation |
| getSchedule | `{start: LocalDate, end: LocalDate}` | `{sessions: StudySession[], commitments: Commitment[], assessments: Assessment[]}` within inclusive date range; commitments overlap the range |
| logStudySession | `{sessionId: string, actualMinutes: number, status: 'completed'|'missed', confidence?: number}` | Persisted `StudyLog`; updates session result and optional course confidence |
| submitCheckIn | `{date: LocalDate, confidence: Record<string,number>, note: string, reports: StudyReport[]}` | `{checkIn: DailyCheckIn, proposal: ScheduleChangeProposal}`; atomic save of reports, confidence, check-in and mock pending major proposal |
| updateAvailability | `{availability: Availability[]}` | Saved `Availability[]`; replaces the list; does not reschedule by itself |
| recordGrade | `{assessmentId: string, gradePercent: number}` | Saved `Assessment`; updates course weighted currentGrade |
| updateAcademicGoal | `{goalId: string, targetGrade: number, weeklyMinutes: number}` | Saved `AcademicGoal`; also updates course targetGrade |
| previewScheduleChanges | `{reason: string}` | Persisted `ScheduleChangeProposal`; active sessions stay unchanged |
| applyScheduleChanges | `{proposalId: string, approved: boolean}` | Applied `ScheduleChangeProposal`; rejects stale or unapproved major changes |
| getDailyBriefing | `{date: LocalDate}` | `DailyBriefing` derived from current sessions/logs; deterministic text |
| getAcademicProgress | `{}` | `{completedMinutes, plannedMinutes, completedSessions, averageGrade}` |

`StudyReport` has the same fields as logStudySession input. Session reports accept only past/current planned sessions and can be submitted once per session. Missed sessions must have zero actual minutes. Check-in dates must equal the current local date. Unknown references fail. Profile names are 1–100 characters; session preference is 5–240 minutes; general minute inputs are 0–10080; notes are at most 2000 characters. Availability end must be later than start. Range start must be no later than end.

Syllabus input is JSON base64 (not multipart), filename ending `.pdf`, maximum 10 MB in UI and approximately 14 million base64 characters at API. The server validates and parses the actual PDF with pdf-parse before calling OpenAI; scanned/image-only PDFs require manual entry or an externally OCR-processed document.

## State, approval and history

The server is authoritative. All writes use `Store.mutate`, which serializes writes, clones before mutation, rolls back validation failures and persists via lowdb atomic writes. Each successful mutation advances the global revision. Reads return clones. One process owns each database file; never run multiple API instances against it.

Preview persists a proposal without changing active sessions. `sourceRevision` matches the state revision after preview is saved. Any later mutation makes a pending proposal stale; request a new preview. Applying an already applied proposal returns it without applying its changes again (the wrapper still advances the revision).

The foundation mock moves the first future planned flexible allocation one day later, never beyond semesterEnd. It always produces a major proposal, possibly with no changes if no eligible session remains. Its output is a fixture for integration, not a capacity-aware schedule. The full engine must respect availability, commitments and semester boundaries, and report unscheduledMinutes rather than overbook.

B also keeps two internal exports stable for C's atomic check-in orchestration: `preview(state: StudentContext, reason: string): ScheduleChangeProposal` and `apply(state: StudentContext, proposalId: string, approved: boolean): ScheduleChangeProposal`. These mutate the supplied draft only and perform no disk writes. Call them inside `Store.mutate`; preview sets sourceRevision to the revision after that transaction commits. Do not call an asynchronous service mutation from inside another mutation.

The agreed full-engine default is: a minor change moves at most one future timed session within the same day by no more than 30 minutes, preserves its duration, and creates no conflicts. Other changes are major. B implements classification and C's check-in orchestration applies minor proposals automatically; major proposals remain pending until explicit approval. The foundation demonstrates the major path only. Application services keep this policy common to voice and UI.

## HTTP and errors

All services use `POST /api/services/<exactMethodName>` with the input as the JSON body. Success is `{data: <output>}`. Failure is `{error: {code, message}}` with HTTP 400 for domain/input errors, 404 for unknown references/services and 500 for unexpected failures. The client throws an Error containing code and message. HTTP input uses Zod schemas in `server/core/validation.ts`; adapters calling server services directly must validate equivalent inputs first.

Typical codes: `INVALID_INPUT`, `NOT_FOUND`, `APPROVAL_REQUIRED`, `STALE_PROPOSAL`, `HISTORY_PROTECTED`, `ALREADY_LOGGED`, `FUTURE_SESSION`, `INVALID_DATE`, `DUPLICATE_REPORT`. A failed compound check-in leaves the entire state unchanged.

`GET /api/health` returns `{ok:true,mode:'mock'}`. Outside production, `POST /api/dev/advance-day` advances today by one date and `POST /api/dev/reset` replaces demo data while retaining a monotonic revision. They return `{data: LocalDate}`. UI clock controls appear only in Vite development mode. Advancing the clock does not silently mark sessions missed.

## VoiceOS boundary

Developer C first verifies the actual hackathon integration method and credentials. No VoiceOS SDK, endpoint or transport is assumed. `src/features/voice/VoicePanel.tsx` is a replaceable mock command surface receiving `ApplicationServices`; server-side adapter code belongs in C's accountability directory until its transport is known.

Map recognized intent to an existing typed service: study report → logStudySession; evening check-in → submitCheckIn; availability → updateAvailability then preview; grades → recordGrade then preview; briefing → getDailyBriefing; progress → getAcademicProgress. Read context to resolve a spoken course/session name to a stable ID. Validate structured inputs and ask for clarification for ambiguous names. Require an explicit confirmation before applying a major proposal. Never duplicate scheduling logic, bypass the persistence store, or expose credentials to the frontend. A remote provider may need a tunnel; add it only once the real transport requires it.

## Semester and editing extensions

The existing 14 services remain callable. Eight additional typed methods are defined in shared/services.ts:

| Method | Input | Output |
|---|---|---|
| listSemesters | `{}` | `Semester[]` |
| createSemester | `{label,start,end}` | `Semester` with UUID; does not select it |
| selectSemester | `{id}` | Selected `StudentContext` |
| updateSemester | `{label,start,end}` | Saved `Semester`; dates must contain existing assessments/history |
| saveCourse | `{id?,code,name,color,difficulty,confidence,targetGrade}` | Created/updated `Course`; creates a goal for a new course |
| saveAssessment | `{id?,courseId,title,dueDate,weightPercent}` | Created/updated `Assessment`; new grade is null |
| saveDocument | `{id?,courseId,title,filename?,base64?}` | Saved `CourseDocument`; new files require bytes/name; omit bytes to rename |
| removeDocument | `{id}` | `{removed:true}`; assessments remain |

StudentContext now includes `semester:{id,label,start,end}` and `documents:CourseDocument[]`. Documents have id, courseId, title, filename, size, uploadedAt and a server-generated blob identifier. Raw file bytes stay outside the JSON database. `GET /api/documents/:id` downloads an attachment in the active term as application/octet-stream. All files are downloads rather than inline executable content. File replacement keeps the document ID, and orphaned old blobs are retained locally.

Database v2 wraps independent contexts in `{version:2,activeId,revision,terms}`. Legacy data is migrated once and preserved. Study preferences and availability belong to the term; student name is shared across terms. Every mutation increments the global revision, so selection and edits make earlier proposals stale. `Store.scope(id)` checks the expected active semester inside the serialized transaction. The typed client sends `X-Semester-Id` for calls; mismatches reject with `SEMESTER_CHANGED` instead of saving into another term. Context reads discover the active term. Other clients should bind writes to the context's semester ID. The active term is local-server-wide for this single-student demo.

New terms start with empty records and use the live date in the profile timezone. Blank-term briefing and progress return valid empty results. Availability rejects duplicate IDs, overlapping ranges, and reversed ranges. Deadline changes require a new schedule preview. Manual course and assignment creation works independently of extraction.

## AI syllabus preview extension (approved integration change)

`importSyllabus({filename:string,pdfBase64:string}): Promise<SyllabusResult>` now parses a real PDF and uses server-side OpenAI structured output. It never persists or changes revision. The response keeps `course`, `assessments`, `source:'ai'`, and `warnings`, adding optional `draft: {courseName:string|null,courseCode:string|null,assessments:{title:string,dueDate:LocalDate|null,weightPercent:number|null}[],warnings:string[]}`. Draft retains all incomplete rows. Legacy `assessments` includes only complete rows. Preview IDs are temporary; on confirmation use the IDs returned by `saveCourse` and `saveAssessment`, not preview IDs. Missing course name/code are empty strings in the legacy preview course and must be corrected before saving.

No service names or request signatures change. Student corrects/excludes incomplete rows, then the UI calls existing `saveCourse`, `saveAssessment`, `saveDocument`. New courses already get a 240-minute weekly AcademicGoal with the selected targetGrade; extraction defaults are target 85, difficulty/confidence 3, currentGrade 0. No dates or weights are filled with defaults. Course creation, assessment writes and document storage are separate Store transactions, with UI retry IDs retained after partial failure. Generation/approval remain unchanged.

Requires `OPENAI_API_KEY` on the server; optional `OPENAI_SYLLABUS_MODEL` defaults to `gpt-4o-mini`. Missing config is `AI_NOT_CONFIGURED`; provider/network/schema failures return `AI_PROVIDER_ERROR`, `AI_UNAVAILABLE`, `AI_INVALID_OUTPUT`. Invalid/unreadable, scanned and oversized text PDFs return `INVALID_INPUT`, `INVALID_PDF`, `NO_PDF_TEXT`, `PDF_TOO_LONG`. Credentials and provider error bodies are never returned. Maximum PDF size stays 10 MB; extracted text limit is 120,000 characters; no OCR support in this demo.

## Final academic pass (reserved with user for A/C)

This section supersedes the foundation/mock scheduling descriptions above. No service names or response types changed.

- `updateAvailability({availability, commitments?: Commitment[]})`: optional complete replacement of fixed commitments; omission preserves them. Empty array explicitly clears future commitments. IDs must be unique and offset timestamps must have end after start. Past commitments are protected. HTTP validation accepts at most 200 commitments. The response remains `Availability[]`.
- `saveCourse({...existingFields,currentGrade?:number})`: optional 0–100 current grade for a manual starting grade. Omission preserves an existing grade, or defaults a new course to zero. `recordGrade` subsequently recomputes current grade from graded assessments; manual current grade is not a grade forecast.
- Rest days use the existing model: omit all availability windows for the weekday. No new profile field.
- Profile study preferences, availability/commitments, course/assessment edits, grades and goals persist a preview atomically when a calendar/history or applied plan exists. The existing response is unchanged; refetch context to find its latest proposal. Empty onboarding workspaces still require initial generation. Saving multiple edits creates intermediate stale previews; review the latest one only. Minor/no-change edit proposals apply atomically in the same transaction. An explicit `previewScheduleChanges` after the last edit remains supported.
- `submitCheckIn` calls academic `adaptAfterCheckIn` atomically. Minor/no-change proposals are applied in that transaction; major proposals remain pending. Free-text notes are context only, not parsed instructions. Use existing structured course/profile/availability services for circumstances, then submit the check-in. Missed-day reporting uses one report per past/current session. Future planned sessions cannot be logged as work ahead; report additional actual minutes on a current/past session.
- Extra minutes offset outstanding catch-up in the same course before reducing future weekly demand. Recovery is not charged twice; earlier weekly credits are reconciled when the date advances. This remains a greedy current-context planner, not an optimizer or a historical goal ledger. Completed sessions, logs and assessment deadlines are never changed by preview/apply.
- `getDailyBriefing` retains its fields and now includes today's sessions/times, next-seven-day deadlines, priority courses and reasons, outstanding catch-up and unreported past work. It uses academic `academicBriefing`; no VoiceOS transport changes.

New terms start with empty records and use the live date in the profile timezone. Blank-term briefing and progress return valid empty results. Availability rejects duplicate IDs, overlapping ranges, and reversed ranges. Deadline changes require a new schedule preview. Manual course and assignment creation works independently of extraction mocks.

## Voice commitment contract (Developer C handoff)

`addCommitment(input: {title: string; start: Timestamp; end: Timestamp}): Promise<Commitment>` is available through `POST /api/services/addCommitment` and the typed frontend client. Titles are trimmed, required and limited to 200 characters. Start/end must be valid ISO datetimes with an explicit offset or Z; end must be strictly later than start by absolute time. The server supplies a stable UUID and persists the commitment in the active semester through the single writer. When a calendar/history exists, the service creates a preview atomically and applies permitted minor/no-change proposals; major changes still require explicit approval. Adapters reuse that preview rather than creating another. Empty onboarding workspaces still require generation. removeCommitment is deferred.

Voice HTTP writes should send `X-Semester-Id` from the most recent getStudentContext response so an in-flight command cannot land in another semester. The service count is now 23 (14 original, 8 workspace/editing extensions, 1 commitment service).

The current calendar UI polls context every two seconds and displays commitments as timed events. Major proposals appear inline in Upcoming. VoiceExperience is currently the rendered browser speech/waveform component in Developer A's directory; VoicePanel's existing props are retained, but VoicePanel is no longer mounted by App. Developer C's MCP stdio integration can update the same HTTP services independently. Connecting its transcript stream to the animated UI is a separate UI/transport integration step.

## Voice/engine integration contracts

The original 23 ApplicationServices signatures remain unchanged. VoiceOS has 13 tools; browser fallback commands are handled by POST `/api/voice/command` with `{text,conversationId,semesterId}` and respond with `{data:<tool result>}`. This is a transport/controller endpoint over existing services, not another data store or scheduler. Browser conversations are serialized, semester-bound, and limited to 100 recent conversations in process memory. MCP tool calls are serialized per MCP session. No scheduling decision is duplicated in either adapter.

The real engine is active. Calls to submitCheckIn return the proposal created in their Store transaction; adapters settle that returned proposal directly. They do not preview a second time. Calls to previewScheduleChanges must resolve before applyScheduleChanges; sourceRevision anticipates the committed mutation. Academic updates are immediately persisted, but major scheduling changes stay pending. An intervening mutation invalidates a proposal and approval regenerates it for a fresh confirmation.

## Final B/main integration semantics

Voice grade, goal, availability and commitment handlers reuse the new proposal returned through refreshed context (new ID and matching revision). Check-in/confidence handlers keep their returned proposal. Standalone study reports explicitly request one preview, including full/extra minutes, so work ahead can remove unnecessary allocations. Explicit replans and stale approvals still regenerate through the shared engine; stale major proposals require fresh approval. Only the latest proposal is shown inline, avoiding older stale suggestions after a newer proposal auto-applies.

Intentional breaks are availability/commitments, not missed logs. Actual study is recorded in StudyLog.actualMinutes; extra time on current/past sessions can credit future obligations. Contracts have no separate intentionally deferred task status or completed-assignment credit: session status alone does not prove all planned minutes were studied, and assessment grade is distinct from study time. Do not invent logged minutes or treat a break as completed work. Weekly goals still apply to a course after an assessment is graded; this is not a historical academic-task ledger.

## Final synchronization: VoiceOS syllabus preview bridge

This supersedes earlier 13-tool/OpenAI-only syllabus descriptions. All existing application services remain callable. Two MCP tools are additive: read_pending_syllabus (parsed text) and stage_syllabus_review (validated interpretation for human review), for 15 total. The original importSyllabus OpenAI service remains optional and unchanged.

POST /api/voice/syllabus/upload accepts the existing filename/pdfBase64 fields plus semesterId; read accepts semesterId and optional draftId; review accepts semesterId, draftId and the existing validated SyllabusDraft shape; status accepts semesterId/draftId and returns a nullable SyllabusResult. These transport endpoints retain at most ten temporary previews, expire after 30 minutes/API restart, enforce the active semester and do not write student records. Interpretation treats PDF contents as untrusted data. Missing/ambiguous dates and weights remain null. The UI polls for a staged result, then uses existing saveCourse/saveAssessment/saveDocument services only after explicit confirmation. Generation and major approval remain through the common engine. No second writable database, alternate scheduler or provider key is introduced. See INTEGRATION_HANDOFF.md for verification boundaries.

## Hosted MCP transport

The main Express app serves Streamable HTTP MCP at `/mcp`, reusing the local bridge transport and tool handlers. Each session has its own adapter and semester binding; API requests still reach the same serialized Store writer. Unknown/expired session IDs return HTTP 404 so clients can reconnect. Sessions are bounded and idle sessions are reclaimed. ApplicationServices signatures and major-approval rules are unchanged. Hosted MCP requires a private MOTION_MCP_TOKEN through the Authorization: Bearer header. Missing or invalid credentials are rejected; production MCP is disabled if no token is set. The separate demo website/API remains a shared demo, not private student storage.

## Cursor and voice calendar edits

`editCalendarEvent({kind: 'study'|'commitment'|'assessment', id?, title?, courseId?, start, end, expectedRevision, confirmed?})` is the 24th service. The original 23 signatures remain unchanged. All edits are semester-scoped Store transactions and reject stale revisions. Dates use the profile timezone. Past/completed study sessions, past commitments and graded/past assessments are protected. Study placement returns an exact major proposal, validates through B's existing engine (availability, overlaps, assessment deadlines and capacity), and does not mutate sessions until a subsequent committed `applyScheduleChanges({approved:true})`. Pointer Save explicitly approves the displayed placement; preview resolves before apply. Flexible sessions can be placed without duplicating their IDs. Commitments/assessments require confirmed=true for an explicit user edit; dependent major study changes stay pending. New timed assessments are still created through course assessment editing; this service moves existing ones only.

VoiceOS now exposes 16 tools. `edit_calendar_event` reads existing IDs from overview/schedule, returns exact study proposals for `approve_schedule_change`, and requires read-back then confirmed=true plus expectedRevision for commitments/assessments. It never runs a redundant replan over an exact placement. Refreshing stale manual proposals revalidates that same placement for new approval. Browser dictation supports explicit study move/extend/shorten/add phrases through this same tool; ambiguous sessions require clarification. No scheduler or student state lives in the frontend.

## Unified assistant, event notes and calendar connections

Mr. Motion opens the single top assistant panel; its separate conversation bubble is removed. Replies and confirmation/approval actions stay in the top panel. Dictation Mode alone exposes browser narration. The two choices are Female (Google US English) and Male (Google UK English Male); unavailable Google voices are reported rather than silently substituted. VoiceOS Agent Mode keeps its own speech UI.

Optional per-event notes live in `StudentContext.eventNotes` keyed by `study:<id>`, `commitment:<id>` or `assessment:<id>`. `saveEventNotes({kind,id,notes,expectedRevision})` is the 25th additive service, validates existing events/revision and limits notes to 4000 characters. It can annotate historical events without changing times/logs. `editCalendarEvent` accepts optional notes atomically with its existing edit/proposal transaction. Notes survive engine regeneration because they are stored separately from allocation snapshots; notes for removed event IDs are retained. Existing 24 services remain callable and all original signatures remain compatible.

Calendar transport routes under `/api/calendar` are browser-bound OAuth adapters, not a new scheduling engine or student store. Google/Outlook export only applied shared planner data to dedicated provider calendars; their connection secrets remain server-side and are never returned in status. Write routes enforce Origin plus the HttpOnly session cookie. OAuth callbacks enforce one-time state/PKCE and the semester binding. Sync is one-way while the app is open; `.ics` exports are snapshots. See CALENDAR_SETUP.md for registration, consent scopes and runtime/verification limits.

Calendar editing fix: changing an event's start time/date keeps its duration and updates the end automatically. Full-calendar study edits use the existing allocator with the requested session reserved first, rather than rejecting overlaps with other planned/flexible study work. Additional changes are previewed in the event editor and require Approve adjusted plan. Fixed commitments, assessments, completed sessions and history remain protected. The editor refreshes the revision before saving and rebases only when the event itself is unchanged, so unrelated profile/note updates no longer force reopening. Actual concurrent changes to the same event still require review. Manual sessions retain an optional `manual` flag; normal replans preserve their duration and prefer their current time when constraints still permit it. Changing availability/fixed commitments can still propose moving them, subject to the existing approval rules.

Manual study placements (`manual: true`) override recurring availability for that event only. Validation and allocation reserve their actual time without adding outside-hours capacity for generated work. They remain subject to fixed events, completed study, semester bounds and assessment deadlines. Removing recurring availability alone does not undo an explicitly placed event; new fixed conflicts can still trigger a reviewed adjustment.

Cursor drag/resize release explicitly authorizes its placement and dependent study reflow. The frontend refetches context, rejects same-event or workspace changes, submits editCalendarEvent with the latest revision, awaits its committed preview, then applies the returned proposal with approved=true. No service signature changes. Detailed form edits retain their existing review flow; voice approvals are unchanged.

VoiceOS exposes 25 bounded MCP tools over the existing 25 ApplicationServices contracts; no service names or types changed. Nine added tools: get_workspace, update_profile, save_course, save_assessment, save_event_notes, manage_document, manage_semester, generate_semester_plan and remove_commitment. These call shared services through the same HTTP writer, reuse only newly produced previews, and preserve major approval requirements. Existing timed assessment date moves use edit_calendar_event to keep dates/times consistent. Workspace reads omit document blob paths and file bytes. No arbitrary code, database, credential or OAuth permission tool is exposed.

VoiceOS manage_document now accepts upload/replace in addition to rename/remove through existing saveDocument, with actual base64 bytes and a 10 MB limit. It does not gain arbitrary filesystem access or bypass browser file selection/provider consent. Existing service contracts are unchanged. Dictation adds optional agenda presentation cards, built only from shared context and existing schedule responses, and remembers the last course/note target within its bounded semester conversation. MCP server instructions identify Mr. Motion and request context-aware conversation while preserving explicit approvals/history.

The hosted MCP adapter can observe successful tools and expose a bounded derived display cache through GET /api/voice/activity (semesterId and cursor). No ApplicationServices contract changes. The cache holds up to 100 recent presentation results, expires them from reads after 30 minutes, omits input arguments/file bytes/credentials, and does not mutate Store or proposals. Initial browser reads establish a cursor baseline; the website appends new results to its existing thread without replaying browser speech. Observer failures cannot turn a completed academic write into an apparent failed tool. This remains a shared demo presentation feed, not private chat history or a VoiceOS backend API.

Production Store reads derive today/currentTime from the live clock in profile.timezone. currentTime is optional read-only response metadata. Date rollover changes the effective revision once, making previous-day proposals stale; ordinary clock ticks do not change revisions. Mutations commit the current date through the existing Store transaction before validation. New/future semesters use the real today, not their start date. Tests can explicitly use openStore({dateMode: stored}) via its options parameter; the HTTP fixture switch is honored only with NODE_ENV=test. VoiceOS exposes 26 tools; reply_in_motion is presentation-only and never mutates academic state.

## Reviewed PDF imports and course icons

The current import flow supersedes the earlier sequential-save and VoiceOS-default descriptions. The original filename and pdfBase64 request still invokes the AI preview. The web form sends mode `local` for a read-only preview. Unresolved fields stay null in draft.assessments, with optional page evidence. Only `mode: 'confirm'` accepts a review with semesterId, requestId (UUID), optional existingCourseId, course identity and selected assessment rows. Use a new requestId for each PDF and reuse it on retries. Confirmation rechecks the semester, file, duplicates, dates and weights before committing related records together. A repeated identical submission returns the saved result while the original document is present. Existing grades and goals are preserved. Major scheduling proposals still require approval.

The optional Course.icon and saveCourse icon field use the allowlist in shared/types.ts. Absent or auto selects a subject-based icon. Clients that omit this field on update preserve the current choice.

## Account and workspace updates
The browser uses an HttpOnly session for protected API routes. MCP uses its own bearer token. The health endpoint remains public. updateWorkspace merges only provided preferences without invalidating plan previews. requestDeletion stages a revision-bound prompt, never a write to academic records. POST /api/erase requires a browser session, current semester, revision and typed confirmation. Deleting the last term creates an empty term.

## Local syllabus review

Each file uses the existing importSyllabus call. A local preview may return draft.guide with sections (title and lines) and pending assessments (title, nullable weightPercent and optional source). Confirmation derives the guide server-side, stores it on the course document, and creates calendar deadlines only from reviewed rows. Replacing the original clears its guide. Previously saved documents can omit this field.

## Public and authenticated browser routes

The public homepage at `/` has a fictional, interactive week and does not fetch student context. Changes to the sample week are confined to the current page. The public `/founders` route is available through the footer and supports direct visits. `/login` reuses the account form and `/app` opens the existing planner behind the session check. Login and planner paths support direct visits and refreshes. Unauthorized planner visits and expired sessions return to `/login`; sign-out returns to `/`.

The Google and Outlook provider callback URLs remain `/api/calendar/callback/:provider`. The callbacks send the browser to `/app?calendar=connected` or `/app?calendar=permission_failed`. Legacy links using the same status on `/` route to the planner. The status survives sign-in when needed.
