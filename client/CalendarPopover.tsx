import {
  openExternalUrl,
  type PluginPopoverProps,
  useTranslation,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import type { CalendarEvent } from "../shared/calendar";
import { calendarMessages } from "./i18n";
import {
  formatCountdown,
  formatDayHeading,
  formatTimeRange,
  meetingLabel,
  openCalendarSettings,
  useCalendarData,
} from "./useCalendarData";

function PopoverEventRow({
  event,
  nowMs,
  urgentMinutes,
  theme,
  locale,
  liveLabel,
}: {
  event: CalendarEvent;
  nowMs: number;
  urgentMinutes: number;
  theme: PluginPopoverProps["theme"];
  locale: string;
  liveLabel: string;
}) {
  const startMs = new Date(event.startAt).getTime();
  const endMs = new Date(event.endAt).getTime();
  const isPast = !event.isAllDay && endMs <= nowMs;
  const countdown = !event.isAllDay && !isPast ? formatCountdown(startMs, endMs, nowMs, locale) : null;
  const isUrgent =
    countdown !== null && !countdown.isLive && countdown.minutesUntil <= urgentMinutes;

  return (
    <View
      style={{
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderRadius: 8,
        backgroundColor: countdown?.isLive ? theme.colors.surface2 : theme.colors.surface1,
        borderWidth: 1,
        borderColor: countdown?.isLive ? theme.colors.statusSuccess : theme.colors.border,
        opacity: isPast ? 0.55 : 1,
        gap: 4,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: event.calendarColor,
          }}
        />
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 11,
            fontWeight: "600",
          }}
        >
          {formatTimeRange(event, locale)}
        </Text>
        <View style={{ flex: 1 }} />
        {countdown && (countdown.isLive || countdown.minutesUntil <= 180) ? (
          <View
            style={{
              paddingHorizontal: 6,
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
              {countdown.isLive ? liveLabel : countdown.text}
            </Text>
          </View>
        ) : null}
      </View>

      <Text
        numberOfLines={2}
        style={{
          color: theme.colors.foreground,
          fontSize: 13,
          fontWeight: "600",
        }}
      >
        {event.title}
      </Text>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 11,
            flex: 1,
          }}
        >
          {event.calendarTitle}
          {event.location ? ` · ${event.location}` : ""}
        </Text>

        {event.meetingUrl ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={meetingLabel(event.meetingUrl, locale)}
            onPress={() => {
              void openExternalUrl(event.meetingUrl!);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: theme.colors.accent,
            }}
          >
            <Icon name="Video" size={11} color={theme.colors.accentForeground} />
            <Text
              style={{
                color: theme.colors.accentForeground,
                fontSize: 11,
                fontWeight: "600",
              }}
            >
              {meetingLabel(event.meetingUrl, locale)}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function CalendarPopover({ theme, host, layout, close, openScreen }: PluginPopoverProps) {
  const { locale, t } = useTranslation(calendarMessages);
  const {
    prefs,
    now,
    nowMs,
    authorization,
    platform,
    icalErrors,
    todayEvents,
    tomorrowEvents,
    isLoading,
    isFetching,
    error,
    refresh,
    requestAccess,
    isRequestingAccess,
    openPrivacySettings,
    openAppleCalendar,
  } = useCalendarData(host.id, { daysBack: 1, daysAhead: 14 });

  const todayHeading = formatDayHeading(now, now, locale);
  const tomorrowDate = new Date(now);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowHeading = formatDayHeading(tomorrowDate, now, locale);

  const needsPermission =
    authorization === "not_determined" ||
    authorization === "denied" ||
    authorization === "restricted" ||
    authorization === "write_only";

  return (
    <View
      style={{
        width: layout.compact ? undefined : 350,
        maxHeight: layout.compact ? 520 : 480,
        backgroundColor: theme.colors.surface0,
        padding: 12,
        gap: 10,
      }}
    >
      {/* Header */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
          <Icon name="Calendar" size={15} color={theme.colors.accent} />
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.foreground,
              fontSize: 13,
              fontWeight: "700",
            }}
          >
            {todayHeading.title}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("refresh")}
            onPress={() => refresh()}
            style={{
              padding: 5,
              borderRadius: 6,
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
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("viewAll")}
            onPress={() => openScreen({ screenId: "calendar" })}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 11, fontWeight: "600" }}>
              {t("viewAll")}
            </Text>
            <Icon name="ChevronRight" size={12} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
      </View>

      {/* Body */}
      {isLoading ? (
        <View style={{ paddingVertical: 24, alignItems: "center" }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
            {t("loadingEvents")}
          </Text>
        </View>
      ) : authorization === "unconfigured" ? (
        <View
          style={{
            padding: 14,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="Calendar" size={18} color={theme.colors.accent} />
            <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "700" }}>
              {t("setupTitle")}
            </Text>
          </View>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 18 }}>
            {t("setupBody")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              close();
              openCalendarSettings();
            }}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: 8,
              backgroundColor: theme.colors.accent,
              alignItems: "center",
            }}
          >
            <Text
              style={{
                color: theme.colors.accentForeground,
                fontSize: 12,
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
            padding: 14,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="ShieldAlert" size={18} color={theme.colors.statusWarning} />
            <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "700" }}>
              {t("permTitle")}
            </Text>
          </View>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 18 }}>
            {authorization === "not_determined" ? t("permBodyPrompt") : t("permBodyDenied")}
          </Text>

          {authorization === "not_determined" ? (
            <Pressable
              accessibilityRole="button"
              disabled={isRequestingAccess}
              onPress={() => requestAccess()}
              style={{
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderRadius: 8,
                backgroundColor: theme.colors.accent,
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: theme.colors.accentForeground,
                  fontSize: 12,
                  fontWeight: "700",
                }}
              >
                {isRequestingAccess ? t("permWaitingBtn") : t("permGrantBtn")}
              </Text>
            </Pressable>
          ) : (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => openPrivacySettings()}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  backgroundColor: theme.colors.accent,
                  alignItems: "center",
                }}
              >
                <Text
                  style={{
                    color: theme.colors.accentForeground,
                    fontSize: 12,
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
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface2,
                  alignItems: "center",
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>
                  {t("permRetryBtn")}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : authorization === "unsupported" || (error && todayEvents.length === 0 && tomorrowEvents.length === 0) ? (
        <View
          style={{
            padding: 12,
            borderRadius: 8,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.statusDanger,
            gap: 6,
          }}
        >
          <Text style={{ color: theme.colors.statusDanger, fontSize: 12, fontWeight: "700" }}>
            {t("loadErrorTitle")}
          </Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
            {error ?? t("loadErrorFallback")}
          </Text>
        </View>
      ) : (
        <ScrollView
          style={{ maxHeight: 360 }}
          contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
        >
          {icalErrors.length > 0 ? (
            <View
              style={{
                padding: 8,
                borderRadius: 8,
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: theme.colors.statusWarning,
              }}
            >
              <Text style={{ color: theme.colors.statusWarning, fontSize: 11, fontWeight: "600" }}>
                {t("feedErrorPrefix")}: {icalErrors[0].feedName} ({icalErrors[0].message})
              </Text>
            </View>
          ) : null}

          {todayEvents.length === 0 ? (
            <View
              style={{
                paddingVertical: 16,
                paddingHorizontal: 12,
                borderRadius: 8,
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: theme.colors.border,
                alignItems: "center",
              }}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                {t("noEventsToday")}
              </Text>
            </View>
          ) : (
            todayEvents.map((ev) => (
              <PopoverEventRow
                key={ev.id}
                event={ev}
                nowMs={nowMs}
                urgentMinutes={prefs.urgentMinutes}
                theme={theme}
                locale={locale}
                liveLabel={t("sidebarLive")}
              />
            ))
          )}

          {/* Tomorrow preview */}
          <View style={{ paddingTop: 6, gap: 6 }}>
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: 11,
                fontWeight: "700",
              }}
            >
              {tomorrowHeading.title}
            </Text>
            {tomorrowEvents.length === 0 ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, paddingLeft: 2 }}>
                {t("noEventsTomorrow")}
              </Text>
            ) : (
              <>
                {tomorrowEvents.slice(0, 4).map((ev) => (
                  <PopoverEventRow
                    key={ev.id}
                    event={ev}
                    nowMs={nowMs}
                    urgentMinutes={prefs.urgentMinutes}
                    theme={theme}
                    locale={locale}
                    liveLabel={t("sidebarLive")}
                  />
                ))}
                {tomorrowEvents.length > 4 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openScreen({ screenId: "calendar" })}
                    style={{ paddingVertical: 4, alignItems: "center" }}
                  >
                    <Text style={{ color: theme.colors.accent, fontSize: 11, fontWeight: "600" }}>
                      {t("moreEvents", { count: tomorrowEvents.length - 4 })}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        </ScrollView>
      )}

      {/* Footer */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              close();
              openCalendarSettings();
            }}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 2 }}
          >
            <Icon name="SlidersHorizontal" size={12} color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "500" }}>
              {t("settings")}
            </Text>
          </Pressable>

          {platform === "darwin" ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                openAppleCalendar();
                close();
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 2 }}
            >
              <Icon name="ExternalLink" size={12} color={theme.colors.foregroundMuted} />
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "500" }}>
                {t("openMacCalendar")}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => close()}
          style={{ paddingVertical: 2, paddingHorizontal: 6 }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "500" }}>
            {t("close")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
