import {
  openExternalUrl,
  type PluginScreenProps,
  useTranslation,
} from "@getpaseo/plugin/client";
import { copyText, Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { CalendarEvent } from "../shared/calendar";
import { calendarMessages } from "./i18n";
import {
  addDays,
  formatCountdown,
  formatTimeRange,
  meetingLabel,
  openCalendarSettings,
  startOfDay,
  useCalendarData,
} from "./useCalendarData";

type RangeTab = "today" | "week" | "all";

function EventCard({
  event,
  nowMs,
  urgentMinutes,
  theme,
  compact,
  expanded,
  onToggle,
}: {
  event: CalendarEvent;
  nowMs: number;
  urgentMinutes: number;
  theme: PluginScreenProps["theme"];
  compact: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { locale, t } = useTranslation(calendarMessages);
  const toast = useToast();
  const startMs = new Date(event.startAt).getTime();
  const endMs = new Date(event.endAt).getTime();
  const isPast = !event.isAllDay && endMs <= nowMs;
  const countdown = !event.isAllDay && !isPast ? formatCountdown(startMs, endMs, nowMs, locale) : null;
  const isUrgent =
    countdown !== null && !countdown.isLive && countdown.minutesUntil <= urgentMinutes;

  const hasDetails = Boolean(
    event.notes || event.location || event.organizer || event.attendeeCount > 0 || event.url,
  );

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onToggle}
      style={{
        flexDirection: "row",
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: countdown?.isLive ? theme.colors.statusSuccess : theme.colors.border,
        overflow: "hidden",
        opacity: isPast ? 0.58 : 1,
      }}
    >
      <View style={{ width: 4, backgroundColor: event.calendarColor }} />
      <View style={{ flex: 1, padding: compact ? 10 : 12, gap: 6 }}>
        <View
          style={{
            flexDirection: compact ? "column" : "row",
            alignItems: compact ? "flex-start" : "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: 12,
                  fontWeight: "600",
                }}
              >
                {formatTimeRange(event, locale)}
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  borderRadius: 999,
                  backgroundColor: theme.colors.surface2,
                }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: event.calendarColor,
                  }}
                />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>
                  {event.calendarTitle}
                </Text>
              </View>
              {countdown && (countdown.isLive || countdown.minutesUntil <= 240) ? (
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: countdown.isLive
                      ? theme.colors.statusSuccess
                      : isUrgent
                        ? theme.colors.statusWarning
                        : theme.colors.surface2,
                  }}
                >
                  <Text
                    style={{
                      color:
                        countdown.isLive || isUrgent
                          ? theme.colors.accentForeground
                          : theme.colors.foregroundMuted,
                      fontSize: 10,
                      fontWeight: "700",
                    }}
                  >
                    {countdown.text}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text
              style={{
                color: theme.colors.foreground,
                fontSize: 14,
                fontWeight: "700",
              }}
            >
              {event.title}
            </Text>

            {event.location ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="MapPin" size={12} color={theme.colors.foregroundMuted} />
                <Text
                  numberOfLines={expanded ? undefined : 1}
                  style={{ color: theme.colors.foregroundMuted, fontSize: 12, flex: 1 }}
                >
                  {event.location}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {event.meetingUrl ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void openExternalUrl(event.meetingUrl!);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  backgroundColor: theme.colors.accent,
                }}
              >
                <Icon name="Video" size={13} color={theme.colors.accentForeground} />
                <Text
                  style={{
                    color: theme.colors.accentForeground,
                    fontSize: 12,
                    fontWeight: "700",
                  }}
                >
                  {t("joinProvider", { provider: meetingLabel(event.meetingUrl, locale) })}
                </Text>
              </Pressable>
            ) : null}

            {hasDetails ? (
              <Icon
                name={expanded ? "ChevronUp" : "ChevronDown"}
                size={15}
                color={theme.colors.foregroundMuted}
              />
            ) : null}
          </View>
        </View>

        {expanded && hasDetails ? (
          <View
            style={{
              marginTop: 4,
              paddingTop: 8,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              gap: 6,
            }}
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                {t("metaAccount", { source: event.calendarSource })}
              </Text>
              {event.organizer ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {t("metaOrganizer", { name: event.organizer })}
                </Text>
              ) : null}
              {event.attendeeCount > 0 ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Icon name="Users" size={11} color={theme.colors.foregroundMuted} />
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                    {t("metaAttendees", { count: event.attendeeCount })}
                  </Text>
                </View>
              ) : null}
            </View>

            {event.notes ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 18 }}>
                {event.notes}
              </Text>
            ) : null}

            {event.meetingUrl ? (
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  try {
                    await copyText(event.meetingUrl!);
                    toast.show(t("copiedLink"), { variant: "success" });
                  } catch {
                    toast.error(t("copyLinkFailed"));
                  }
                }}
                style={{ alignSelf: "flex-start", paddingVertical: 2 }}
              >
                <Text style={{ color: theme.colors.accent, fontSize: 11, fontWeight: "600" }}>
                  {t("copyMeetingLink")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function CalendarScreen({ theme, host, layout }: PluginScreenProps) {
  const { locale, t } = useTranslation(calendarMessages);
  const [rangeTab, setRangeTab] = useState<RangeTab>("week");
  const [selectedCalendarId, setSelectedCalendarId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const {
    prefs,
    now,
    nowMs,
    authorization,
    platform,
    calendars,
    icalErrors,
    events,
    todayEvents,
    remainingTodayCount,
    currentEvent,
    nextTimedToday,
    nextEventAnyDay,
    dayGroups,
    isLoading,
    isFetching,
    error,
    refresh,
    requestAccess,
    isRequestingAccess,
    openPrivacySettings,
    openAppleCalendar,
  } = useCalendarData(host.id, { daysBack: 1 });

  const visibleCalendars = useMemo(() => {
    const hidden = new Set(prefs.hiddenCalendarIds);
    return calendars.filter((c) => !hidden.has(c.id));
  }, [calendars, prefs.hiddenCalendarIds]);

  const weekCount = useMemo(() => {
    const today = startOfDay(now);
    const weekEnd = addDays(today, 7).getTime();
    return events.filter((ev) => {
      const s = new Date(ev.startAt).getTime();
      return s >= today.getTime() && s < weekEnd;
    }).length;
  }, [events, now]);

  const filteredGroups = useMemo(() => {
    const maxOffset = rangeTab === "today" ? 1 : rangeTab === "week" ? 7 : dayGroups.length;
    const today = startOfDay(now);
    return dayGroups
      .filter((group) => {
        const diffDays = Math.round((group.date.getTime() - today.getTime()) / 86_400_000);
        return diffDays >= 0 && diffDays < maxOffset;
      })
      .map((group) => ({
        ...group,
        events: selectedCalendarId
          ? group.events.filter((ev) => ev.calendarId === selectedCalendarId)
          : group.events,
      }))
      .filter((group) => group.events.length > 0 || group.isToday);
  }, [dayGroups, rangeTab, selectedCalendarId, now]);

  const nextHighlight = currentEvent ?? nextTimedToday ?? nextEventAnyDay;
  const needsPermission =
    authorization === "not_determined" ||
    authorization === "denied" ||
    authorization === "restricted" ||
    authorization === "write_only";

  const pad = layout.compact ? 14 : 24;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: pad,
          gap: 16,
          maxWidth: 960,
          width: "100%",
          alignSelf: "center",
        }}
      >
        {/* Top bar */}
        <View
          style={{
            flexDirection: layout.compact ? "column" : "row",
            alignItems: layout.compact ? "stretch" : "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", gap: 6 }}>
            {(
              [
                { id: "today", label: t("rangeToday") },
                { id: "week", label: t("rangeWeek") },
                { id: "all", label: t("rangeAll", { days: prefs.daysAhead }) },
              ] as const
            ).map((tab) => {
              const active = rangeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="button"
                  onPress={() => setRangeTab(tab.id)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: active ? theme.colors.accent : theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.accent : theme.colors.border,
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.accentForeground : theme.colors.foreground,
                      fontSize: 12,
                      fontWeight: "600",
                    }}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => refresh()}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon
                name="RefreshCw"
                size={13}
                color={isFetching ? theme.colors.accent : theme.colors.foregroundMuted}
              />
              <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
                {isFetching ? t("syncing") : t("refresh")}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => openCalendarSettings()}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon name="SlidersHorizontal" size={13} color={theme.colors.foregroundMuted} />
              <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
                {t("settings")}
              </Text>
            </Pressable>

            {platform === "darwin" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => openAppleCalendar()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Icon name="ExternalLink" size={13} color={theme.colors.foregroundMuted} />
                <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
                  {t("openMacCalendar")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Setup / permission / error banner */}
        {authorization === "unconfigured" ? (
          <View
            style={{
              padding: 18,
              borderRadius: 12,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="Calendar" size={20} color={theme.colors.accent} />
              <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "700" }}>
                {t("setupTitle")}
              </Text>
            </View>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 20 }}>
              {t("setupBody")}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => openCalendarSettings()}
              style={{
                alignSelf: "flex-start",
                paddingVertical: 9,
                paddingHorizontal: 14,
                borderRadius: 8,
                backgroundColor: theme.colors.accent,
              }}
            >
              <Text
                style={{
                  color: theme.colors.accentForeground,
                  fontSize: 13,
                  fontWeight: "700",
                }}
              >
                {t("setupBtn")}
              </Text>
            </Pressable>
          </View>
        ) : needsPermission ? (
          <View
            style={{
              padding: 18,
              borderRadius: 12,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="ShieldAlert" size={20} color={theme.colors.statusWarning} />
              <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "700" }}>
                {t("permTitle")}
              </Text>
            </View>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 20 }}>
              {authorization === "not_determined" ? t("permBodyPrompt") : t("permBodyDenied")}
            </Text>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {authorization === "not_determined" ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={isRequestingAccess}
                  onPress={() => requestAccess()}
                  style={{
                    paddingVertical: 9,
                    paddingHorizontal: 14,
                    borderRadius: 8,
                    backgroundColor: theme.colors.accent,
                  }}
                >
                  <Text
                    style={{
                      color: theme.colors.accentForeground,
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                  >
                    {isRequestingAccess ? t("permWaitingBtn") : t("permGrantBtn")}
                  </Text>
                </Pressable>
              ) : (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openPrivacySettings()}
                    style={{
                      paddingVertical: 9,
                      paddingHorizontal: 14,
                      borderRadius: 8,
                      backgroundColor: theme.colors.accent,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.colors.accentForeground,
                        fontSize: 13,
                        fontWeight: "700",
                      }}
                    >
                      {t("permOpenSysBtn")}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => refresh()}
                    style={{
                      paddingVertical: 9,
                      paddingHorizontal: 14,
                      borderRadius: 8,
                      backgroundColor: theme.colors.surface2,
                    }}
                  >
                    <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
                      {t("permRetryBtn")}
                    </Text>
                  </Pressable>
                </>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() => openCalendarSettings()}
                style={{
                  paddingVertical: 9,
                  paddingHorizontal: 14,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface2,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
                  {t("setupBtn")}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : error && events.length === 0 ? (
          <View
            style={{
              padding: 14,
              borderRadius: 10,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.statusDanger,
              gap: 4,
            }}
          >
            <Text style={{ color: theme.colors.statusDanger, fontSize: 13, fontWeight: "700" }}>
              {t("loadErrorTitle")}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{error}</Text>
          </View>
        ) : isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: "center" }}>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
              {t("loadingMacEvents")}
            </Text>
          </View>
        ) : (
          <>
            {icalErrors.length > 0 ? (
              <View
                style={{
                  padding: 10,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.statusWarning,
                  gap: 2,
                }}
              >
                {icalErrors.map((fe) => (
                  <Text key={fe.feedId} style={{ color: theme.colors.statusWarning, fontSize: 12 }}>
                    {t("feedErrorPrefix")}: {fe.feedName} — {fe.message}
                  </Text>
                ))}
              </View>
            ) : null}

            {/* KPI Summary strip */}
            <View
              style={{
                flexDirection: layout.compact ? "column" : "row",
                gap: 10,
              }}
            >
              <View
                style={{
                  flex: 2,
                  padding: 14,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  gap: 6,
                }}
              >
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}
                >
                  {currentEvent ? t("kpiLive") : t("kpiNext")}
                </Text>
                {nextHighlight ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "700" }}
                      >
                        {nextHighlight.title}
                      </Text>
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                        {formatTimeRange(nextHighlight, locale)} ·{" "}
                        {
                          formatCountdown(
                            new Date(nextHighlight.startAt).getTime(),
                            new Date(nextHighlight.endAt).getTime(),
                            nowMs,
                            locale,
                          ).text
                        }
                      </Text>
                    </View>
                    {nextHighlight.meetingUrl ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          void openExternalUrl(nextHighlight.meetingUrl!);
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 10,
                          paddingVertical: 7,
                          borderRadius: 8,
                          backgroundColor: theme.colors.accent,
                        }}
                      >
                        <Icon name="Video" size={13} color={theme.colors.accentForeground} />
                        <Text
                          style={{
                            color: theme.colors.accentForeground,
                            fontSize: 12,
                            fontWeight: "700",
                          }}
                        >
                          {t("join")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
                    {t("kpiNone")}
                  </Text>
                )}
              </View>

              <View
                style={{
                  flex: 1,
                  padding: 14,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  gap: 4,
                }}
              >
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}
                >
                  {t("kpiToday")}
                </Text>
                <Text style={{ color: theme.colors.foreground, fontSize: 22, fontWeight: "700" }}>
                  {t("kpiCount", { count: todayEvents.length })}
                </Text>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {t("kpiRemaining", { count: remainingTodayCount })}
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  padding: 14,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  gap: 4,
                }}
              >
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}
                >
                  {t("kpiNext7")}
                </Text>
                <Text style={{ color: theme.colors.foreground, fontSize: 22, fontWeight: "700" }}>
                  {t("kpiCount", { count: weekCount })}
                </Text>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {t("kpiCalendars", { count: visibleCalendars.length })}
                </Text>
              </View>
            </View>

            {/* Calendar filter chips */}
            {visibleCalendars.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedCalendarId(null)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor:
                      selectedCalendarId === null ? theme.colors.accent : theme.colors.surface1,
                    borderWidth: 1,
                    borderColor:
                      selectedCalendarId === null ? theme.colors.accent : theme.colors.border,
                  }}
                >
                  <Text
                    style={{
                      color:
                        selectedCalendarId === null
                          ? theme.colors.accentForeground
                          : theme.colors.foreground,
                      fontSize: 11,
                      fontWeight: "600",
                    }}
                  >
                    {t("filterAll")}
                  </Text>
                </Pressable>
                {visibleCalendars.map((cal) => {
                  const active = selectedCalendarId === cal.id;
                  return (
                    <Pressable
                      key={cal.id}
                      accessibilityRole="button"
                      onPress={() => setSelectedCalendarId(active ? null : cal.id)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: active ? theme.colors.surface2 : theme.colors.surface1,
                        borderWidth: 1,
                        borderColor: active ? cal.color : theme.colors.border,
                      }}
                    >
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: cal.color,
                        }}
                      />
                      <Text
                        style={{
                          color: theme.colors.foreground,
                          fontSize: 11,
                          fontWeight: active ? "700" : "500",
                        }}
                      >
                        {cal.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {/* Day groups */}
            {filteredGroups.map((group) => (
              <View key={group.dateKey} style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text
                    style={{
                      color: group.isToday ? theme.colors.accent : theme.colors.foreground,
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                  >
                    {group.title}
                  </Text>
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                      borderRadius: 999,
                      backgroundColor: theme.colors.surface2,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.colors.foregroundMuted,
                        fontSize: 10,
                        fontWeight: "600",
                      }}
                    >
                      {group.events.length}
                    </Text>
                  </View>
                </View>

                {group.events.length === 0 ? (
                  <View
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      backgroundColor: theme.colors.surface1,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                    }}
                  >
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                      {t("noEventsDay")}
                    </Text>
                  </View>
                ) : (
                  <View style={{ gap: 8 }}>
                    {group.events.map((ev) => (
                      <EventCard
                        key={ev.id}
                        event={ev}
                        nowMs={nowMs}
                        urgentMinutes={prefs.urgentMinutes}
                        theme={theme}
                        compact={layout.compact}
                        expanded={expandedId === ev.id}
                        onToggle={() => setExpandedId((cur) => (cur === ev.id ? null : ev.id))}
                      />
                    ))}
                  </View>
                )}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}
