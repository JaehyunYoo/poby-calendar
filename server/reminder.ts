import { createHash } from "node:crypto";
import type { PluginNotifications, PluginSettings } from "@getpaseo/plugin/server";
import {
  type CalendarEvent,
  type CalendarSettingsValues,
  type calendarSettings,
  DEFAULT_CALENDAR_SETTINGS,
} from "../shared/calendar";
import { clearCalendarCache, getCalendarSnapshot } from "./calendar";

const CHECK_INTERVAL_MS = 30_000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

function makeNotificationKey(dedupeKey: string): string {
  const hash = createHash("sha256").update(dedupeKey).digest("hex").slice(0, 32);
  return `poby-cal:${hash}`;
}

function isKoreanRuntime(): boolean {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    return loc.startsWith("ko");
  } catch {
    return false;
  }
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function meetingProvider(url: string | null, ko: boolean): string | null {
  if (!url) return null;
  const lower = url.toLowerCase();
  if (lower.includes("meet.google.com")) return "Google Meet";
  if (lower.includes("zoom.us")) return "Zoom";
  if (lower.includes("teams.microsoft.com") || lower.includes("teams.live.com")) return "Teams";
  if (lower.includes("webex.com")) return "Webex";
  if (lower.includes("whereby.com")) return "Whereby";
  if (lower.includes("gather.town")) return "Gather";
  if (lower.includes("slack.com/huddle")) return "Huddle";
  return ko ? "화상회의" : "Video call";
}

function buildBody(ev: CalendarEvent, ko: boolean): string {
  const parts: string[] = [`${formatTime(ev.startAt)} - ${formatTime(ev.endAt)}`, ev.calendarTitle];
  const provider = meetingProvider(ev.meetingUrl, ko);
  if (provider) {
    parts.push(provider);
  } else if (ev.location) {
    parts.push(ev.location);
  }
  return parts.join(" · ");
}

export function startReminderScheduler(options: {
  notifications: PluginNotifications;
  settings: PluginSettings<typeof calendarSettings.schema>;
}): () => void {
  const { notifications, settings } = options;
  let currentPrefs: CalendarSettingsValues = DEFAULT_CALENDAR_SETTINGS;
  let stopped = false;
  let checking = false;

  const sentKeys = new Map<string, number>();

  const pruneSentKeys = (nowMs: number) => {
    for (const [key, endMs] of sentKeys) {
      if (endMs + RETENTION_MS < nowMs) {
        sentKeys.delete(key);
      }
    }
  };

  const checkOnce = async () => {
    if (stopped || checking) return;
    if (!currentPrefs.reminderEnabled && !currentPrefs.notifyAtStart) return;

    checking = true;
    try {
      const snapshot = await getCalendarSnapshot(
        {
          daysBack: 1,
          daysAhead: currentPrefs.daysAhead,
        },
        { maxAgeMs: currentPrefs.refreshIntervalSec * 1000 },
      );
      if (stopped || snapshot.authorization !== "authorized") return;

      const ko = isKoreanRuntime();
      const nowMs = Date.now();
      pruneSentKeys(nowMs);

      const hiddenSet = new Set(currentPrefs.hiddenCalendarIds);
      const preWindowMs = currentPrefs.reminderMinutes * 60_000;

      for (const ev of snapshot.events) {
        if (ev.isAllDay) continue;
        if (ev.status === "canceled") continue;
        if (hiddenSet.has(ev.calendarId)) continue;
        if (currentPrefs.hideDeclined && ev.selfDeclined) continue;

        const startMs = new Date(ev.startAt).getTime();
        const endMs = new Date(ev.endAt).getTime();
        if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

        const msUntil = startMs - nowMs;

        if (currentPrefs.reminderEnabled && msUntil > 0 && msUntil <= preWindowMs) {
          const dedupeKey = `pre:${ev.id}:${currentPrefs.reminderMinutes}`;
          if (!sentKeys.has(dedupeKey)) {
            sentKeys.set(dedupeKey, endMs);
            const minsLeft = Math.max(1, Math.ceil(msUntil / 60_000));
            const title = ko
              ? minsLeft <= 1
                ? `곧 시작 · ${ev.title}`
                : `${minsLeft}분 뒤 · ${ev.title}`
              : minsLeft <= 1
                ? `Starting soon · ${ev.title}`
                : `In ${minsLeft}m · ${ev.title}`;
            try {
              await notifications.send({
                title,
                body: buildBody(ev, ko),
                key: makeNotificationKey(dedupeKey),
                open: { type: "screen", screenId: "calendar" },
                data: {
                  eventId: ev.id,
                  ...(ev.meetingUrl ? { meetingUrl: ev.meetingUrl } : {}),
                },
              });
            } catch (err) {
              console.error("[poby-calendar] failed to send reminder:", err);
            }
          }
        }

        if (currentPrefs.notifyAtStart && msUntil <= 30_000 && msUntil >= -90_000) {
          const dedupeKey = `start:${ev.id}`;
          if (!sentKeys.has(dedupeKey)) {
            sentKeys.set(dedupeKey, endMs);
            try {
              await notifications.send({
                title: ko ? `지금 시작 · ${ev.title}` : `Starting now · ${ev.title}`,
                body: buildBody(ev, ko),
                key: makeNotificationKey(dedupeKey),
                open: { type: "screen", screenId: "calendar" },
                data: {
                  eventId: ev.id,
                  ...(ev.meetingUrl ? { meetingUrl: ev.meetingUrl } : {}),
                },
              });
            } catch (err) {
              console.error("[poby-calendar] failed to send start reminder:", err);
            }
          }
        }
      }
    } catch (err) {
      console.error("[poby-calendar] reminder check error:", err);
    } finally {
      checking = false;
    }
  };

  const unsubscribe = settings.subscribe((state) => {
    if (state.status === "ready") {
      currentPrefs = state.values;
      clearCalendarCache();
      void checkOnce();
    }
  });

  void settings
    .read()
    .then((state) => {
      if (stopped) return;
      if (state.status === "ready") {
        currentPrefs = state.values;
      }
      return checkOnce();
    })
    .catch((err) => {
      console.error("[poby-calendar] failed to read initial settings:", err);
    });

  const timer = setInterval(() => {
    void checkOnce();
  }, CHECK_INTERVAL_MS);

  return () => {
    stopped = true;
    clearInterval(timer);
    unsubscribe();
  };
}
