import { useRpc, useSettings, useTranslation } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  type CalendarEvent,
  type CalendarSettingsValues,
  calendarSettings,
  DEFAULT_CALENDAR_SETTINGS,
  getCalendarSnapshotRpc,
  openAppleCalendarRpc,
  openCalendarPrivacyRpc,
  requestCalendarAccessRpc,
} from "../shared/calendar";
import { calendarMessages, isKoreanLocale } from "./i18n";

const DAY_NAMES_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;
const DAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_NAMES_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

let openSettingsHandler: (() => void) | null = null;

export function setOpenSettingsHandler(handler: (() => void) | null) {
  openSettingsHandler = handler;
}

export function openCalendarSettings() {
  openSettingsHandler?.();
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatTimeRange(event: CalendarEvent, locale: string): string {
  if (event.isAllDay) return isKoreanLocale(locale) ? "종일" : "All day";
  return `${formatTime(event.startAt)} - ${formatTime(event.endAt)}`;
}

export function formatDayHeading(
  date: Date,
  now: Date,
  locale: string,
): {
  title: string;
  isToday: boolean;
  isTomorrow: boolean;
} {
  const ko = isKoreanLocale(locale);
  const todayStart = startOfDay(now);
  const tomorrowStart = addDays(todayStart, 1);
  const targetStart = startOfDay(date);

  const dateStr = ko
    ? `${targetStart.getMonth() + 1}월 ${targetStart.getDate()}일 (${DAY_NAMES_KO[targetStart.getDay()]})`
    : `${DAY_NAMES_EN[targetStart.getDay()]}, ${MONTH_NAMES_EN[targetStart.getMonth()]} ${targetStart.getDate()}`;

  if (targetStart.getTime() === todayStart.getTime()) {
    return {
      title: ko ? `오늘 · ${dateStr}` : `Today · ${dateStr}`,
      isToday: true,
      isTomorrow: false,
    };
  }
  if (targetStart.getTime() === tomorrowStart.getTime()) {
    return {
      title: ko ? `내일 · ${dateStr}` : `Tomorrow · ${dateStr}`,
      isToday: false,
      isTomorrow: true,
    };
  }
  return { title: dateStr, isToday: false, isTomorrow: false };
}

export function formatCountdown(
  startMs: number,
  endMs: number,
  nowMs: number,
  locale: string,
): { text: string; isLive: boolean; minutesUntil: number } {
  const ko = isKoreanLocale(locale);
  if (nowMs >= startMs && nowMs < endMs) {
    const remainingMin = Math.max(1, Math.ceil((endMs - nowMs) / 60_000));
    if (ko) {
      return {
        text: remainingMin <= 60 ? `진행 중 · ${remainingMin}분 남음` : "진행 중",
        isLive: true,
        minutesUntil: 0,
      };
    }
    return {
      text: remainingMin <= 60 ? `Live · ${remainingMin}m left` : "Live",
      isLive: true,
      minutesUntil: 0,
    };
  }
  const diffMin = Math.ceil((startMs - nowMs) / 60_000);
  if (diffMin <= 1) {
    return { text: ko ? "곧 시작" : "Starting soon", isLive: false, minutesUntil: diffMin };
  }
  if (diffMin < 60) {
    return {
      text: ko ? `${diffMin}분 뒤` : `In ${diffMin}m`,
      isLive: false,
      minutesUntil: diffMin,
    };
  }
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) {
    if (ko) {
      return {
        text: mins > 0 ? `${hours}시간 ${mins}분` : `${hours}시간 뒤`,
        isLive: false,
        minutesUntil: diffMin,
      };
    }
    return {
      text: mins > 0 ? `In ${hours}h ${mins}m` : `In ${hours}h`,
      isLive: false,
      minutesUntil: diffMin,
    };
  }
  const days = Math.floor(hours / 24);
  return {
    text: ko ? `${days}일 뒤` : `In ${days}d`,
    isLive: false,
    minutesUntil: diffMin,
  };
}

export function formatShortBadge(
  startMs: number,
  endMs: number,
  nowMs: number,
  locale: string,
): string {
  const ko = isKoreanLocale(locale);
  if (nowMs >= startMs && nowMs < endMs) return ko ? "진행 중" : "Live";
  const diffMin = Math.ceil((startMs - nowMs) / 60_000);
  if (diffMin <= 1) return ko ? "곧 시작" : "Now";
  if (diffMin < 60) return ko ? `${diffMin}분 뒤` : `In ${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (mins === 0) return ko ? `${hours}시간 뒤` : `In ${hours}h`;
  return `${hours}h ${mins}m`;
}

export function meetingLabel(url: string, locale: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("meet.google.com")) return "Google Meet";
  if (lower.includes("zoom.us")) return "Zoom";
  if (lower.includes("teams.microsoft.com") || lower.includes("teams.live.com")) return "Teams";
  if (lower.includes("webex.com")) return "Webex";
  if (lower.includes("whereby.com")) return "Whereby";
  if (lower.includes("gather.town")) return "Gather";
  if (lower.includes("slack.com/huddle")) return "Huddle";
  return isKoreanLocale(locale) ? "화상회의" : "Video call";
}

export function eventOverlapsDay(event: CalendarEvent, dayStart: Date): boolean {
  const dayStartMs = dayStart.getTime();
  const dayEndMs = addDays(dayStart, 1).getTime();
  const evStartMs = new Date(event.startAt).getTime();
  const evEndMs = new Date(event.endAt).getTime();

  if (event.isAllDay) {
    return evStartMs < dayEndMs && evEndMs > dayStartMs;
  }
  if (evStartMs === evEndMs) {
    return evStartMs >= dayStartMs && evStartMs < dayEndMs;
  }
  return evStartMs < dayEndMs && evEndMs > dayStartMs;
}

export interface DayGroup {
  dateKey: string;
  date: Date;
  title: string;
  isToday: boolean;
  isTomorrow: boolean;
  events: CalendarEvent[];
}

export function useCalendarPreferences() {
  const settings = useSettings(calendarSettings);
  const values: CalendarSettingsValues =
    settings.status === "ready" ? settings.values : DEFAULT_CALENDAR_SETTINGS;
  return { settings, values };
}

export function useNowTick(intervalMs = 30_000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return nowMs;
}

export function useCalendarData(hostId: string, options?: { daysBack?: number; daysAhead?: number }) {
  const { locale } = useTranslation(calendarMessages);
  const { values: prefs } = useCalendarPreferences();
  const getSnapshot = useRpc(getCalendarSnapshotRpc);
  const requestAccessRpc = useRpc(requestCalendarAccessRpc);
  const openPrivacyRpc = useRpc(openCalendarPrivacyRpc);
  const openAppRpc = useRpc(openAppleCalendarRpc);
  const queryClient = useQueryClient();
  const nowMs = useNowTick(30_000);

  const daysBack = options?.daysBack ?? 1;
  const daysAhead = options?.daysAhead ?? prefs.daysAhead;

  const queryKey = ["poby-calendar", hostId, daysBack, daysAhead] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => getSnapshot({ daysBack, daysAhead }),
    refetchInterval: prefs.refreshIntervalSec * 1000,
    staleTime: 15_000,
  });

  const refreshMutation = useMutation({
    mutationFn: () => getSnapshot({ daysBack, daysAhead, force: true }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      queryClient.invalidateQueries({ queryKey: ["poby-calendar", hostId] });
    },
  });

  const requestAccessMutation = useMutation({
    mutationFn: () => requestAccessRpc({}),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      queryClient.invalidateQueries({ queryKey: ["poby-calendar", hostId] });
    },
  });

  const openPrivacyMutation = useMutation({
    mutationFn: () => openPrivacyRpc({}),
  });

  const openAppMutation = useMutation({
    mutationFn: () => openAppRpc({}),
  });

  const snapshot = query.data;

  const filteredEvents = useMemo(() => {
    if (!snapshot) return [];
    const hiddenSet = new Set(prefs.hiddenCalendarIds);
    return snapshot.events.filter((ev) => {
      if (ev.status === "canceled") return false;
      if (hiddenSet.has(ev.calendarId)) return false;
      if (prefs.hideDeclined && ev.selfDeclined) return false;
      return true;
    });
  }, [snapshot, prefs.hiddenCalendarIds, prefs.hideDeclined]);

  const computed = useMemo(() => {
    const now = new Date(nowMs);
    const todayStart = startOfDay(now);
    const tomorrowStart = addDays(todayStart, 1);

    const todayEvents = filteredEvents.filter((ev) => eventOverlapsDay(ev, todayStart));
    const tomorrowEvents = filteredEvents.filter((ev) => eventOverlapsDay(ev, tomorrowStart));

    const todayTimed = todayEvents.filter((ev) => !ev.isAllDay);
    const todayAllDay = todayEvents.filter((ev) => ev.isAllDay);

    const currentEvent =
      todayTimed.find((ev) => {
        const s = new Date(ev.startAt).getTime();
        const e = new Date(ev.endAt).getTime();
        return nowMs >= s && nowMs < e;
      }) ?? null;

    const nextTimedToday =
      todayTimed.find((ev) => new Date(ev.startAt).getTime() > nowMs) ?? null;

    const upcomingAll = filteredEvents.filter((ev) => {
      if (ev.isAllDay) return false;
      return new Date(ev.endAt).getTime() > nowMs;
    });

    const nextEventAnyDay = upcomingAll[0] ?? null;

    const remainingTodayCount = todayTimed.filter(
      (ev) => new Date(ev.endAt).getTime() > nowMs,
    ).length;

    const dayGroups: DayGroup[] = [];
    for (let offset = 0; offset <= daysAhead; offset++) {
      const dayDate = addDays(todayStart, offset);
      const dayEvents = filteredEvents.filter((ev) => eventOverlapsDay(ev, dayDate));
      if (dayEvents.length > 0 || offset === 0) {
        const heading = formatDayHeading(dayDate, now, locale);
        dayGroups.push({
          dateKey: localDateKey(dayDate),
          date: dayDate,
          title: heading.title,
          isToday: heading.isToday,
          isTomorrow: heading.isTomorrow,
          events: dayEvents,
        });
      }
    }

    return {
      now,
      todayEvents,
      tomorrowEvents,
      todayTimed,
      todayAllDay,
      currentEvent,
      nextTimedToday,
      nextEventAnyDay,
      remainingTodayCount,
      dayGroups,
    };
  }, [filteredEvents, nowMs, daysAhead, locale]);

  return {
    prefs,
    nowMs,
    snapshot,
    calendars: snapshot?.calendars ?? [],
    icalErrors: snapshot?.icalErrors ?? [],
    events: filteredEvents,
    authorization: snapshot?.authorization ?? null,
    macosAvailable: snapshot?.macosAvailable ?? false,
    macosAuthorization: snapshot?.macosAuthorization ?? null,
    platform: snapshot?.platform ?? "darwin",
    isLoading: query.isLoading,
    isFetching: query.isFetching || refreshMutation.isPending,
    error: query.error ? String(query.error) : (snapshot?.error ?? null),
    refresh: () => refreshMutation.mutate(),
    requestAccess: () => requestAccessMutation.mutate(),
    isRequestingAccess: requestAccessMutation.isPending,
    openPrivacySettings: () => openPrivacyMutation.mutate(),
    openAppleCalendar: () => openAppMutation.mutate(),
    ...computed,
  };
}
