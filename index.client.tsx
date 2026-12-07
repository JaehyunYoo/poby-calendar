import type { PluginClientContext } from "@getpaseo/plugin/client";
import { CalendarScreen } from "./client/CalendarScreen";
import { CalendarSettings } from "./client/CalendarSettings";
import { CalendarSidebarItem } from "./client/CalendarSidebarItem";
import { calendarMessages } from "./client/i18n";
import { setOpenSettingsHandler } from "./client/useCalendarData";

export default function contribute(client: PluginClientContext) {
  setOpenSettingsHandler(() => {
    client.openSettings("general");
  });

  const removeScreen = client.addScreen({
    id: "calendar",
    title: calendarMessages.message("pluginTitle"),
    Component: CalendarScreen,
  });

  const removeSidebarItem = client.addSidebarHeaderItem({
    id: "calendar",
    title: calendarMessages.message("pluginTitle"),
    Component: CalendarSidebarItem,
  });

  const removeSettings = client.addSettingsScreen({
    id: "general",
    title: calendarMessages.message("pluginTitle"),
    icon: "Calendar",
    Component: CalendarSettings,
  });

  const removeCommand = client.addCommandCenterItem({
    id: "open-calendar",
    title: calendarMessages.message("commandOpen"),
    icon: "Calendar",
    keywords: ["calendar", "schedule", "meeting", "google", "ical", "일정", "캘린더"],
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "calendar" });
    },
  });

  return () => {
    setOpenSettingsHandler(null);
    removeCommand();
    removeSettings();
    removeSidebarItem();
    removeScreen();
  };
}
