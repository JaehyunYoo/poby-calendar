import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { RpcInput } from "@getpaseo/plugin";
import type { PluginSettings } from "@getpaseo/plugin/server";
import {
  type CalendarAuthStatus,
  type CalendarEvent,
  type CalendarInfo,
  type CalendarSettingsValues,
  type CalendarSnapshot,
  type calendarSettings,
  calendarAuthStatusSchema,
  calendarEventSchema,
  calendarInfoSchema,
  DEFAULT_CALENDAR_SETTINGS,
  type getCalendarSnapshotRpc,
  type IcalFeedError,
} from "../shared/calendar";
import { fetchIcalFeed } from "./ical";
import { z } from "zod";

const execFileAsync = promisify(execFile);
const CACHE_TTL_MS = 20_000;

const rawHelperPayloadSchema = z.object({
  authorization: calendarAuthStatusSchema,
  calendars: z.array(calendarInfoSchema),
  events: z.array(calendarEventSchema),
  fetchedAt: z.string(),
  error: z.string().nullable(),
});

interface CacheEntry {
  key: string;
  fetchedAtMs: number;
  data: CalendarSnapshot;
}

let cached: CacheEntry | null = null;
const inflight = new Map<string, Promise<CalendarSnapshot>>();
let settingsHandle: PluginSettings<typeof calendarSettings.schema> | null = null;

export function bindCalendarSettings(handle: PluginSettings<typeof calendarSettings.schema>) {
  settingsHandle = handle;
}

export function clearCalendarCache() {
  cached = null;
}

async function readCurrentPrefs(): Promise<CalendarSettingsValues> {
  if (!settingsHandle) return DEFAULT_CALENDAR_SETTINGS;
  try {
    const state = await settingsHandle.read();
    if (state.status === "ready") return state.values;
  } catch (err) {
    console.error("[poby-calendar] settings read error:", err);
  }
  return DEFAULT_CALENDAR_SETTINGS;
}

function resolveHelperAppPath(): string | null {
  if (process.platform !== "darwin") return null;
  const candidates: string[] = [
    path.join(homedir(), "Library", "Application Support", "poby-calendar", "PobyCalendarHelper.app"),
  ];

  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(
      path.resolve(here, "helper/PobyCalendarHelper.app"),
      path.resolve(here, "server/helper/PobyCalendarHelper.app"),
      path.resolve(here, "../server/helper/PobyCalendarHelper.app"),
    );
  } catch {
    // ignore if import.meta.url is not a file URL
  }

  candidates.push(path.resolve(process.cwd(), "server/helper/PobyCalendarHelper.app"));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function buildDateWindow(daysBack: number, daysAhead: number): { from: Date; to: Date } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const from = new Date(start.getTime() - daysBack * 86_400_000);
  const to = new Date(start.getTime() + (daysAhead + 1) * 86_400_000);
  return { from, to };
}

async function runMacosHelper(options: {
  from: Date;
  to: Date;
  requestAccess: boolean;
}): Promise<{
  available: boolean;
  authorization: CalendarAuthStatus;
  calendars: CalendarInfo[];
  events: CalendarEvent[];
  error: string | null;
}> {
  const helperApp = resolveHelperAppPath();
  if (!helperApp) {
    return {
      available: false,
      authorization: "unsupported",
      calendars: [],
      events: [],
      error: null,
    };
  }

  const outFile = path.join(tmpdir(), `poby-calendar-${randomUUID()}.json`);
  const args = [
    "-g",
    "-W",
    "-n",
    "-a",
    helperApp,
    "--args",
    "--out",
    outFile,
    "--from",
    options.from.toISOString(),
    "--to",
    options.to.toISOString(),
  ];
  if (options.requestAccess) {
    args.push("--request-access");
  }

  try {
    try {
      await execFileAsync("/usr/bin/open", args, {
        timeout: options.requestAccess ? 90_000 : 15_000,
      });
    } catch (openErr) {
      // macOS `open -W` can fail with `kevent() failed: No such process` when the helper exits
      // faster than LaunchServices attaches its wait handle. If outFile was already written, proceed.
      if (!existsSync(outFile)) {
        throw openErr;
      }
    }

    if (!existsSync(outFile)) {
      return {
        available: true,
        authorization: "denied",
        calendars: [],
        events: [],
        error: "Helper exited without producing calendar output.",
      };
    }

    const raw = await readFile(outFile, "utf8");
    const rawJson = JSON.parse(raw) as Record<string, unknown>;
    const rawEvents = Array.isArray(rawJson.events) ? rawJson.events : [];
    const normalized = {
      authorization: rawJson.authorization,
      calendars: Array.isArray(rawJson.calendars) ? rawJson.calendars : [],
      events: rawEvents.map((ev: Record<string, unknown>) => ({
        ...ev,
        location: ev.location ?? null,
        url: ev.url ?? null,
        meetingUrl: ev.meetingUrl ?? null,
        notes: ev.notes ?? null,
        organizer: ev.organizer ?? null,
      })),
      fetchedAt: rawJson.fetchedAt,
      error: rawJson.error ?? null,
    };
    const parsed = rawHelperPayloadSchema.parse(normalized);
    return {
      available: true,
      authorization: parsed.authorization,
      calendars: parsed.calendars,
      events: parsed.events,
      error: parsed.error,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[poby-calendar] helper error:", message);
    return {
      available: true,
      authorization: "denied",
      calendars: [],
      events: [],
      error: message,
    };
  } finally {
    await unlink(outFile).catch(() => {});
  }
}

async function buildCombinedSnapshot(options: {
  daysBack: number;
  daysAhead: number;
  requestMacosAccess: boolean;
}): Promise<CalendarSnapshot> {
  const prefs = await readCurrentPrefs();
  const { from, to } = buildDateWindow(options.daysBack, options.daysAhead);
  const helperPath = resolveHelperAppPath();
  const macosAvailable = helperPath !== null;

  const shouldUseMacos =
    macosAvailable && (prefs.sourceMode === "auto" || prefs.sourceMode === "macos");
  const enabledIcalFeeds =
    prefs.sourceMode === "auto" || prefs.sourceMode === "ical"
      ? prefs.icalFeeds.filter((f) => f.enabled && f.url.trim().length > 0)
      : [];

  const macosPromise = shouldUseMacos
    ? runMacosHelper({ from, to, requestAccess: options.requestMacosAccess })
    : Promise.resolve({
        available: macosAvailable,
        authorization: (macosAvailable ? "not_determined" : "unsupported") as CalendarAuthStatus,
        calendars: [] as CalendarInfo[],
        events: [] as CalendarEvent[],
        error: null as string | null,
      });

  const icalPromises = enabledIcalFeeds.map(async (feed) => {
    try {
      const res = await fetchIcalFeed({ feed, windowStart: from, windowEnd: to });
      return { ok: true as const, feed, res };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch feed";
      console.error(`[poby-calendar] iCal feed "${feed.name}" failed: ${message}`);
      return { ok: false as const, feed, message };
    }
  });

  const [macosRes, icalResults] = await Promise.all([macosPromise, Promise.all(icalPromises)]);

  const calendars: CalendarInfo[] = [...macosRes.calendars];
  const events: CalendarEvent[] = [...macosRes.events];
  const icalErrors: IcalFeedError[] = [];
  let icalSucceededCount = 0;

  for (const item of icalResults) {
    if (item.ok) {
      icalSucceededCount++;
      calendars.push(item.res.calendar);
      events.push(...item.res.events);
    } else {
      icalErrors.push({
        feedId: item.feed.id,
        feedName: item.feed.name,
        message: item.message,
      });
    }
  }

  events.sort((a, b) => {
    const aStart = Date.parse(a.startAt);
    const bStart = Date.parse(b.startAt);
    if (aStart !== bStart) return aStart - bStart;
    if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
    return a.title.localeCompare(b.title);
  });

  let authorization: CalendarAuthStatus;
  if (macosRes.authorization === "authorized" || icalSucceededCount > 0) {
    authorization = "authorized";
  } else if (shouldUseMacos && enabledIcalFeeds.length === 0) {
    authorization = macosRes.authorization;
  } else if (enabledIcalFeeds.length === 0) {
    authorization = "unconfigured";
  } else {
    // Only iCal feeds enabled, and all failed
    authorization = "authorized";
  }

  const topError =
    authorization !== "authorized"
      ? macosRes.error
      : macosRes.error ?? (icalSucceededCount === 0 && icalErrors.length > 0 ? icalErrors[0].message : null);

  return {
    authorization,
    macosAvailable,
    macosAuthorization: macosRes.authorization,
    platform: process.platform,
    calendars,
    events,
    icalErrors,
    fetchedAt: new Date().toISOString(),
    error: topError,
  };
}

export async function getCalendarSnapshot(
  input: RpcInput<typeof getCalendarSnapshotRpc>,
  options?: { maxAgeMs?: number },
): Promise<CalendarSnapshot> {
  const daysBack = input.daysBack ?? 1;
  const daysAhead = input.daysAhead ?? 14;
  const force = input.force ?? false;
  const maxAgeMs = options?.maxAgeMs ?? CACHE_TTL_MS;
  const key = `${daysBack}:${daysAhead}`;

  if (!force && cached && cached.key === key && Date.now() - cached.fetchedAtMs < maxAgeMs) {
    return cached.data;
  }

  const existing = inflight.get(key);
  if (existing && !force) {
    return existing;
  }

  const promise = buildCombinedSnapshot({
    daysBack,
    daysAhead,
    requestMacosAccess: false,
  })
    .then((data) => {
      if (data.authorization === "authorized" && !data.error) {
        cached = { key, fetchedAtMs: Date.now(), data };
      } else {
        cached = null;
      }
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === promise) {
        inflight.delete(key);
      }
    });

  inflight.set(key, promise);
  return promise;
}

export async function requestCalendarAccess(): Promise<CalendarSnapshot> {
  cached = null;
  const data = await buildCombinedSnapshot({
    daysBack: 1,
    daysAhead: 14,
    requestMacosAccess: true,
  });
  if (data.authorization === "authorized" && !data.error) {
    cached = { key: "1:14", fetchedAtMs: Date.now(), data };
  }
  return data;
}

export async function openCalendarPrivacySettings(): Promise<{ ok: boolean }> {
  if (process.platform !== "darwin") {
    return { ok: false };
  }
  try {
    await execFileAsync("/usr/bin/open", [
      "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars",
    ]);
    return { ok: true };
  } catch (err) {
    console.error("[poby-calendar] failed to open privacy settings:", err);
    return { ok: false };
  }
}

export async function openAppleCalendarApp(): Promise<{ ok: boolean }> {
  if (process.platform !== "darwin") {
    return { ok: false };
  }
  try {
    await execFileAsync("/usr/bin/open", ["-a", "Calendar"]);
    return { ok: true };
  } catch (err) {
    console.error("[poby-calendar] failed to open Calendar app:", err);
    return { ok: false };
  }
}
