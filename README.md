<p align="center">
  <img src="images/Motion Banner.png" alt="Motion" width="100%">
</p>

## Motion · Adaptive Academic Planner

React + Vite + TypeScript with one Express API, lowdb persistence and TanStack Query. The adaptive academic engine, VoiceOS MCP integration and optional AI syllabus extraction share the same student context.

See the project here: https://motionai-a1p8.onrender.com/

## Import a syllabus

Choose **Courses → Import syllabus** and select or drop one PDF (up to 10 MB and 100 pages). Motion reads the file on the application server without an AI key. Check the source text beside each assessment, correct or exclude flagged items and select **Confirm & save course**. Choose an existing course to keep its grades and goals. For scanned files, enter the details manually or upload a searchable copy. The optional VoiceOS and OpenAI readers send extracted text to the chosen provider.

The course, included deadlines, study goal for a new course and original PDF are saved together. Find the PDF under **Courses → Documents**. Use **Preview study plan** to review future sessions. Choose a course icon during import or under **Edit course**.

## Public homepage and private planner

The public homepage at `/` includes a fictional week where visitors can adjust a study session, mark it missed, and accept a suggested time. The **Founders** link in the footer opens `/founders` and lists each founder’s LinkedIn profile. **Log in** opens `/login`. Signed-in users continue to the existing planner at `/app`. You can bookmark `/app` directly. Signing out returns to the homepage.

One account named `admin` owns this planner. The greeting uses the first name from Settings. This version has no public registration. Serve production over HTTPS. Without a valid `MOTION_ADMIN_HASH`, production stays locked.

1. After `npm ci`, generate a verifier locally with a private password of 12–256 characters. In Bash run `read -rs -p "Password: " pw; printf '%s' "$pw" | node --import tsx server/core/setupAdmin.ts; unset pw`. In PowerShell 7 use `Read-Host -MaskInput | node --import tsx server/core/setupAdmin.ts`.
2. Development reads the ignored file `.env.admin`. For Render, put its single line in the private environment variable `MOTION_ADMIN_HASH` before deploying. Never commit the verifier, store it in a Vite variable or put the password in a command. For rotation, move the existing file aside securely, generate a new verifier and redeploy. Sessions expire after eight hours or a restart.
3. Set a separate random `MOTION_MCP_TOKEN` for VoiceOS and use Bearer authorization. Refresh the integration to discover all 28 tools. The local bridge and stdio client need the same token. Only point MOTION_API_URL at a trusted server. VoiceOS can request deletion, which requires typed confirmation in the signed-in website.
4. Use a dedicated persistent directory for DB_PATH and UPLOAD_DIR. Back up separately before deploying to an ephemeral instance. Delete all personal data clears planner records and managed uploads across terms, resets preferences and clears this browser’s Motion storage. It retains admin access, creates an empty term and cannot remove external calendar copies, other devices’ local history, independent backups or an environment-provided recovery snapshot. Retire recovery snapshots after use.

 For lasting storage, keep both the database and upload directory on persistent storage. Free Render storage can reset on restart or deployment.

## Historical handoff (November 28, 2026)

The latest main frontend and Developer B's `eb50ca2` engine/syllabus contributions are integrated. Read [INTEGRATION_HANDOFF.md](INTEGRATION_HANDOFF.md) for full Git ancestry, changes, test evidence, live verification limits and exact continuation steps. This section supersedes older 13-tool/OpenAI-only setup descriptions below.


Windows launch/restart from this repository: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-local.ps1`. Open http://127.0.0.1:5173. In **VoiceOS ? Apps ? Custom ? Create**, paste `http://127.0.0.1:3002/mcp` and Generate; expect 15 tools. Use desktop Agent Mode, not the web microphone. Opening the MCP URL in a browser can return ?Initialize a new MCP session first?; that is not a VoiceOS connection test.

Build and all 25 tests passed. Actual new spoken VoiceOS commands and live syllabus interpretation remain **unverified** at this handoff; protocol tests do not establish live Agent Mode functionality. Browser/desktop visual checking was blocked by the computer-use access barrier. See the handoff for the human demonstration sequence.

## Run locally

Install Node.js 22.12+ (supported Node 22 releases), then run from the repository root:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The API listens at http://127.0.0.1:3001. No credentials, database installation, or environment file is required. Stop both processes with Ctrl+C.

```sh
npm run build
npm test
# Serve the built frontend and API together on port 3001:
npm start
```

The build includes TypeScript checks. `npm start` requires an existing `dist` from `npm run build`. Development uses Vite's API proxy; keep the default API port 3001 unless you also update vite.config.ts. Optional server overrides: `PORT`, `DB_PATH`. `.env.example` documents these; Node does not load `.env` automatically. Use shell environment variables or `node --env-file=.env --import tsx server/index.ts` for a custom start.

## Try the integration path

1. Open the Weekly calendar and check the selected semester and live local planning date.
2. Connect Motion Planner in VoiceOS using the setup below. Ask what to study today or what deadlines are coming up.
3. Report a grade, missed session, actual study minutes, confidence or changed availability.
4. Review the resulting major proposal inline in Upcoming, or say "Approve those changes". The calendar refreshes through shared context polling.
5. Ask for an evening check-in to review unreported sessions. Existing completed sessions and logs are retained.

The seeded planning date is October 19, 2026. Relative voice dates use that date. The API binds to localhost; development reset/advance routes are disabled in production.

## Repository and ownership

```text
shared/                         Types and service contracts (freeze after handoff)
server/core/                    Store, seed, validation and service wiring
server/features/academic/       Developer B: adaptive scheduling engine
server/features/accountability/ Developer C: check-in, briefing and VoiceOS
src/features/academic-ui/       Developer A: pages, dashboard and styles
src/features/voice/             Developer C: reusable voice panel
src/api.ts                      Typed HTTP client
server/index.ts                 HTTP transport and development clock
tests/                          Small service integration checks
data/db.json                    Generated local data, ignored by Git
```

See [CONTRACTS.md](CONTRACTS.md) for exact inputs and behavior, [TASKS.md](TASKS.md) for independent assignments, and [AGENTS.md](AGENTS.md) for working rules.

## Limits

PDF text extraction is real; optional OpenAI interpretation requires a server-side key and review before saving. Manual academic entry and calendar/voice operation need no OpenAI key. JSON persistence supports one API writer and a demo student per semester. Each clone has its own database. VoiceOS requires the desktop app and an active account; browser speech is a limited fallback.

## Semester workspaces and editing

The sidebar now has a unified **Planner** with Day, Week, Month and Semester views, plus **Courses** and **Semester settings**. Use the header selector to switch terms or **+ Semester** to create Fall/Winter/Summer workspaces. New terms start empty; add a course and assignment manually. Existing databases migrate into Fall 2026 without resetting courses, logs or sessions.

**Onboarding** saves profile preferences and weekday availability. **Syllabus** now stores course documents locally with rename/replace/remove actions and download links. AI extraction is available separately through Import syllabus, with review before saving. Uploads are limited to 10 MB; metadata is stored in the database and bytes in ignored `data/uploads` (override with `UPLOAD_DIR`). Removing a document removes its listing; old bytes are retained locally to keep replacement writes safe. No automatic cleanup is included.

Forms retain drafts during polling and failed saves. Leaving a dirty form offers Save / Discard / Stay. The calendar shows live date/time in the profile timezone, including EST/EDT automatically. Reduced-motion preferences disable decorative animations. Course filters remain optional and are not included.

## Calendar-focused Developer A interface

The current UI opens existing populated semesters directly in a Weekly calendar. Daily/Weekly/Monthly controls, date arrows and Today share one workspace. Upcoming assignments, exams and study sessions appear to the right; narrower screens stack the task panel below the horizontally scrollable calendar.

The sidebar and separate dashboard/check-in/progress/approvals/semester pages have been removed from navigation. Courses, academic preferences and course documents open as compact workspace drawers. Pending major suggestions can still be reviewed inline in Upcoming. All existing backend services and stored data remain available to Developers B and C.

Empty semesters open initial setup: upload syllabuses (creating manually editable course defaults), review courses/assignments and goals/availability, then Create planner. The UI invokes the existing generation and application services. The real engine generates the schedule; syllabus extraction is optional and requires review; manual course/assessment entry also works. Completion is a per-semester browser UI flag. Existing sessions always open the workspace directly. Additional syllabuses can be imported later from the top bar.

The floating bottom-center microphone opens the browser speech panel. VoiceOS desktop Agent Mode connects through the local MCP server described below.

## Hourly calendar and speech presentation

Weekly view has a 24-hour grid (64 px per hour) with timed sessions and commitments positioned in the student's timezone, including clipped overnight blocks and side-by-side overlaps. Flexible allocations and date-only deadlines appear in a separate row above the hourly grid.

The floating microphone expands upward into a waveform panel and a transcript region slides from the top. Choose Start listening to request microphone access. Where browser SpeechRecognition is available, interim/final words appear live; Web Audio amplitude drives waveform height. Browser transcription may use the browser vendor's speech service. Unsupported/denied/error states retain a typed report fallback. Stop or close releases the microphone and audio resources. Send interprets supported demo phrases through the shared tool handlers and writes structured updates. VoiceOS desktop provides the broader natural-language experience through MCP.

Browser API references: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition and https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/getByteTimeDomainData

## AI syllabus import (Developer B)

Run `npm ci` after pulling. Set `OPENAI_API_KEY` in the **API process environment** before `npm run dev` (PowerShell: `$env:OPENAI_API_KEY='your-key'`). Optional `OPENAI_SYLLABUS_MODEL` defaults to `gpt-4o-mini`. The existing dev command does not automatically load `.env`; alternatively start the API with `node --env-file=.env --import tsx server/index.ts` and run Vite separately. Never prefix this key with `VITE_`.

Open **Import syllabus** and select one or more searchable PDFs or DOCX files (10 MB each). The queue lives in the open tab. The app reads one file at a time on the server using the local reader. **Other ways to read this PDF** offers optional providers that receive extracted text. Local reading requires no provider key.

Review each file and select the deadlines to save. For shared marks you can include dated items at 0% without affecting grade totals. **Confirm & save course** writes the original document, selected assessments, and course changes together. New courses start with a 240-minute weekly goal and an 85% target. Open **Courses → Documents → Syllabus notes** for undated assessments, grading options, meetings and source notes from new imports. These are references only. Verify dates and contacts against the original, especially for tentative dates, multiple sections and alternative grading schemes. Image-only PDFs need manual entry.

Verification: `npm run build`, `npm test`, and `node --import tsx tests/syllabus-smoke.ts <pdf-path>`. The smoke script expects the [University of Toronto CSC300 Winter 2025 syllabus](https://www.cs.toronto.edu/dcs/ugdocs/course-outlines/2025/Winter/CSC300H1S-Winter2025.pdf). It parses the real PDF, then uses a labeled provider stub by default; add `--live` with `OPENAI_API_KEY` for a real provider call. It uses an isolated temporary database, confirms a section date, stores the document, generates/applies sessions and verifies restart persistence. The sample requires a Winter 2025 semester; its final exam is TBA.

Provider implementation follows [OpenAI structured output documentation](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat); the PDF extraction API follows [pdf-parse documentation](https://www.npmjs.com/package/pdf-parse).

## Final adaptive academic behavior

The real deterministic engine supersedes earlier fixture descriptions. Profile/course/grade/goal/availability edits now save a schedule preview alongside the edit when a calendar exists. Refetch shared context and review the latest proposal; major changes require approval and intervening edits invalidate old proposals. New empty terms still need initial plan generation.

Partial/missed reports create catch-up; extra actual study offsets catch-up first and can reduce future allocations. Lower confidence/grades or higher goals reconsider demand; reduced goals remove work. Fixed commitments block time; a weekday without availability is a rest day. Shorter preferred sessions split future allocations. Valid existing allocations favor stability; study-period preference guides newly placed sessions. Completed history, logs and assessment deadlines remain protected.

Check-ins use the shared academic preview/apply path, including automatic minor/no-change application. Daily briefings now describe sessions, priorities, deadlines and catch-up. VoiceOS remains Developer C's integration; this pass adds no speech transport or AI provider. A must expose the reserved commitment/current-grade inputs and render updated context/proposals. See the final section of CONTRACTS.md and TASKS.md.

Run `npm run build`, `npm test`, and `node --import tsx tests/adaptation-smoke.ts`. The last command uses an isolated temporary database and covers partial/extra work, missed-day recovery, rest days, commitments, profile/grade/goals, no-change outcomes, approvals/history and persistence. It does not verify the integrated frontend or live voice transport.

## Integrated real engine and voice commands

The current integration combines scheduling engine commit 9453741 with VoiceOS implementation 54472af. Start `npm run dev`; run `npm run voice:mcp:http` in a second terminal for the localhost MCP URL `http://127.0.0.1:3002/mcp`, or `npm run --silent voice:mcp` for stdio. `npm run voice:verify` verifies the actual stdio protocol against the running API. `npm test` also launches an isolated API and exercises both real MCP transports.

The installed Windows VoiceOS build was connected through **Apps → Custom → Create → paste the MCP URL → Generate**, then renamed Motion Planner via Edit. Its live log reported **Connected — discovered 13 tools**. The URL and acting tools remain local; VoiceOS's normal confirmation toggle stays enabled. No LLM API key or public tunnel is required. VoiceOS desktop Agent Mode uses the user's existing account. Keep both the Motion API and optional MCP URL process running. Older folder-install builds can use `server/features/accountability/voiceos/voiceos.integration.json`.

Working structured commands include morning briefing, upcoming assignments, missed/shortened study, grades, subject confidence, weekday availability, commitments, replan and explicit approval. A new evening_check_in tool reads today's unreported sessions before asking about them, then saves only reported results. update_confidence records a check-in without inventing study history. Both reuse submitCheckIn's returned proposal and never issue a redundant preview. Academic edits/check-ins apply minor/no-change proposals atomically; adapters settle explicit previews after the HTTP call commits. Major changes wait for explicit approval.

The browser microphone retains a limited deterministic fallback for the common demo phrases. It calls the same MCP tool handlers through `/api/voice/command` and performs structured data updates, rather than storing arbitrary transcripts as check-ins. VoiceOS Agent Mode remains the primary natural-language agent; unsupported browser phrasing asks for clarification. Ambiguous course/session references are not guessed. Relative dates use the live local planning date.

## Free Render demo deployment

Connect this repository as a Node Web Service on Render, select `main` and the Free plan. Build with `npm ci --include=dev && npm run build`, start with `npm start`, set `NODE_ENV=production`, and use `/api/health` as the health check. `.node-version` selects Node 22. `render.yaml` contains equivalent Blueprint settings. Production listens on `0.0.0.0` and Render's assigned `PORT`; local development continues to use localhost. `HOST` can override the bind address.

This is a single authenticated planner. Local student data and uploads are Git-ignored and are not deployed. Render's free filesystem is ephemeral: edits/uploads can disappear on sleep, restart or redeployment. No provider key is required for the local assistant fallback; optional syllabus AI extraction requires a server-side provider key. Desktop VoiceOS still needs its separate MCP setup. See https://render.com/docs/free for free-tier limits.

## Direct hosted VoiceOS connection

VoiceOS can connect directly to the deployed app using `https://motionai-a1p8.onrender.com/mcp` as its MCP Server URL. Set a private MOTION_MCP_TOKEN in Render and use Bearer <token> in VoiceOS Authorization. Production MCP is disabled until a token is configured. The website root is not an MCP endpoint. The hosted endpoint exposes the same 28 tools and writes through the existing API/Store; no local bridge or running laptop server is needed. Keep VoiceOS desktop signed in and its acting-tool confirmations enabled. This does not embed VoiceOS into the browser microphone.

The optional localhost bridge and stdio commands remain available. Free Render sleep/restarts can drop MCP sessions; reconnect if VoiceOS reports an expired session. Hosted tools use the app's assigned `PORT` for internal API requests unless `MOTION_API_URL` explicitly overrides it.

## VoiceOS shortcut in the website

The microphone opens a focused command field and a Ctrl + Shift prompt for VoiceOS Windows dictation. With the VoiceOS desktop app running, hold its configured dictation shortcut, speak, and release. The command auto-sends once the inserted text settles (600 ms). Empty results are ignored, repeated release events do not send duplicates, and late transcription/paste is supported. Escape or closing the input cancels auto-send; New command or a new shortcut starts fresh. Manually typed commands can still use Send. Pasted text in VoiceOS mode also auto-sends, which supports OS-level shortcuts consumed before the browser receives them. Academic changes retain the existing server-side confirmation and schedule approval steps. The webpage never synthesizes or intercepts the OS shortcut. When the browser receives Ctrl+Shift on the calendar or its command field it prepares a fresh draft; dictation into other course/settings fields keeps its original focus. If VoiceOS consumes the shortcut globally, click the website microphone first to prepare the field.

This is distinct from VoiceOS Agent Mode, which uses the authenticated hosted MCP connection and updates shared calendar data directly. The website cannot launch Agent Mode or read its private live transcript. Browser SpeechRecognition remains an explicitly labeled optional fallback. Speech insertion and keyboard state are not proof of desktop recording or connection status. Official dictation reference: https://www.voiceos.com/blog/voice-typing-for-customer-support-replies

Spoken website replies use the browser's SpeechSynthesis (no API key), not VoiceOS audio. They are on by default, with a saved on/off preference and Read reply / Stop speaking controls in Mr. Motion's conversation. New dictation stops playback to avoid speaking over the student. Browser autoplay/audio restrictions can require tapping Read reply. Restoring conversation history never replays old responses. VoiceOS's documented MCP interface does not expose incremental dictation to this website; use the explicitly labeled browser microphone for live interim captions. VoiceOS Agent Mode manages its own desktop narration.

Calendar editing: in Daily/Weekly, click an event to edit, drag it to a 15-minute slot, drag its bottom handle to resize, or double-click an empty slot / choose + Event to place a commitment or study session. Review and save the exact times. Month events open the same editor on double-click. Flexible tasks can be selected in the new study session form. History stays protected; conflicting study placements show the engine's error. Major study changes caused by a commitment or assessment edit still require separate approval. Direct VoiceOS Agent Mode (your configured Ctrl+Alt shortcut) can use edit_calendar_event; reconnect Motion Planner to refresh its 16 tools. Ctrl+Shift remains desktop dictation into the web command field. Browser narration offers installed English voices and relaxed/natural/quick speed; available voice quality depends on the device/browser and is distinct from VoiceOS Agent Mode's own narration.

Calendar connections and notes: use Calendars in the top navigation for Google/Outlook consent connections or an .ics snapshot. Live provider connections require deployment credentials; see [CALENDAR_SETUP.md](CALENDAR_SETUP.md). Event editors have notes with a separate Save notes action, including historical events. Mr. Motion opens the top assistant instead of a duplicate bubble. Dictation narration offers Female/Male mapped only to the requested Google voices.

Transcription-noise handling: MotionAI ignores standalone "Transcription by CastingWords" credits (including common spelling/case variants), strips credit prefixes/suffixes from incoming web commands, and removes old credit-only user/reply pairs from the website's saved conversation. Real commands and ordinary mentions of CastingWords are preserved. This filter does not modify VoiceOS desktop's private transcript/history or its pre-tool Agent Mode response; those remain controlled by VoiceOS.

Calendar moves preserve duration automatically. When extending or moving study work in a full calendar, review the proposed surrounding adjustments and choose Approve adjusted plan. Your exact placement stays reserved; real conflicts with fixed commitments/exams or completed study show a specific explanation. Valid manual durations are preserved through later replanning.

Explicit manual study placements can override usual study hours for that event only, including a day with no recurring availability. Dragging/resizing still requires approval; automatic scheduling continues to use recurring availability. Completed sessions and fixed commitments/exams remain protected.

Dragging or resizing an event saves immediately on release, including any dependent study adjustments, with no confirmation dialog. Clicking an event still opens the detailed editor. Invalid/conflicting drops leave the schedule unchanged and show an error.

VoiceOS Agent Mode now has 26 MCP tools. Beyond calendar moves/resizes, grades, goals and study reports, it can edit profile preferences, add/edit courses and assessments, append/replace/clear event notes, rename/remove uploaded document listings, cancel future commitments, create/switch/edit semesters and generate a semester plan. get_workspace supplies current IDs and details, preserving omitted fields. Major plan changes still require spoken approval. Uploading file bytes and granting Google/Outlook permissions stay in the website/provider browser flows; app code, credentials and device-local UI preferences are outside these student-data tools. Reconnect Motion Planner after deployment to refresh discovery.

Mr. Motion polish: Dictation schedule answers show color-coded timed events, separate flexible tasks and deadline details; morning cards include study titles and coming deadlines. Other replies use conversational cards. New responses open at their beginning. Narration uses an opening/closing mouth and takes priority over celebration, stopping with speech playback; reduced-motion is respected. Event saved has a padded status area. Key-free Dictation understands What next?, Why?, overwhelm coaching, study-preference changes and contextual note appends. Open-ended dialogue runs in VoiceOS Agent Mode (Ctrl+Alt); the website does not proxy VoiceOS as a hosted LLM or require an OpenAI key.

Dictation narration now defaults to short plan/calendar summaries while full cards remain visible. Read summary replays the overview; Read details or “Give me all the details” reads the existing full reply without repeating a mutation. Explicit detailed requests narrate the full new answer. Approval requirements and unscheduled-minute warnings remain audible. Native VoiceOS MCP instructions request the same brief narration style. Public VoiceOS documentation currently describes desktop-agent-to-MCP integration, not a web-app-to-agent chat endpoint; full conversational Dictation via VoiceOS remains dependent on an additional supported VoiceOS API/SDK.

VoiceOS tool results now appear automatically in the same Mr. Motion conversation, labeled VoiceOS · planner result. Briefings and calendar/approval cards remain visible in both Dictation and Agent Mode. Use the native Ctrl+Alt shortcut for natural VoiceOS conversation; there is no need to switch website tabs manually to see results. Browser narration does not replay native results. The feed contains completed planner tool results, not VoiceOS private transcripts/free-form chat. It is a bounded, temporary display cache on the shared demo server and does not write academic state or invalidate approvals. Dictation also understands What about tomorrow?, What about Physics? and What do you recommend? using current shared context.

Live clock update: production uses the actual local date/time from the server, not the October fixture. The calendar highlights today, shows a ticking timezone-aware clock, and follows midnight when viewing today. Existing sessions, deadlines and logs are not moved or fabricated. Past unconfirmed work stays historical. VoiceOS responses and web chat display dates as December 13, 2026; machine-readable arguments remain ISO. The new read-only reply_in_motion tool lets VoiceOS compose and show its own natural conversational reply in Mr. Motion, with a short speechSummary. Use the configured Ctrl+Alt VoiceOS conversation shortcut; Ctrl+Shift remains dictation and is not a reverse VoiceOS chat API.

Mr. Motion keeps the latest 500 chat messages in this browser's persistent storage, separated by student and semester. Existing tab-only history migrates on the next visit. Original message timestamps remain unchanged; day headings follow the student's current local date. Use Show earlier messages to load older history. Browser-data clearing/private browsing can remove it; it does not sync across devices or replace VoiceOS's own conversation memory. Old pending confirmations are never reactivated on restore.
