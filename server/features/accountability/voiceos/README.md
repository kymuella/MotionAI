# MotionAI · VoiceOS Integration (Developer C)

Verified against official VoiceOS documentation ([docs.voiceos.com/integrations](https://docs.voiceos.com/integrations/how-it-works) and [voiceos.com/guide/build-mcp-integration](https://www.voiceos.com/guide/build-mcp-integration)).

## Verified VoiceOS Architecture

- VoiceOS custom integrations are **local MCP servers over stdio** packaged as a folder containing `voiceos.integration.json` and a server entrypoint (`server.ts`).
- **VoiceOS's own Agent Mode** handles speech-to-text, natural-language intent recognition, and tool/argument selection using each tool's `description` and JSON Schema `inputSchema`. No separate LLM API key or NLU service is required.
- **Confirmation cards**: acting (mutating) tools declare a declarative `confirmation` view in `voiceos.integration.json`. VoiceOS renders it in the notch before calling the MCP handler, allowing inline edits or voice confirmation. Read-only tools omit `confirmation`.
- **Result cards**: every tool returns structured JSON for the model to narrate plus 1–3 VoiceOS glance blocks under `_voiceos_glance`.
- **Single-writer persistence**: `server.ts` calls the running Motion Express API (`POST /api/services/*`, default `http://127.0.0.1:3001`) via `httpServices.ts`. It never opens `data/db.json` directly.

## Files

| File | Purpose |
|---|---|
| `voiceos.integration.json` | VoiceOS manifest (`schemaVersion: 1`, `local-mcp` runtime, 13 tools, confirmation cards, `asr.vocabulary`). |
| `server.ts` | Standard MCP stdio server (`@modelcontextprotocol/sdk`). Diagnostics go to `stderr` only. |
| `tools.ts` | 13 tool handlers over `ApplicationServices`: course/assessment/date/time resolution, validation, adaptive rescheduling via `previewScheduleChanges`, minor auto-apply, stale-proposal regeneration, and glance cards. |
| `httpServices.ts` | Node `ApplicationServices` client calling `MOTION_API_URL` (all 23 services, `X-Semester-Id` scoping, 8 s timeout). |
| `verify.ts` | MCP stdio smoke verifier (handshake, manifest/server tool parity, live read-only preview calls). |
| `voiceos.integration.preview.json` | Safe read-only fixtures used by `verify.ts`. |

## Tools → Existing ApplicationServices

| MCP Tool | Kind | ApplicationServices Called | Adaptive Rescheduling |
|---|---|---|---|
| `planner_overview` | read | `getStudentContext` | — |
| `get_schedule` | read | `getSchedule` | — |
| `get_daily_briefing` | read | `getDailyBriefing` | — |
| `get_progress` | read | `getAcademicProgress`, `getStudentContext` | — |
| `record_grade` | act | `recordGrade` | `previewScheduleChanges` (+ auto-apply if `minor`) |
| `update_goal` | act | `updateAcademicGoal` | `previewScheduleChanges` (+ auto-apply if `minor`) |
| `log_study` | act | `logStudySession` | `previewScheduleChanges` when missed or shortened |
| `set_availability` | act | `updateAvailability` | `previewScheduleChanges` (+ auto-apply if `minor`) |
| `add_commitment` | act | `addCommitment` | `previewScheduleChanges` (+ auto-apply if `minor`) |
| `replan_schedule` | act | `previewScheduleChanges` | (+ auto-apply if `minor`) |
| `approve_schedule_change` | act | `applyScheduleChanges` | regenerates fresh proposal on `STALE_PROPOSAL` |

> **Web UI boundary (`VoiceExperience.tsx`):** VoiceOS does not expose a web/browser API to launch Agent Mode from a web page. For the MVP, VoiceOS desktop Agent Mode is the single voice + AI entry point: speak via the VoiceOS hotkey, confirm on the notch card, and Motion's calendar UI picks up all mutations (including commitments and inline schedule proposals) within its 2-second poll. `removeCommitment` remains deferred per `CONTRACTS.md`.

## Install & Run in VoiceOS

1. Start MotionAI in one terminal so the API and calendar UI are running:
   ```sh
   npm run dev
   ```
   Open `http://127.0.0.1:5173`. The API listens on `http://127.0.0.1:3001`.
2. Verify the MCP server locally:
   ```sh
   npx tsx server/features/accountability/voiceos/verify.ts
   ```
3. In **VoiceOS.app**:
   - Open **Settings → Agent Mode → Integrations → Install from folder**.
   - Select `server/features/accountability/voiceos`.
   - Review the permissions (`127.0.0.1`, `localhost`) and install.
   - *(Fallback if your VoiceOS build uses the older menu: **Settings → Integrations → Custom Integrations → Add** with launch command `npx tsx /absolute/path/to/MotionAI/server/features/accountability/voiceos/server.ts`.)*
4. Speak a command in VoiceOS Agent Mode, e.g.:
   - *"What's on my Motion schedule this week?"*
   - *"I got 84 on my calculus midterm."*
   - *"I skipped calculus today and my confidence is 1 out of 5."*
   - *"I'm busy Thursdays from 5 to 8 pm."*
   - *"I have a dentist appointment tomorrow from 2 to 3:30 pm."*
   - *"Raise my physics goal to 88 percent and 5 hours a week."*
   - *"Approve the schedule change."*
5. Confirm on the VoiceOS notch card. The Motion web UI picks up the change within its 2-second polling interval.

## Troubleshooting

- **`npx` not found in VoiceOS logs**: macOS GUI apps sometimes launch with a minimal `PATH` that omits `/usr/local/bin` or Homebrew's `/opt/homebrew/bin`. Replace `"command": "npx"` in `voiceos.integration.json` with the full path from `which npx` (for example `/usr/local/bin/npx`), then click **Reload** in VoiceOS.
- **`Motion planner API is not reachable`**: ensure `npm run dev` is running on `http://127.0.0.1:3001` (or set `MOTION_API_URL` in the integration's Configure screen).
- **Live date/time**: MotionAI derives `StudentContext.today` from the real clock in `StudentProfile.timezone`. Relative words use that date. Historical seed fixtures remain unchanged, and automated fixture tests explicitly opt into stored dates.

## Real-engine integration update

There are now 13 MCP tools: the original 11 plus `update_confidence` and `evening_check_in`. Confidence-only reports call submitCheckIn with an empty reports list and reuse its proposal. Evening check-in starts with a read of current unreported sessions; structured reports save actual minutes/status. No second preview is generated after submitCheckIn. Auto-apply is awaited only after the service's Store transaction finishes. Proposal narration is bounded to three examples plus a change count; full structured changes remain available.

Windows desktop setup verified on this machine: Apps → Custom → Create → paste `http://127.0.0.1:3002/mcp` → Generate. VoiceOS reported 13 actions ready and its log confirmed discovery. Edit allows a name and either a URL or Command transport. Use `npm run voice:mcp:http` for URL transport, keeping Motion's API running. Optional stdio continues to work through `npm run --silent voice:mcp`; the verification script uses the current Node executable directly to avoid Windows npx spawning problems. Generic URL integrations use VoiceOS's built-in confirmation for custom actions; the folder manifest's cards remain available to folder-install versions.

## Direct connection to the deployed website

In VoiceOS Apps > Motion Planner > Edit, use URL `https://motionai-a1p8.onrender.com/mcp`, set Authorization to Bearer <your private MOTION_MCP_TOKEN>, and Save. The main web service now hosts the MCP transport itself, so `localhost:3002` and a running local bridge are no longer needed for the hosted demo. Desktop VoiceOS is still required. All 15 current tools, including the syllabus bridge, use the deployed app's single API writer. After a free-host restart or idle timeout, reconnect VoiceOS if needed.

Current integration exposes 26 tools. Calendar event edits already use edit_calendar_event; new workspace actions include get_workspace, update_profile, save_course, save_assessment, save_event_notes, manage_document, manage_semester, generate_semester_plan and remove_commitment. Ask VoiceOS Agent Mode (Ctrl+Alt on this machine) to add notes, change difficulty, shorten preferred sessions, create an assignment or switch semesters. Refresh Motion Planner discovery after deployment. Major study-plan proposals retain explicit approve_schedule_change. File uploads and external-provider consent stay in browser flows. Website dictation local intent parsing is separate and does not automatically gain every new natural-language phrase; use Agent Mode for the full tool set.

manage_document supports upload/replace/rename/remove. Upload/replace accepts only actual user-selected bytes (base64), filename and course/title as appropriate; if no file contents are available to VoiceOS, the student selects the file in MotionAI. Existing document IDs survive replacement. The MCP initialization instructions describe Mr. Motion as a context-aware conversational academic companion. Native Agent Mode supplies open-ended conversation; website Dictation uses its key-free command/coaching fallback.

Hosted MCP tool results now publish presentation-only updates to the website Mr. Motion thread. Read-only helper context and PDF extraction previews are omitted. The website polls its own /api/voice/activity endpoint; this does not access VoiceOS internals or mirror its private transcript/free-form replies. Native speech remains in VoiceOS. Pure stdio/local bridge integrations without the hosted observer still update calendar data through normal context polling.

Natural conversation: the agent should read current workspace/clock, compose a helpful context-aware answer, then call reply_in_motion(reply, speechSummary). Its full reply appears in the website thread and it narrates the short summary. Academic changes still require their real editing tools and major approval. Every MCP result includes a clock with current date/time/timezone; narrate dates using a full month name, day and year. The profile timezone is authoritative.
