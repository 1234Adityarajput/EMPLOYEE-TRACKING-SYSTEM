"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Lock, Save } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { phase13Service } from "@/lib/phase13-service";

export default function SettingsPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [idleThresholdMin, setIdleThresholdMin] = useState(5);
  const [breakAllowanceMin, setBreakAllowanceMin] = useState(60);
  const [screenshotEnabled, setScreenshotEnabled] = useState(true);
  const [privateExclusions, setPrivateExclusions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!authToken) return;
    phase13Service
      .getMonitoringPolicies(authToken)
      .then((res) => {
        setIdleThresholdMin(Math.max(1, Math.round(res.active_version.idle_threshold_seconds / 60)));
        setBreakAllowanceMin(res.active_version.permitted_break_minutes);
        setScreenshotEnabled(res.active_version.screenshot_enabled);
        setPrivateExclusions(res.active_version.allow_private_session_exclusion);
      })
      .catch(() => undefined);
  }, [authToken]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) {
      openAuthModal();
      return;
    }
    setSaving(true);
    try {
      const updated = await phase13Service.publishMonitoringPolicy(authToken, {
        idle_threshold_seconds: idleThresholdMin * 60,
        permitted_break_minutes: breakAllowanceMin,
        screenshot_enabled: screenshotEnabled,
        allow_private_session_exclusion: privateExclusions,
        change_notes: "Updated via quick WFH Settings view",
      });
      setSavedAt(new Date().toLocaleTimeString());
      pushToast({
        type: "success",
        title: `Monitoring Policy v${updated.current_version} Published`,
      });
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Save Failed",
        message: err instanceof Error ? err.message : "Could not publish settings",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title="WFH Monitoring & Transparency Policy"
              subtitle="Applied directly to your organization's monitoring policies."
              action={<Badge variant="purple">Admin Policy</Badge>}
            />
            <form onSubmit={handleSave} className="space-y-5 p-5 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-medium text-[#352C28]">
                    Idle Threshold (minutes)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={idleThresholdMin}
                    onChange={(e) => setIdleThresholdMin(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-[#352C28]">
                    Daily Paid Break Allowance (minutes)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={breakAllowanceMin}
                    onChange={(e) => setBreakAllowanceMin(Number(e.target.value))}
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-[#E9DED2] pt-4">
                <div className="flex items-center justify-between rounded-md border border-[#54856D]/25 bg-[#54856D]/10 p-3">
                  <div>
                    <div className="flex items-center gap-1.5 font-medium text-[#365D49]">
                      <Lock className="h-3.5 w-3.5" />
                      Mandatory Visible Capture Notice (Locked)
                    </div>
                    <div className="text-[11px] text-[#3E6B55]/80">
                      Desktop tray indicator is always required; covert monitoring, keylogging, and webcam capture are permanently blocked.
                    </div>
                  </div>
                  <Badge variant="emerald">Enforced</Badge>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-md border border-[#E9DED2] bg-[#FAF7F2] p-3">
                  <div>
                    <div className="font-medium text-[#352C28]">Screenshot Capture Enabled</div>
                    <div className="text-[11px] text-[#776B63]">
                      Periodic authorized captures inside approved monitoring windows.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={screenshotEnabled}
                    onChange={(e) => setScreenshotEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#C99591]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-md border border-[#E9DED2] bg-[#FAF7F2] p-3">
                  <div>
                    <div className="font-medium text-[#352C28]">
                      Allow Private / Break Session Exclusions
                    </div>
                    <div className="text-[11px] text-[#776B63]">
                      Pause screenshot capture during declared breaks and private intervals.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={privateExclusions}
                    onChange={(e) => setPrivateExclusions(e.target.checked)}
                    className="h-4 w-4 accent-[#C99591]"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="text-[11px] text-[#352C28]0">
                  {savedAt ? (
                    <span className="inline-flex items-center gap-1 text-[#54856D]">
                      <Check className="h-3.5 w-3.5" />
                      Published at {savedAt}
                    </span>
                  ) : authToken ? (
                    "Connected to live policy store"
                  ) : (
                    "Sign in as admin to publish changes"
                  )}
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#B98283] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Publishing..." : "Publish Policy"}
                </button>
              </div>
            </form>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="System Administration Hub"
            subtitle="Direct links to full system administration controls."
          />
          <div className="space-y-2.5 p-5 text-xs">
            {[
              { href: "/admin/organization", label: "Organization Settings" },
              { href: "/admin/monitoring-policies", label: "Versioned Policy History" },
              { href: "/admin/devices", label: "Windows Devices & Credentials" },
              { href: "/admin/users", label: "User & Role Matrix" },
              { href: "/admin/audit-logs", label: "Append-Only Audit Logs" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between rounded-md border border-[#E9DED2] bg-[#FAF7F2] px-3 py-2.5 text-[#352C28] transition-colors hover:border-[#D5B9A9] hover:text-white"
              >
                <span>{item.label}</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#352C28]0" />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
