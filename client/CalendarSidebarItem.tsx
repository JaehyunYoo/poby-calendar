import { type PluginSidebarItemProps, useTranslation } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { CalendarPopover } from "./CalendarPopover";
import { calendarMessages } from "./i18n";
import { formatShortBadge, formatTime, useCalendarData } from "./useCalendarData";

export function CalendarSidebarItem({
  theme,
  host,
  currentScreen,
  openPopover,
}: PluginSidebarItemProps) {
  const { locale, t } = useTranslation(calendarMessages);
  const {
    prefs,
    nowMs,
    authorization,
    currentEvent,
    nextTimedToday,
    todayAllDay,
    remainingTodayCount,
  } = useCalendarData(host.id, { daysBack: 1, daysAhead: 14 });

  const needsPermission =
    authorization === "not_determined" ||
    authorization === "denied" ||
    authorization === "restricted" ||
    authorization === "write_only";

  let label = t("pluginTitle");
  let badgeText: string | null = null;
  let badgeBg: string = theme.colors.surface2;
  let badgeFg: string = theme.colors.foregroundMuted;

  if (authorization === "unconfigured") {
    label = t("pluginTitle");
    badgeText = t("sidebarSetup");
    badgeBg = theme.colors.surface2;
    badgeFg = theme.colors.foregroundMuted;
  } else if (needsPermission) {
    label = t("pluginTitle");
    badgeText = t("sidebarAccess");
    badgeBg = theme.colors.statusWarning;
    badgeFg = theme.colors.accentForeground;
  } else if (currentEvent) {
    label = `${formatTime(currentEvent.startAt)} ${currentEvent.title}`;
    badgeText = t("sidebarLive");
    badgeBg = theme.colors.statusSuccess;
    badgeFg = theme.colors.accentForeground;
  } else if (nextTimedToday) {
    const startMs = new Date(nextTimedToday.startAt).getTime();
    const endMs = new Date(nextTimedToday.endAt).getTime();
    const minutesUntil = Math.ceil((startMs - nowMs) / 60_000);

    label = `${formatTime(nextTimedToday.startAt)} ${nextTimedToday.title}`;
    badgeText = formatShortBadge(startMs, endMs, nowMs, locale);

    if (minutesUntil <= 5) {
      badgeBg = theme.colors.statusDanger;
      badgeFg = theme.colors.accentForeground;
    } else if (minutesUntil <= prefs.urgentMinutes) {
      badgeBg = theme.colors.statusWarning;
      badgeFg = theme.colors.accentForeground;
    } else {
      badgeBg = theme.colors.surface2;
      badgeFg = theme.colors.foregroundMuted;
    }
  } else if (prefs.showAllDayInSidebar && todayAllDay.length > 0) {
    label = todayAllDay[0].title;
    badgeText = t("sidebarAllDay");
    badgeBg = theme.colors.surface2;
    badgeFg = theme.colors.foregroundMuted;
  } else if (remainingTodayCount > 0) {
    label = t("pluginTitle");
    badgeText = `${remainingTodayCount}`;
    badgeBg = theme.colors.surface2;
    badgeFg = theme.colors.foregroundMuted;
  }

  const trailing = badgeText ? (
    <View
      style={{
        minWidth: 20,
        height: 18,
        paddingHorizontal: 6,
        borderRadius: 999,
        backgroundColor: badgeBg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        numberOfLines={1}
        style={{
          color: badgeFg,
          fontSize: 10,
          fontWeight: "700",
        }}
      >
        {badgeText}
      </Text>
    </View>
  ) : undefined;

  return (
    <SidebarRow
      icon="Calendar"
      label={label}
      active={currentScreen?.screenId === "calendar"}
      trailing={trailing}
      onPress={() => openPopover(CalendarPopover)}
    />
  );
}
