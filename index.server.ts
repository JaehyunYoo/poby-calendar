import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  bindCalendarSettings,
  getCalendarSnapshot,
  openAppleCalendarApp,
  openCalendarPrivacySettings,
  requestCalendarAccess,
} from "./server/calendar";
import { startReminderScheduler } from "./server/reminder";
import {
  calendarSettings,
  getCalendarSnapshotRpc,
  openAppleCalendarRpc,
  openCalendarPrivacyRpc,
  requestCalendarAccessRpc,
  sendTestNotificationRpc,
} from "./shared/calendar";

function isKoreanRuntime(): boolean {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith("ko");
  } catch {
    return false;
  }
}

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(calendarSettings);
  bindCalendarSettings(settings);

  server.handle(getCalendarSnapshotRpc, (input) => getCalendarSnapshot(input));
  server.handle(requestCalendarAccessRpc, requestCalendarAccess);
  server.handle(openCalendarPrivacyRpc, openCalendarPrivacySettings);
  server.handle(openAppleCalendarRpc, openAppleCalendarApp);
  server.handle(sendTestNotificationRpc, async () => {
    const ko = isKoreanRuntime();
    const result = await server.notifications.send({
      title: ko ? "10분 뒤 · Poby Calendar 테스트 알림" : "In 10m · Poby Calendar test reminder",
      body: ko
        ? "일정 시작 전 Paseo 알림이 정상적으로 동작합니다."
        : "Upcoming calendar reminders are working properly.",
      open: { type: "screen", screenId: "calendar" },
    });
    return { status: result.status };
  });

  const stopScheduler = startReminderScheduler({
    notifications: server.notifications,
    settings,
  });

  return () => {
    stopScheduler();
  };
}
