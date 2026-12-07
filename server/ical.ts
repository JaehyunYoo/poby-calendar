import type { CalendarEvent, CalendarInfo, IcalFeedConfig } from "../shared/calendar";

const MAX_ICS_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_RECURRENCES = 500;

const WINDOWS_TZ_MAP: Record<string, string> = {
  "Korea Standard Time": "Asia/Seoul",
  "Tokyo Standard Time": "Asia/Tokyo",
  "China Standard Time": "Asia/Shanghai",
  "Taipei Standard Time": "Asia/Taipei",
  "Singapore Standard Time": "Asia/Singapore",
  "India Standard Time": "Asia/Kolkata",
  "UTC": "UTC",
  "GMT Standard Time": "Europe/London",
  "W. Europe Standard Time": "Europe/Berlin",
  "Romance Standard Time": "Europe/Paris",
  "Central European Standard Time": "Europe/Warsaw",
  "Pacific Standard Time": "America/Los_Angeles",
  "Mountain Standard Time": "America/Denver",
  "Central Standard Time": "America/Chicago",
  "Eastern Standard Time": "America/New_York",
  "AUS Eastern Standard Time": "Australia/Sydney",
};

const MEETING_PATTERNS: readonly RegExp[] = [
  /https:\/\/meet\.google\.com\/[a-zA-Z0-9-]+/,
  /https:\/\/[a-zA-Z0-9.-]*zoom\.us\/(?:j|my|w)\/[^\s<>"')\]]+/,
  /https:\/\/teams\.microsoft\.com\/l\/meetup-join\/[^\s<>"')\]]+/,
  /https:\/\/teams\.live\.com\/meet\/[^\s<>"')\]]+/,
  /https:\/\/[a-zA-Z0-9.-]*webex\.com\/(?:meet|join)\/[^\s<>"')\]]+/,
  /https:\/\/whereby\.com\/[^\s<>"')\]]+/,
  /https:\/\/app\.gather\.town\/app\/[^\s<>"')\]]+/,
  /https:\/\/app\.slack\.com\/huddle\/[^\s<>"')\]]+/,
  /https:\/\/meet\.jit\.si\/[^\s<>"')\]]+/,
];

function extractMeetingUrl(sources: Array<string | null | undefined>): string | null {
  for (const text of sources) {
    if (!text) continue;
    for (const pattern of MEETING_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        return match[0].replace(/[.,;)\]]+$/, "");
      }
    }
  }
  return null;
}

function unescapeIcsText(raw: string): string {
  return raw
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function unfoldLines(icsText: string): string[] {
  const normalized = icsText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rawLines = normalized.split("\n");
  const lines: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else if (line.length > 0) {
      lines.push(line);
    }
  }
  return lines;
}

interface ParsedProp {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parsePropertyLine(line: string): ParsedProp | null {
  let inQuotes = false;
  let colonIdx = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ":" && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx === -1) return null;

  const head = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const parts: string[] = [];
  let current = "";
  inQuotes = false;
  for (let i = 0; i < head.length; i++) {
    const ch = head[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === ";" && !inQuotes) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);

  const name = (parts[0] ?? "").trim().toUpperCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < parts.length; i++) {
    const eq = parts[i].indexOf("=");
    if (eq > 0) {
      const k = parts[i].slice(0, eq).trim().toUpperCase();
      let v = parts[i].slice(eq + 1).trim();
      if (v.startsWith('"') && v.endsWith('"')) {
        v = v.slice(1, -1);
      }
      params[k] = v;
    }
  }

  return { name, params, value };
}

function resolveTimeZone(tzid: string | undefined): string | null {
  if (!tzid) return null;
  const cleaned = tzid.replace(/^\/+/, "");
  const mapped = WINDOWS_TZ_MAP[cleaned] ?? cleaned;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: mapped });
    return mapped;
  } catch {
    return null;
  }
}

function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const getParts = (ms: number) => {
    const parts = dtf.formatToParts(new Date(ms));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = Number(p.value);
    }
    return Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second);
  };

  let offset = getParts(guessUtc) - guessUtc;
  let adjusted = guessUtc - offset;
  // Re-evaluate once in case the first guess crossed a DST boundary
  const offset2 = getParts(adjusted) - adjusted;
  if (offset2 !== offset) {
    adjusted = guessUtc - offset2;
  }
  return new Date(adjusted);
}

interface ParsedIcsDate {
  date: Date;
  isAllDay: boolean;
  tzid: string | null;
}

function parseIcsDate(
  value: string,
  params: Record<string, string>,
  defaultTz: string | null,
): ParsedIcsDate | null {
  const trimmed = value.trim();
  const isDateOnly = params.VALUE?.toUpperCase() === "DATE" || /^\d{8}$/.test(trimmed);

  if (isDateOnly) {
    const m = trimmed.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    return { date: d, isAllDay: true, tzid: null };
  }

  const m = trimmed.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const isUtc = m[7] === "Z";

  if (isUtc) {
    return {
      date: new Date(Date.UTC(year, month - 1, day, hour, minute, second)),
      isAllDay: false,
      tzid: "UTC",
    };
  }

  const tz = resolveTimeZone(params.TZID) ?? defaultTz;
  if (tz) {
    return {
      date: zonedWallTimeToUtc(year, month, day, hour, minute, second, tz),
      isAllDay: false,
      tzid: tz,
    };
  }

  return {
    date: new Date(year, month - 1, day, hour, minute, second),
    isAllDay: false,
    tzid: null,
  };
}

function parseDurationMs(raw: string): number {
  const m = raw.trim().match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  const weeks = Number(m[2] ?? 0);
  const days = Number(m[3] ?? 0);
  const hours = Number(m[4] ?? 0);
  const mins = Number(m[5] ?? 0);
  const secs = Number(m[6] ?? 0);
  return sign * (((weeks * 7 + days) * 86400 + hours * 3600 + mins * 60 + secs) * 1000);
}

const WEEKDAY_INDEX: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

function expandRrule(options: {
  rruleRaw: string;
  start: Date;
  durationMs: number;
  windowStart: Date;
  windowEnd: Date;
  exdates: Set<number>;
  overriddenStarts: Set<number>;
}): Date[] {
  const { rruleRaw, start, durationMs, windowStart, windowEnd, exdates, overriddenStarts } = options;
  const rule: Record<string, string> = {};
  for (const part of rruleRaw.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) {
      rule[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim().toUpperCase();
    }
  }

  const freq = rule.FREQ;
  if (!freq) return [start];

  const interval = Math.max(1, Number(rule.INTERVAL ?? "1") || 1);
  const count = rule.COUNT ? Math.max(1, Number(rule.COUNT) || 1) : Number.POSITIVE_INFINITY;
  let untilMs = windowEnd.getTime();
  if (rule.UNTIL) {
    const parsedUntil = parseIcsDate(rule.UNTIL, {}, "UTC");
    if (parsedUntil) {
      untilMs = Math.min(untilMs, parsedUntil.date.getTime());
    }
  }

  const byDays = rule.BYDAY
    ? rule.BYDAY.split(",")
        .map((token) => WEEKDAY_INDEX[token.slice(-2)])
        .filter((d): d is number => d !== undefined)
    : null;

  const byMonthDay = rule.BYMONTHDAY ? Number(rule.BYMONTHDAY.split(",")[0]) : null;

  const results: Date[] = [];
  let emittedTotal = 0;
  let step = 0;
  const maxSteps = 2000;

  const tryEmit = (candidate: Date): boolean => {
    const ms = candidate.getTime();
    if (ms < start.getTime()) return true;
    if (ms > untilMs) return false;
    emittedTotal++;
    if (emittedTotal > count) return false;

    const endMs = ms + Math.max(durationMs, 1);
    const roundedSec = Math.floor(ms / 1000);
    if (
      endMs > windowStart.getTime() &&
      ms < windowEnd.getTime() &&
      !exdates.has(roundedSec) &&
      !overriddenStarts.has(roundedSec)
    ) {
      results.push(candidate);
    }
    return results.length < MAX_RECURRENCES;
  };

  while (step < maxSteps) {
    if (freq === "DAILY") {
      const candidate = new Date(start.getTime() + step * interval * 86_400_000);
      if (!tryEmit(candidate)) break;
    } else if (freq === "WEEKLY") {
      const weekBase = new Date(start.getTime() + step * interval * 7 * 86_400_000);
      if (byDays && byDays.length > 0) {
        const baseDow = weekBase.getDay();
        const sunday = new Date(weekBase.getTime() - baseDow * 86_400_000);
        const sortedDays = [...new Set(byDays)].sort((a, b) => a - b);
        let cont = true;
        for (const dow of sortedDays) {
          const candidate = new Date(sunday.getTime() + dow * 86_400_000);
          if (!tryEmit(candidate)) {
            cont = false;
            break;
          }
        }
        if (!cont) break;
      } else {
        if (!tryEmit(weekBase)) break;
      }
    } else if (freq === "MONTHLY") {
      const candidate = new Date(start);
      candidate.setMonth(start.getMonth() + step * interval);
      if (byMonthDay && byMonthDay > 0) {
        candidate.setDate(byMonthDay);
      }
      if (!tryEmit(candidate)) break;
    } else if (freq === "YEARLY") {
      const candidate = new Date(start);
      candidate.setFullYear(start.getFullYear() + step * interval);
      if (!tryEmit(candidate)) break;
    } else {
      tryEmit(start);
      break;
    }
    step++;
  }

  return results;
}

interface RawVEvent {
  uid: string;
  summary: string;
  description: string | null;
  location: string | null;
  url: string | null;
  conferenceUrl: string | null;
  status: string;
  organizer: string | null;
  attendeeCount: number;
  selfDeclined: boolean;
  start: ParsedIcsDate | null;
  end: ParsedIcsDate | null;
  durationMs: number | null;
  rrule: string | null;
  exdates: Set<number>;
  recurrenceIdSec: number | null;
}

export function parseIcsFeed(options: {
  icsText: string;
  feed: IcalFeedConfig;
  windowStart: Date;
  windowEnd: Date;
}): { calendar: CalendarInfo; events: CalendarEvent[] } {
  const { icsText, feed, windowStart, windowEnd } = options;
  const lines = unfoldLines(icsText);

  let calName = feed.name;
  let defaultTz: string | null = null;
  const rawEvents: RawVEvent[] = [];
  let cur: RawVEvent | null = null;
  let inAlarm = false;

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === "BEGIN:VALARM") {
      inAlarm = true;
      continue;
    }
    if (upper === "END:VALARM") {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;

    if (upper === "BEGIN:VEVENT") {
      cur = {
        uid: "",
        summary: "",
        description: null,
        location: null,
        url: null,
        conferenceUrl: null,
        status: "confirmed",
        organizer: null,
        attendeeCount: 0,
        selfDeclined: false,
        start: null,
        end: null,
        durationMs: null,
        rrule: null,
        exdates: new Set<number>(),
        recurrenceIdSec: null,
      };
      continue;
    }

    if (upper === "END:VEVENT") {
      if (cur && cur.start) {
        rawEvents.push(cur);
      }
      cur = null;
      continue;
    }

    const prop = parsePropertyLine(line);
    if (!prop) continue;

    if (!cur) {
      if (prop.name === "X-WR-CALNAME" && prop.value.trim()) {
        if (!feed.name || feed.name === "iCal") {
          calName = unescapeIcsText(prop.value.trim());
        }
      } else if (prop.name === "X-WR-TIMEZONE") {
        defaultTz = resolveTimeZone(prop.value.trim());
      }
      continue;
    }

    switch (prop.name) {
      case "UID":
        cur.uid = prop.value.trim();
        break;
      case "SUMMARY":
        cur.summary = unescapeIcsText(prop.value.trim());
        break;
      case "DESCRIPTION": {
        const text = unescapeIcsText(prop.value).trim();
        cur.description = text ? text.slice(0, 800) : null;
        break;
      }
      case "LOCATION": {
        const text = unescapeIcsText(prop.value).trim();
        cur.location = text || null;
        break;
      }
      case "URL":
        cur.url = prop.value.trim() || null;
        break;
      case "X-GOOGLE-CONFERENCE":
        cur.conferenceUrl = prop.value.trim() || null;
        break;
      case "STATUS": {
        const s = prop.value.trim().toLowerCase();
        cur.status = s === "cancelled" ? "canceled" : s || "confirmed";
        break;
      }
      case "ORGANIZER":
        cur.organizer = prop.params.CN ? unescapeIcsText(prop.params.CN) : null;
        break;
      case "ATTENDEE":
        cur.attendeeCount++;
        break;
      case "DTSTART":
        cur.start = parseIcsDate(prop.value, prop.params, defaultTz);
        break;
      case "DTEND":
        cur.end = parseIcsDate(prop.value, prop.params, defaultTz);
        break;
      case "DURATION":
        cur.durationMs = parseDurationMs(prop.value);
        break;
      case "RRULE":
        cur.rrule = prop.value.trim();
        break;
      case "EXDATE":
        for (const item of prop.value.split(",")) {
          const parsed = parseIcsDate(item, prop.params, defaultTz);
          if (parsed) cur.exdates.add(Math.floor(parsed.date.getTime() / 1000));
        }
        break;
      case "RECURRENCE-ID": {
        const parsed = parseIcsDate(prop.value, prop.params, defaultTz);
        if (parsed) cur.recurrenceIdSec = Math.floor(parsed.date.getTime() / 1000);
        break;
      }
      default:
        break;
    }
  }

  // Track overridden recurrence instances by UID
  const overridesByUid = new Map<string, Set<number>>();
  for (const ev of rawEvents) {
    if (ev.uid && ev.recurrenceIdSec !== null) {
      let set = overridesByUid.get(ev.uid);
      if (!set) {
        set = new Set<number>();
        overridesByUid.set(ev.uid, set);
      }
      set.add(ev.recurrenceIdSec);
    }
  }

  const calendarId = `ical:${feed.id}`;
  const calendar: CalendarInfo = {
    id: calendarId,
    title: calName,
    source: "iCal",
    color: feed.color || "#4285F4",
    type: "ical",
  };

  const events: CalendarEvent[] = [];

  for (const ev of rawEvents) {
    if (!ev.start) continue;
    const startDate = ev.start.date;
    const isAllDay = ev.start.isAllDay;
    const durationMs = ev.end
      ? Math.max(0, ev.end.date.getTime() - startDate.getTime())
      : ev.durationMs !== null
        ? Math.max(0, ev.durationMs)
        : isAllDay
          ? 86_400_000
          : 3_600_000;

    const occurrences: Date[] =
      ev.rrule && ev.recurrenceIdSec === null
        ? expandRrule({
            rruleRaw: ev.rrule,
            start: startDate,
            durationMs,
            windowStart,
            windowEnd,
            exdates: ev.exdates,
            overriddenStarts: overridesByUid.get(ev.uid) ?? new Set<number>(),
          })
        : [startDate];

    const meetingUrl = extractMeetingUrl([ev.conferenceUrl, ev.url, ev.location, ev.description]);
    const baseId = ev.uid || `${feed.id}-${startDate.getTime()}`;

    for (const occStart of occurrences) {
      const occEnd = new Date(occStart.getTime() + durationMs);
      if (occEnd.getTime() <= windowStart.getTime() || occStart.getTime() >= windowEnd.getTime()) {
        continue;
      }

      const occSec = Math.floor(occStart.getTime() / 1000);
      events.push({
        id: `${calendarId}:${baseId}@${occSec}`,
        eventId: baseId,
        calendarId,
        calendarTitle: calendar.title,
        calendarSource: "iCal",
        calendarColor: calendar.color,
        title: ev.summary || "(No title)",
        startAt: occStart.toISOString(),
        endAt: occEnd.toISOString(),
        isAllDay,
        location: ev.location,
        url: ev.url,
        meetingUrl,
        notes: ev.description,
        status: ev.status,
        attendeeCount: ev.attendeeCount,
        organizer: ev.organizer,
        selfDeclined: ev.selfDeclined,
      });
    }
  }

  return { calendar, events };
}

export function normalizeFeedUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.toLowerCase().startsWith("webcal://")) {
    return `https://${trimmed.slice("webcal://".length)}`;
  }
  return trimmed;
}

export async function fetchIcalFeed(options: {
  feed: IcalFeedConfig;
  windowStart: Date;
  windowEnd: Date;
}): Promise<{ calendar: CalendarInfo; events: CalendarEvent[] }> {
  const normalizedUrl = normalizeFeedUrl(options.feed.url);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(normalizedUrl);
  } catch {
    throw new Error("Invalid URL format");
  }
  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    throw new Error("Only http(s) and webcal URLs are supported");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(parsedUrl.toString(), {
      headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5" },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const text = await response.text();
  if (text.length > MAX_ICS_BYTES) {
    throw new Error("iCal feed exceeds 10 MB limit");
  }
  if (!text.includes("BEGIN:VCALENDAR")) {
    throw new Error("Response is not a valid iCalendar (.ics) file");
  }

  return parseIcsFeed({
    icsText: text,
    feed: options.feed,
    windowStart: options.windowStart,
    windowEnd: options.windowEnd,
  });
}
