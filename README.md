# Poby Calendar

A [Paseo](https://paseo.sh) plugin that brings your upcoming calendar events into the Paseo sidebar, a quick popover, a full agenda screen, and native pre-event notifications.

![Poby Calendar preview](assets/screenshot.png)

## Features

- **Sidebar live status**: One-line next event indicator in the sidebar header with color-coded countdown badges (`Live`, urgent warning, or upcoming time).
- **Quick popover**: Today and tomorrow schedule with one-click join buttons for Google Meet, Zoom, Microsoft Teams, Webex, Whereby, Gather, Slack Huddle, and Jitsi.
- **Full agenda screen**: Today / 7-day / 14-day (or 30-day) views, KPI summary cards, calendar filter chips, expandable event details, and meeting link copy.
- **Pre-event reminders**: Native Paseo desktop and mobile notifications 5, 10, 15, or 30 minutes before timed events start, plus an optional start-time alert and test notification button.
- **Two calendar sources**:
  - **macOS Calendar (EventKit)**: Zero-OAuth sync with Google Calendar, iCloud, and Exchange accounts already connected to macOS Calendar.
  - **iCal (`.ics` / `webcal://`) feeds**: Cross-platform support for macOS, Windows, Linux, and Docker daemons.
- **Bilingual UI**: Automatically switches between English and Korean based on Paseo's language setting.

## Installation

### From GitHub

```bash
paseo plugin add git:JaehyunYoo/poby-calendar
```

### Local development

```bash
git clone https://github.com/JaehyunYoo/poby-calendar.git
cd poby-calendar
npm install
npm run build:helper
npm run typecheck
paseo plugin install "$(pwd)"
```

## Setup

### Option 1: macOS Calendar (recommended on macOS)

1. Connect your Google Calendar (or iCloud/Exchange) account in the macOS **Calendar** app.
2. Click **Calendar** in the Paseo sidebar and click **Grant Calendar access** to approve the macOS permission prompt once.

### Option 2: iCal (`.ics`) URL (macOS, Windows, Linux, Docker)

1. Copy a private iCal URL (for Google Calendar: **Settings → Integrate calendar → Secret address in iCal format**).
2. In Paseo, open **Settings → Plugins → Poby Calendar → iCal (.ics) feeds**.
3. Enter a name, paste the URL, pick a color, and click **Add feed**.

## License

MIT
