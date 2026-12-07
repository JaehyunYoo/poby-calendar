import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const calendarAuthStatusSchema = z.enum([
  "authorized",
  "not_determined",
  "denied",
  "restricted",
  "write_only",
  "unconfigured",
  "unsupported",
]);

export type CalendarAuthStatus = z.infer<typeof calendarAuthStatusSchema>;

export const calendarSourceModeSchema = z.enum(["auto", "macos", "ical"]);
export type CalendarSourceMode = z.infer<typeof calendarSourceModeSchema>;

export const icalFeedConfigSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.string().min(1),
  color: z.string().default("#4285F4"),
  enabled: z.boolean().default(true),
});

export type IcalFeedConfig = z.infer<typeof icalFeedConfigSchema>;

export const calendarInfoSchema = z.object({
  id: z.string(),
  title: z.string(),
  source: z.string(),
  color: z.string(),
  type: z.string(),
});

export type CalendarInfo = z.infer<typeof calendarInfoSchema>;

export const calendarEventSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  calendarId: z.string(),
  calendarTitle: z.string(),
  calendarSource: z.string(),
  calendarColor: z.string(),
  title: z.string(),
  startAt: z.string(),
  endAt: z.string(),
  isAllDay: z.boolean(),
  location: z.string().nullable(),
  url: z.string().nullable(),
  meetingUrl: z.string().nullable(),
  notes: z.string().nullable(),
  status: z.string(),
  attendeeCount: z.number().int(),
  organizer: z.string().nullable(),
  selfDeclined: z.boolean(),
});

export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export const icalFeedErrorSchema = z.object({
  feedId: z.string(),
  feedName: z.string(),
  message: z.string(),
});

export type IcalFeedError = z.infer<typeof icalFeedErrorSchema>;

export const calendarSnapshotSchema = z.object({
  authorization: calendarAuthStatusSchema,
  macosAvailable: z.boolean(),
  macosAuthorization: calendarAuthStatusSchema,
  platform: z.string(),
  calendars: z.array(calendarInfoSchema),
  events: z.array(calendarEventSchema),
  icalErrors: z.array(icalFeedErrorSchema),
  fetchedAt: z.string(),
  error: z.string().nullable(),
});

export type CalendarSnapshot = z.infer<typeof calendarSnapshotSchema>;

export const calendarSettings = defineSettings({
  id: "calendar",
  scope: "host",
  version: 1,
  schema: z.object({
    sourceMode: calendarSourceModeSchema.default("auto"),
    icalFeeds: z.array(icalFeedConfigSchema).default([]),
    hiddenCalendarIds: z.array(z.string()).default([]),
    showAllDayInSidebar: z.boolean().default(false),
    hideDeclined: z.boolean().default(true),
    urgentMinutes: z.number().int().min(5).max(120).default(15),
    refreshIntervalSec: z.number().int().min(30).max(900).default(120),
    daysAhead: z.number().int().min(3).max(30).default(14),
    reminderEnabled: z.boolean().default(true),
    reminderMinutes: z.number().int().min(1).max(60).default(10),
    notifyAtStart: z.boolean().default(false),
  }),
});

export type CalendarSettingsValues = z.infer<typeof calendarSettings.schema>;

export const DEFAULT_CALENDAR_SETTINGS: CalendarSettingsValues = {
  sourceMode: "auto",
  icalFeeds: [],
  hiddenCalendarIds: [],
  showAllDayInSidebar: false,
  hideDeclined: true,
  urgentMinutes: 15,
  refreshIntervalSec: 120,
  daysAhead: 14,
  reminderEnabled: true,
  reminderMinutes: 10,
  notifyAtStart: false,
};

export const getCalendarSnapshotRpc = defineRpc({
  name: "calendar.snapshot",
  input: z.object({
    daysBack: z.number().int().min(0).max(30).optional(),
    daysAhead: z.number().int().min(1).max(60).optional(),
    force: z.boolean().optional(),
  }),
  output: calendarSnapshotSchema,
});

export const requestCalendarAccessRpc = defineRpc({
  name: "calendar.request-access",
  input: z.object({}),
  output: calendarSnapshotSchema,
});

export const openCalendarPrivacyRpc = defineRpc({
  name: "calendar.open-privacy-settings",
  input: z.object({}),
  output: z.object({ ok: z.boolean() }),
});

export const openAppleCalendarRpc = defineRpc({
  name: "calendar.open-app",
  input: z.object({}),
  output: z.object({ ok: z.boolean() }),
});

export const sendTestNotificationRpc = defineRpc({
  name: "calendar.test-notification",
  input: z.object({}),
  output: z.object({
    status: z.enum(["sent", "deduplicated", "rate_limited"]),
  }),
});
