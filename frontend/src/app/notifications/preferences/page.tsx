"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Lock, Save, WifiOff } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { phase12Service } from "@/lib/phase12-service";
import type { NotificationPreferenceRead } from "@/types/phase12";

const OPTIONAL_CATEGORIES = [
  ["task_assigned", "New Task Assigned"],
  ["task_comment", "Task Comments"],
  ["task_completed", "Task Completed"],
  ["deadline_upcoming", "Task Deadline Approaching"],
  ["leave_submitted", "Leave Application Submitted"],
  ["leave_approved", "Leave Application Approved"],
  ["correction_submitted", "Attendance Correction Requests"],
  ["shift_changed", "Shift Assignment Changed"],
  ["late_login_alert", "Late Login Alerts"],
] as const;

export default function NotificationPreferencesPage() {
  const { healthProbe, authToken, currentUser, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();

  const [pref, setPref] = useState<NotificationPreferenceRead | null>(null);
  const [inApp, setInApp] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [frequency, setFrequency] = useState<"instant" | "hourly_digest" | "daily_digest">(
    "instant"
  );
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState("22:00");
  const [quietEnd, setQuietEnd] = useState("07:00");
  const [critOverride, setCritOverride] = useState(true);
  const [muted, setMuted] = useState<string[]>([]);
  const [taskConfig, setTaskConfig] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const backendOnline = Boolean(healthProbe?.ok);
  const dbReady = healthProbe?.data?.database.status === "connected";
  const canUseLiveApi = Boolean(backendOnline && dbReady && authToken);
  const isPrivileged = currentUser?.role === "admin" || currentUser?.role === "manager";

  const fetchPref = useCallback(async () => {
    if (!authToken || !backendOnline || !dbReady) return;
    try {
      const p = await phase12Service.getPreferences(authToken);
      setPref(p);
      setInApp(p.in_app_enabled);
      setEmailEnabled(p.email_enabled);
      setFrequency(p.frequency);
      setQuietEnabled(p.quiet_hours_enabled);
      setQuietStart(p.quiet_hours_start || "22:00");
      setQuietEnd(p.quiet_hours_end || "07:00");
      setCritOverride(p.critical_alerts_override);
      setMuted(p.muted_categories);
      setTaskConfig(p.task_event_config);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load preferences",
        message: err instanceof Error ? err.message : undefined,
      });
    }
  }, [authToken, backendOnline, dbReady, pushToast]);

  useEffect(() => {
    if (canUseLiveApi) void fetchPref();
  }, [canUseLiveApi, fetchPref]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    setSaving(true);
    try {
      const updated = await phase12Service.updatePreferences(authToken, {
        in_app_enabled: inApp,
        email_enabled: emailEnabled,
        frequency,
        quiet_hours_enabled: quietEnabled,
        quiet_hours_start: quietStart,
        quiet_hours_end: quietEnd,
        critical_alerts_override: critOverride,
        muted_categories: muted,
        ...(isPrivileged ? { task_event_config: taskConfig } : {}),
      });
      setPref(updated);
      setMuted(updated.muted_categories);
      pushToast({ type: "success", title: "Notification preferences saved" });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to save preferences",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Notification Preferences
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Configure in-app and email delivery channels, digest cadence, quiet hours,
            and event subscriptions. Mandatory security & policy notices remain locked.
          </p>
        </div>
        <Link
          href="/notifications"
          className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          Back to Notifications
        </Link>
      </div>

      {!canUseLiveApi ? (
        <Card className="border-amber-500/30 bg-amber-500/5 p-5 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-zinc-200">
              <WifiOff className="h-4 w-4 text-amber-400" />
              <span>Sign in to manage your notification preferences.</span>
            </div>
            {backendOnline && dbReady ? (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-1.5 rounded bg-violet-600 px-3 py-1.5 font-medium text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            ) : null}
          </div>
        </Card>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
          <Card>
            <CardHeader
              title="Delivery Channels & Quiet Hours"
              subtitle="Control how and when optional notifications reach you."
            />
            <div className="grid gap-4 p-5 text-xs sm:grid-cols-2">
              <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950/60 p-3">
                <div>
                  <div className="font-medium text-zinc-100">In-App & WebSocket</div>
                  <div className="text-zinc-500">Bell notifications and real-time feed</div>
                </div>
                <input
                  type="checkbox"
                  checked={inApp}
                  onChange={(e) => setInApp(e.target.checked)}
                  className="h-4 w-4 accent-violet-500"
                />
              </label>

              <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950/60 p-3">
                <div>
                  <div className="font-medium text-zinc-100">Email Notifications</div>
                  <div className="text-zinc-500">Delivered via configured backend SMTP</div>
                </div>
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="h-4 w-4 accent-violet-500"
                />
              </label>

              <div>
                <label className="mb-1 block text-zinc-300">Notification Frequency</label>
                <select
                  value={frequency}
                  onChange={(e) =>
                    setFrequency(
                      e.target.value as "instant" | "hourly_digest" | "daily_digest"
                    )
                  }
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                >
                  <option value="instant">Instant Real-Time</option>
                  <option value="hourly_digest">Hourly Digest</option>
                  <option value="daily_digest">Daily Summary Digest</option>
                </select>
              </div>

              <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950/60 p-3">
                <div>
                  <div className="font-medium text-zinc-100">Critical Alert Override</div>
                  <div className="text-zinc-500">Deliver critical alerts even during quiet hours</div>
                </div>
                <input
                  type="checkbox"
                  checked={critOverride}
                  onChange={(e) => setCritOverride(e.target.checked)}
                  className="h-4 w-4 accent-rose-500"
                />
              </label>

              <div className="sm:col-span-2 rounded border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-100">Quiet Hours (UTC)</span>
                  <input
                    type="checkbox"
                    checked={quietEnabled}
                    onChange={(e) => setQuietEnabled(e.target.checked)}
                    className="h-4 w-4 accent-violet-500"
                  />
                </div>
                {quietEnabled ? (
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-zinc-400">Start (HH:MM)</label>
                      <input
                        type="time"
                        value={quietStart}
                        onChange={(e) => setQuietStart(e.target.value)}
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-zinc-400">End (HH:MM)</label>
                      <input
                        type="time"
                        value={quietEnd}
                        onChange={(e) => setQuietEnd(e.target.value)}
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Category Subscriptions"
              subtitle="Disable optional categories. Mandatory security & system policy notifications cannot be muted."
            />
            <div className="grid gap-3 p-5 text-xs sm:grid-cols-2">
              {(pref?.mandatory_categories ?? ["security_alert", "system_health"]).map(
                (mCat) => (
                  <div
                    key={mCat}
                    className="flex items-center justify-between rounded border border-violet-500/30 bg-violet-500/5 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <Lock className="h-3.5 w-3.5 text-violet-400" />
                      <span className="capitalize text-zinc-100">
                        {mCat.replace(/_/g, " ")}
                      </span>
                    </div>
                    <Badge variant="purple">Mandatory</Badge>
                  </div>
                )
              )}

              {OPTIONAL_CATEGORIES.map(([code, lbl]) => {
                const enabledCat = !muted.includes(code);
                return (
                  <label
                    key={code}
                    className="flex cursor-pointer items-center justify-between rounded border border-zinc-800 bg-zinc-950/60 p-3"
                  >
                    <span className="text-zinc-200">{lbl}</span>
                    <input
                      type="checkbox"
                      checked={enabledCat}
                      onChange={() =>
                        setMuted((prev) =>
                          enabledCat ? [...prev, code] : prev.filter((x) => x !== code)
                        )
                      }
                      className="h-4 w-4 accent-emerald-500"
                    />
                  </label>
                );
              })}
            </div>
          </Card>

          {isPrivileged ? (
            <Card>
              <CardHeader
                title="Organization Task & Project Notification Events"
                subtitle="Manager/Admin configuration controlling which task & project lifecycle events emit notifications."
              />
              <div className="grid gap-3 p-5 text-xs sm:grid-cols-3">
                {Object.entries(taskConfig).map(([k, val]) => (
                  <label
                    key={k}
                    className="flex cursor-pointer items-center justify-between rounded border border-zinc-800 bg-zinc-950/60 p-2.5"
                  >
                    <span className="capitalize text-zinc-200">
                      {k.replace(/_/g, " ")}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      onChange={() =>
                        setTaskConfig((prev) => ({ ...prev, [k]: !val }))
                      }
                      className="h-4 w-4 accent-violet-500"
                    />
                  </label>
                ))}
              </div>
            </Card>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? "Saving..." : "Save Preferences"}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
