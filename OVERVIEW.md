# Poby Calendar

Poby Calendar shows upcoming calendar events in the Paseo sidebar, opens a quick today and tomorrow popover, provides a full multi-day agenda screen, and sends pre-event Paseo notifications.

## How it works

The server runtime reads events from two optional sources and merges them into a single schedule:

- On macOS, a local EventKit helper app (`~/Library/Application Support/poby-calendar/PobyCalendarHelper.app`) compiled during installation from `server/helper/PobyCalendarHelper.swift` reads calendars synced with the macOS Calendar app, including Google Calendar, iCloud, and Exchange accounts.
- On macOS, Windows, Linux, and Docker, the server fetches and parses user-configured private iCal (`.ics` or `webcal://`) feed URLs directly in Node.js, including recurring events and meeting links.

The client contributes a one-line sidebar header item with a live countdown badge, a popover with one-click meeting join links (Google Meet, Zoom, Teams, Webex, Whereby, Gather, Slack Huddle, Jitsi), a full agenda screen with day-range tabs and calendar filter chips, a Command Center action, and a Settings screen. The interface adapts automatically between English and Korean based on the Paseo app language.

## Setup

Requires Paseo 0.18.2 or later. Works across desktop, web, iOS, and Android clients connected to a Paseo daemon.

- **macOS Calendar (EventKit)**: Requires a macOS daemon with Xcode Command Line Tools (`swiftc`) available during installation to build the local EventKit helper. Connect your Google Calendar or other account in the macOS Calendar app, then open the Calendar item in the Paseo sidebar and grant macOS Calendar access when prompted.
- **iCal (`.ics`) feeds**: Works on all daemon operating systems with no external tools. Open Settings > Plugins > Poby Calendar, paste a private iCal URL (such as Google Calendar > Settings > Secret address in iCal format), and save.

## Capabilities, settings, data access, and limitations

Configurable in Settings > Plugins > Poby Calendar:

- Source mode (`Auto`, `macOS Calendar only`, `iCal URLs only`) and multiple named iCal feeds with custom colors.
- Upcoming reminder notifications (5, 10, 15, or 30 minutes before start), optional start-time notification, and a test notification action.
- Per-calendar visibility toggles, declined-event filtering, sidebar all-day display toggle, urgent badge threshold, refresh interval (1 to 10 minutes), and agenda lookahead (7, 14, or 30 days).

Data access and privacy:

- Calendar access is read-only. Events cannot be created or edited from Paseo.
- The plugin does not register agent tools or hooks and does not send calendar data to AI model providers.
- macOS Calendar reads stay local between your daemon and connected Paseo clients. Configured iCal URLs are stored in host plugin settings and fetched directly from their configured URLs by the daemon. Feed URLs are not written to plugin logs.
- During installation, `node server/helper/build.mjs` compiles `server/helper/PobyCalendarHelper.swift` on macOS when `swiftc` is present and exits cleanly without installing software on other platforms.
