# Calendar connection setup

MotionAI syncs applied events and notes **from MotionAI into a dedicated external calendar**. Changes made in Google/Outlook do not import into MotionAI. Sync runs while MotionAI is open, includes timed study sessions, commitments and assessment deadlines, and batches large semesters. Pending proposals and flexible tasks are not assigned invented times. `.ics` download works without OAuth and is a static snapshot for Apple Calendar and other apps.

Before enabling on Render, register two OAuth web applications and add these server environment variables:

- `PUBLIC_APP_URL=https://motionai-a1p8.onrender.com`
- `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET`
- `OUTLOOK_CALENDAR_CLIENT_ID` and `OUTLOOK_CALENDAR_CLIENT_SECRET`

Never use VITE_ prefixes or commit credentials.

Google: enable Google Calendar API, configure the consent screen/test users as applicable, create a Web application OAuth client, and register `https://motionai-a1p8.onrender.com/api/calendar/callback/google`. Requested scope: `https://www.googleapis.com/auth/calendar.app.created`, limited to calendars created by this app. See https://developers.google.com/workspace/calendar/api/auth and https://developers.google.com/identity/protocols/oauth2/web-server.

Microsoft: register a Web application in Microsoft Entra supporting the intended personal/work accounts; register `https://motionai-a1p8.onrender.com/api/calendar/callback/outlook`; configure delegated `Calendars.ReadWrite` and `offline_access`; add a client secret. Tenant policies can require administrator consent. See https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow and https://learn.microsoft.com/en-us/graph/api/calendar-post-events.

For local testing, use `PUBLIC_APP_URL=http://127.0.0.1:5173` and matching provider callback URLs ending in `/api/calendar/callback/google` or `/outlook`. Start Node with the configured environment (the app does not load .env automatically).

The website's Calendars button opens the connection panel. A user clicks Connect, signs in directly with their provider and approves its permission screen. Provider secrets/tokens remain server-side; OAuth uses one-time state bound to an HttpOnly/SameSite cookie and PKCE. Only this connection's exported events are updated/deleted. Removing a connection stops sync and discards its tokens; revoking the provider grant is available in the provider account settings. Exported calendars remain after disconnect.

MVP limits: the app is still a shared demo, so the consent UI explicitly identifies the shared semester planner being exported. Connections are browser-bound, held only in server memory, expire after eight hours, and require reconnecting after Render sleeps/restarts/deploys. Reconnecting creates a new dedicated calendar; previously exported calendars remain in the provider. Continuous background and two-way sync are not implemented. No credentials are currently supplied; real account consent/sync cannot be verified until both apps are registered and configured. Automated provider tests use simulated HTTP responses and do not prove a live Google/Microsoft account connection.
