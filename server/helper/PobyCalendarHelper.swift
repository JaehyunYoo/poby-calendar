import AppKit
import EventKit
import Foundation

struct CalendarDTO: Encodable {
    let id: String
    let title: String
    let source: String
    let color: String
    let type: String
}

struct EventDTO: Encodable {
    let id: String
    let eventId: String
    let calendarId: String
    let calendarTitle: String
    let calendarSource: String
    let calendarColor: String
    let title: String
    let startAt: String
    let endAt: String
    let isAllDay: Bool
    let location: String?
    let url: String?
    let meetingUrl: String?
    let notes: String?
    let status: String
    let attendeeCount: Int
    let organizer: String?
    let selfDeclined: Bool
}

struct OutputDTO: Encodable {
    let authorization: String
    let calendars: [CalendarDTO]
    let events: [EventDTO]
    let fetchedAt: String
    let error: String?
}

func colorToHex(_ cgColor: CGColor?) -> String {
    guard let cgColor = cgColor,
          let nsColor = NSColor(cgColor: cgColor)?.usingColorSpace(.sRGB) else {
        return "#6366F1"
    }
    let r = Int(round(nsColor.redComponent * 255))
    let g = Int(round(nsColor.greenComponent * 255))
    let b = Int(round(nsColor.blueComponent * 255))
    return String(format: "#%02X%02X%02X", max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b)))
}

func calendarTypeString(_ type: EKCalendarType) -> String {
    switch type {
    case .local: return "local"
    case .calDAV: return "caldav"
    case .exchange: return "exchange"
    case .subscription: return "subscription"
    case .birthday: return "birthday"
    @unknown default: return "other"
    }
}

func eventStatusString(_ status: EKEventStatus) -> String {
    switch status {
    case .none: return "none"
    case .confirmed: return "confirmed"
    case .tentative: return "tentative"
    case .canceled: return "canceled"
    @unknown default: return "none"
    }
}

func extractMeetingUrl(url: String?, location: String?, notes: String?) -> String? {
    let patterns = [
        #"https://meet\.google\.com/[a-zA-Z0-9\-]+"#,
        #"https://[a-zA-Z0-9\-\.]*zoom\.us/(?:j|my|w)/[^\s<>"'\)\]]+"#,
        #"https://teams\.microsoft\.com/l/meetup-join/[^\s<>"'\)\]]+"#,
        #"https://teams\.live\.com/meet/[^\s<>"'\)\]]+"#,
        #"https://[a-zA-Z0-9\-\.]*webex\.com/(?:meet|join)/[^\s<>"'\)\]]+"#,
        #"https://whereby\.com/[^\s<>"'\)\]]+"#,
        #"https://app\.gather\.town/app/[^\s<>"'\)\]]+"#,
        #"https://app\.slack\.com/huddle/[^\s<>"'\)\]]+"#,
        #"https://meet\.jit\.si/[^\s<>"'\)\]]+"#
    ]
    let sources = [url, location, notes].compactMap { $0 }
    for text in sources {
        for pattern in patterns {
            if let range = text.range(of: pattern, options: .regularExpression) {
                var matched = String(text[range])
                while let last = matched.last, [".", ",", ";", ")", "]"].contains(last) {
                    matched.removeLast()
                }
                return matched
            }
        }
    }
    return nil
}

func authorizationString(_ status: EKAuthorizationStatus) -> String {
    if #available(macOS 14.0, *) {
        switch status {
        case .fullAccess: return "authorized"
        case .writeOnly: return "write_only"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "not_determined"
        @unknown default: return "denied"
        }
    } else {
        switch status {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "not_determined"
        default: return "denied"
        }
    }
}

func isAuthorized(_ status: EKAuthorizationStatus) -> Bool {
    if #available(macOS 14.0, *) {
        return status == .fullAccess
    } else {
        return status == .authorized
    }
}

func makeIsoFormatter() -> ISO8601DateFormatter {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter
}

func parseIsoDate(_ raw: String) -> Date? {
    let withFrac = ISO8601DateFormatter()
    withFrac.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let d = withFrac.date(from: raw) { return d }
    let plain = ISO8601DateFormatter()
    plain.formatOptions = [.withInternetDateTime]
    return plain.date(from: raw)
}

func writeOutput(_ output: OutputDTO, outPath: String?) {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.withoutEscapingSlashes]
    guard let data = try? encoder.encode(output) else {
        exit(2)
    }
    if let outPath = outPath {
        let url = URL(fileURLWithPath: outPath)
        let tmpUrl = url.appendingPathExtension("tmp")
        do {
            try data.write(to: tmpUrl, options: .atomic)
            if FileManager.default.fileExists(atPath: url.path) {
                try FileManager.default.removeItem(at: url)
            }
            try FileManager.default.moveItem(at: tmpUrl, to: url)
        } catch {
            exit(3)
        }
    } else {
        FileHandle.standardOutput.write(data)
    }
}

func fetchPayload(store: EKEventStore, from: Date, to: Date) -> OutputDTO {
    let formatter = makeIsoFormatter()
    let nowIso = formatter.string(from: Date())
    let status = EKEventStore.authorizationStatus(for: .event)

    guard isAuthorized(status) else {
        return OutputDTO(
            authorization: authorizationString(status),
            calendars: [],
            events: [],
            fetchedAt: nowIso,
            error: nil
        )
    }

    let ekCalendars = store.calendars(for: .event)
    let calendars: [CalendarDTO] = ekCalendars
        .map { cal in
            CalendarDTO(
                id: cal.calendarIdentifier,
                title: cal.title,
                source: cal.source?.title ?? "Local",
                color: colorToHex(cal.cgColor),
                type: calendarTypeString(cal.type)
            )
        }
        .sorted { ($0.source, $0.title) < ($1.source, $1.title) }

    let predicate = store.predicateForEvents(withStart: from, end: to, calendars: ekCalendars)
    let ekEvents = store.events(matching: predicate)

    let events: [EventDTO] = ekEvents
        .sorted { a, b in
            if a.startDate != b.startDate { return a.startDate < b.startDate }
            if a.isAllDay != b.isAllDay { return a.isAllDay && !b.isAllDay }
            return (a.title ?? "") < (b.title ?? "")
        }
        .map { ev in
            let urlStr = ev.url?.absoluteString
            let loc = ev.location?.trimmingCharacters(in: .whitespacesAndNewlines)
            let cleanLoc = (loc?.isEmpty == false) ? loc : nil
            let rawNotes = ev.notes?.trimmingCharacters(in: .whitespacesAndNewlines)
            let cleanNotes: String?
            if let n = rawNotes, !n.isEmpty {
                cleanNotes = String(n.prefix(800))
            } else {
                cleanNotes = nil
            }
            let meetingUrl = extractMeetingUrl(url: urlStr, location: cleanLoc, notes: rawNotes)
            let attendees = ev.attendees ?? []
            let selfDeclined = attendees.contains { $0.isCurrentUser && $0.participantStatus == .declined }
            let eventId = ev.eventIdentifier ?? UUID().uuidString
            let occStart = Int(ev.startDate.timeIntervalSince1970)
            return EventDTO(
                id: "\(eventId)@\(occStart)",
                eventId: eventId,
                calendarId: ev.calendar.calendarIdentifier,
                calendarTitle: ev.calendar.title,
                calendarSource: ev.calendar.source?.title ?? "Local",
                calendarColor: colorToHex(ev.calendar.cgColor),
                title: (ev.title?.isEmpty == false) ? ev.title! : "(제목 없음)",
                startAt: formatter.string(from: ev.startDate),
                endAt: formatter.string(from: ev.endDate),
                isAllDay: ev.isAllDay,
                location: cleanLoc,
                url: urlStr,
                meetingUrl: meetingUrl,
                notes: cleanNotes,
                status: eventStatusString(ev.status),
                attendeeCount: attendees.count,
                organizer: ev.organizer?.name,
                selfDeclined: selfDeclined
            )
        }

    return OutputDTO(
        authorization: "authorized",
        calendars: calendars,
        events: events,
        fetchedAt: nowIso,
        error: nil
    )
}

// Parse CLI arguments
let args = CommandLine.arguments
var outPath: String? = nil
var fromDate: Date? = nil
var toDate: Date? = nil
var requestAccess = false

var i = 1
while i < args.count {
    let arg = args[i]
    if arg == "--out", i + 1 < args.count {
        outPath = args[i + 1]
        i += 2
    } else if arg == "--from", i + 1 < args.count {
        fromDate = parseIsoDate(args[i + 1])
        i += 2
    } else if arg == "--to", i + 1 < args.count {
        toDate = parseIsoDate(args[i + 1])
        i += 2
    } else if arg == "--request-access" {
        requestAccess = true
        i += 1
    } else {
        i += 1
    }
}

let calendar = Calendar.current
let todayStart = calendar.startOfDay(for: Date())
let resolvedFrom = fromDate ?? calendar.date(byAdding: .day, value: -1, to: todayStart)!
let resolvedTo = toDate ?? calendar.date(byAdding: .day, value: 14, to: todayStart)!

let currentStatus = EKEventStore.authorizationStatus(for: .event)

if !requestAccess || currentStatus != .notDetermined {
    let store = EKEventStore()
    let payload = fetchPayload(store: store, from: resolvedFrom, to: resolvedTo)
    writeOutput(payload, outPath: outPath)
    exit(0)
}

// Request full access interactively using AppKit run loop so the macOS TCC dialog appears cleanly
let app = NSApplication.shared
app.setActivationPolicy(.accessory)

let store = EKEventStore()
if #available(macOS 14.0, *) {
    store.requestFullAccessToEvents { granted, error in
        let payload: OutputDTO
        if granted {
            let freshStore = EKEventStore()
            payload = fetchPayload(store: freshStore, from: resolvedFrom, to: resolvedTo)
        } else {
            let status = EKEventStore.authorizationStatus(for: .event)
            payload = OutputDTO(
                authorization: authorizationString(status),
                calendars: [],
                events: [],
                fetchedAt: makeIsoFormatter().string(from: Date()),
                error: error?.localizedDescription
            )
        }
        writeOutput(payload, outPath: outPath)
        exit(0)
    }
} else {
    store.requestAccess(to: .event) { granted, error in
        let payload: OutputDTO
        if granted {
            let freshStore = EKEventStore()
            payload = fetchPayload(store: freshStore, from: resolvedFrom, to: resolvedTo)
        } else {
            let status = EKEventStore.authorizationStatus(for: .event)
            payload = OutputDTO(
                authorization: authorizationString(status),
                calendars: [],
                events: [],
                fetchedAt: makeIsoFormatter().string(from: Date()),
                error: error?.localizedDescription
            )
        }
        writeOutput(payload, outPath: outPath)
        exit(0)
    }
}

app.run()
