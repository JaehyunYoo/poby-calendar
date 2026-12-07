import {
  type PluginSurfaceProps,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  type SettingsInputHandle,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  type CalendarSettingsValues,
  type CalendarSourceMode,
  type IcalFeedConfig,
  sendTestNotificationRpc,
} from "../shared/calendar";
import { calendarMessages } from "./i18n";
import { useCalendarData, useCalendarPreferences } from "./useCalendarData";

const FEED_COLORS = ["#4285F4", "#0F9D58", "#DB4437", "#F4B400", "#8E24AA", "#00ACC1"] as const;

export function CalendarSettings({ theme, host }: PluginSurfaceProps) {
  const { t } = useTranslation(calendarMessages);
  const toast = useToast();
  const { settings, values } = useCalendarPreferences();
  const sendTestNotification = useRpc(sendTestNotificationRpc);

  const nameRef = useRef<SettingsInputHandle>(null);
  const urlRef = useRef<SettingsInputHandle>(null);
  const [feedNameDraft, setFeedNameDraft] = useState("");
  const [feedUrlDraft, setFeedUrlDraft] = useState("");
  const [feedColor, setFeedColor] = useState<string>(FEED_COLORS[0]);
  const [urlError, setUrlError] = useState<string | null>(null);

  const {
    macosAvailable,
    macosAuthorization,
    calendars,
    icalErrors,
    isFetching,
    refresh,
    requestAccess,
    isRequestingAccess,
    openPrivacySettings,
  } = useCalendarData(host.id, { daysBack: 1, daysAhead: 14 });

  const testNotifMutation = useMutation({
    mutationFn: () => sendTestNotification({}),
    onSuccess: (res) => {
      if (res.status === "sent") {
        toast.show(t("testSent"), { variant: "success" });
      } else if (res.status === "rate_limited") {
        toast.show(t("testRateLimited"), { variant: "warning" });
      } else {
        toast.show(t("testDeduped"), { variant: "info" });
      }
    },
    onError: () => {
      toast.error(t("testFailed"));
    },
  });

  const savePatch = async (patch: Partial<CalendarSettingsValues>): Promise<boolean> => {
    if (settings.status !== "ready") return false;
    return settings.save({ ...settings.values, ...patch }, settings.revision);
  };

  const toggleCalendar = (calendarId: string, visible: boolean) => {
    const nextHidden = new Set(values.hiddenCalendarIds);
    if (visible) {
      nextHidden.delete(calendarId);
    } else {
      nextHidden.add(calendarId);
    }
    void savePatch({ hiddenCalendarIds: Array.from(nextHidden) });
  };

  const handleAddFeed = async () => {
    const rawUrl = feedUrlDraft.trim();
    const lower = rawUrl.toLowerCase();
    if (
      !rawUrl ||
      !(lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("webcal://"))
    ) {
      setUrlError(t("icalInvalidUrl"));
      return;
    }
    setUrlError(null);

    const newFeed: IcalFeedConfig = {
      id: `feed-${Date.now()}`,
      name: feedNameDraft.trim() || `Calendar ${values.icalFeeds.length + 1}`,
      url: rawUrl,
      color: feedColor,
      enabled: true,
    };

    const ok = await savePatch({ icalFeeds: [...values.icalFeeds, newFeed] });
    if (ok) {
      setFeedNameDraft("");
      setFeedUrlDraft("");
      nameRef.current?.replaceText("");
      urlRef.current?.replaceText("");
      toast.show(t("icalAddedToast"), { variant: "success" });
      refresh();
    }
  };

  const toggleFeed = async (feedId: string, enabled: boolean) => {
    const next = values.icalFeeds.map((f) => (f.id === feedId ? { ...f, enabled } : f));
    const ok = await savePatch({ icalFeeds: next });
    if (ok) refresh();
  };

  const removeFeed = async (feedId: string) => {
    const next = values.icalFeeds.filter((f) => f.id !== feedId);
    const ok = await savePatch({ icalFeeds: next });
    if (ok) refresh();
  };

  const macAuthLabel = !macosAvailable
    ? t("statusUnavailable")
    : macosAuthorization === "authorized"
      ? t("statusConnected")
      : macosAuthorization === "not_determined"
        ? t("statusNeedsAuth")
        : macosAuthorization === "denied" || macosAuthorization === "restricted"
          ? t("statusDenied")
          : t("statusChecking");

  const disabled = settings.status !== "ready" || settings.saving;

  return (
    <View style={{ gap: 16 }}>
      <SettingsSection title={t("secSources")}>
        <SettingsCard>
          <SettingsSelect
            label={t("sourceModeLabel")}
            hint={t("sourceModeHint")}
            value={values.sourceMode}
            disabled={disabled}
            options={[
              { label: t("sourceAuto"), value: "auto" },
              { label: t("sourceMacos"), value: "macos" },
              { label: t("sourceIcal"), value: "ical" },
            ]}
            onValueChange={async (v) => {
              const ok = await savePatch({ sourceMode: v as CalendarSourceMode });
              if (ok) refresh();
            }}
          />

          <SettingsRow label={t("macStatusLabel")} hint={t("macStatusHint")}>
            <Text
              style={{
                color:
                  macosAvailable && macosAuthorization === "authorized"
                    ? theme.colors.statusSuccess
                    : macosAvailable
                      ? theme.colors.statusWarning
                      : theme.colors.foregroundMuted,
                fontSize: 13,
                fontWeight: "600",
              }}
            >
              {macAuthLabel}
            </Text>
          </SettingsRow>

          {macosAvailable && macosAuthorization === "not_determined" ? (
            <SettingsAction
              label={t("grantAccessLabel")}
              hint={t("grantAccessHint")}
              actionLabel={isRequestingAccess ? t("requestingAction") : t("grantAccessAction")}
              disabled={isRequestingAccess}
              onPress={() => requestAccess()}
            />
          ) : macosAvailable &&
            (macosAuthorization === "denied" || macosAuthorization === "restricted") ? (
            <SettingsAction
              label={t("sysSettingsLabel")}
              hint={t("sysSettingsHint")}
              actionLabel={t("sysSettingsAction")}
              onPress={() => openPrivacySettings()}
            />
          ) : null}

          <SettingsAction
            label={t("syncNowLabel")}
            hint={t("syncNowHint")}
            actionLabel={isFetching ? t("syncing") : t("syncNowAction")}
            disabled={isFetching}
            onPress={() => refresh()}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("secIcal")}>
        <SettingsCard>
          {values.icalFeeds.map((feed) => {
            const feedErr = icalErrors.find((e) => e.feedId === feed.id);
            return (
              <SettingsRow
                key={feed.id}
                label={feed.name}
                hint={feedErr ? `${t("feedErrorPrefix")}: ${feedErr.message}` : "iCal (.ics)"}
                error={feedErr ? feedErr.message : null}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: feed.color,
                    }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={disabled}
                    onPress={() => void toggleFeed(feed.id, !feed.enabled)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor: feed.enabled ? theme.colors.accent : theme.colors.surface2,
                    }}
                  >
                    <Text
                      style={{
                        color: feed.enabled
                          ? theme.colors.accentForeground
                          : theme.colors.foregroundMuted,
                        fontSize: 11,
                        fontWeight: "600",
                      }}
                    >
                      {feed.enabled ? "ON" : "OFF"}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={disabled}
                    onPress={() => void removeFeed(feed.id)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor: theme.colors.surface2,
                    }}
                  >
                    <Text style={{ color: theme.colors.statusDanger, fontSize: 11, fontWeight: "600" }}>
                      {t("icalRemoveBtn")}
                    </Text>
                  </Pressable>
                </View>
              </SettingsRow>
            );
          })}

          <SettingsInput
            ref={nameRef}
            label={t("icalNameLabel")}
            placeholder={t("icalNamePlaceholder")}
            onChangeText={setFeedNameDraft}
            disabled={disabled}
          />
          <SettingsInput
            ref={urlRef}
            label={t("icalUrlLabel")}
            hint={t("icalHint")}
            placeholder={t("icalUrlPlaceholder")}
            error={urlError}
            onChangeText={(text) => {
              setFeedUrlDraft(text);
              if (urlError) setUrlError(null);
            }}
            disabled={disabled}
          />
          <SettingsRow label={t("icalColorLabel")}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {FEED_COLORS.map((hex) => {
                const selected = feedColor === hex;
                return (
                  <Pressable
                    key={hex}
                    accessibilityRole="button"
                    onPress={() => setFeedColor(hex)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: hex,
                      borderWidth: selected ? 2.5 : 0,
                      borderColor: theme.colors.foreground,
                    }}
                  />
                );
              })}
            </View>
          </SettingsRow>
          <SettingsAction
            label={t("icalAddBtn")}
            actionLabel={t("icalAddBtn")}
            disabled={disabled || feedUrlDraft.trim().length === 0}
            onPress={() => void handleAddFeed()}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("secReminders")}>
        <SettingsCard>
          <SettingsSwitch
            label={t("reminderEnabledLabel")}
            hint={t("reminderEnabledHint")}
            value={values.reminderEnabled}
            disabled={disabled}
            onValueChange={(reminderEnabled) => void savePatch({ reminderEnabled })}
          />
          <SettingsSelect
            label={t("reminderMinutesLabel")}
            hint={t("reminderMinutesHint")}
            value={String(values.reminderMinutes)}
            disabled={disabled || !values.reminderEnabled}
            options={[
              { label: t("minutesBefore", { count: 5 }), value: "5" },
              { label: t("minutesBefore", { count: 10 }), value: "10" },
              { label: t("minutesBefore", { count: 15 }), value: "15" },
              { label: t("minutesBefore", { count: 30 }), value: "30" },
            ]}
            onValueChange={(v) => void savePatch({ reminderMinutes: Number(v) })}
          />
          <SettingsSwitch
            label={t("notifyAtStartLabel")}
            hint={t("notifyAtStartHint")}
            value={values.notifyAtStart}
            disabled={disabled}
            onValueChange={(notifyAtStart) => void savePatch({ notifyAtStart })}
          />
          <SettingsAction
            label={t("testNotifLabel")}
            hint={t("testNotifHint")}
            actionLabel={testNotifMutation.isPending ? t("sendingAction") : t("testNotifAction")}
            disabled={testNotifMutation.isPending}
            onPress={() => testNotifMutation.mutate()}
          />
        </SettingsCard>
      </SettingsSection>

      {calendars.length > 0 ? (
        <SettingsSection title={t("secCalendars")}>
          <SettingsCard>
            {calendars.map((cal) => {
              const isVisible = !values.hiddenCalendarIds.includes(cal.id);
              return (
                <SettingsSwitch
                  key={cal.id}
                  label={cal.title}
                  hint={`${cal.source} · ${cal.type}`}
                  value={isVisible}
                  disabled={disabled}
                  onValueChange={(next) => toggleCalendar(cal.id, next)}
                />
              );
            })}
          </SettingsCard>
        </SettingsSection>
      ) : null}

      <SettingsSection title={t("secDisplay")}>
        <SettingsCard>
          <SettingsSwitch
            label={t("hideDeclinedLabel")}
            hint={t("hideDeclinedHint")}
            value={values.hideDeclined}
            disabled={disabled}
            onValueChange={(hideDeclined) => void savePatch({ hideDeclined })}
          />
          <SettingsSwitch
            label={t("showAllDayLabel")}
            hint={t("showAllDayHint")}
            value={values.showAllDayInSidebar}
            disabled={disabled}
            onValueChange={(showAllDayInSidebar) => void savePatch({ showAllDayInSidebar })}
          />
          <SettingsSelect
            label={t("urgentLabel")}
            hint={t("urgentHint")}
            value={String(values.urgentMinutes)}
            disabled={disabled}
            options={[
              { label: t("minutesBefore", { count: 10 }), value: "10" },
              { label: t("minutesBefore", { count: 15 }), value: "15" },
              { label: t("minutesBefore", { count: 30 }), value: "30" },
              { label: t("minutesBefore", { count: 60 }), value: "60" },
            ]}
            onValueChange={(v) => void savePatch({ urgentMinutes: Number(v) })}
          />
          <SettingsSelect
            label={t("refreshLabel")}
            value={String(values.refreshIntervalSec)}
            disabled={disabled}
            options={[
              { label: t("everyMinutes", { count: 1 }), value: "60" },
              { label: t("everyMinutes", { count: 2 }), value: "120" },
              { label: t("everyMinutes", { count: 5 }), value: "300" },
              { label: t("everyMinutes", { count: 10 }), value: "600" },
            ]}
            onValueChange={(v) => void savePatch({ refreshIntervalSec: Number(v) })}
          />
          <SettingsSelect
            label={t("daysAheadLabel")}
            value={String(values.daysAhead)}
            disabled={disabled}
            options={[
              { label: t("daysOption", { count: 7 }), value: "7" },
              { label: t("daysOption", { count: 14 }), value: "14" },
              { label: t("daysOption", { count: 30 }), value: "30" },
            ]}
            onValueChange={(v) => void savePatch({ daysAhead: Number(v) })}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
