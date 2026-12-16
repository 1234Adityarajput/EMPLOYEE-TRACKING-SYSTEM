"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Save } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";

export default function SettingsPage() {
  const [idleThresholdMin, setIdleThresholdMin] = useState(10);
  const [breakAllowanceMin, setBreakAllowanceMin] = useState(30);
  const [visibleNoticeRequired, setVisibleNoticeRequired] = useState(true);
  const [privacyBlurSensitiveApps, setPrivacyBlurSensitiveApps] =
    useState(true);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedAt(new Date().toLocaleTimeString());
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title="WFH Monitoring & Transparency Policy"
              subtitle="Local session policy preview; persists to backend in Phase 3."
              action={<Badge variant="purple">Admin Policy</Badge>}
            />
            <form onSubmit={handleSave} className="space-y-5 p-5 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-medium text-zinc-300">
                    Idle Threshold (minutes)
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={60}
                    value={idleThresholdMin}
                    onChange={(e) =>
                      setIdleThresholdMin(Number(e.target.value))
                    }
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-zinc-300">
                    Daily Paid Break Allowance (minutes)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={120}
                    value={breakAllowanceMin}
                    onChange={(e) =>
                      setBreakAllowanceMin(Number(e.target.value))
                    }
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-zinc-800/80 pt-4">
                <label className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/70 p-3 cursor-pointer">
                  <div>
                    <div className="font-medium text-zinc-100">
                      Mandatory Visible Capture Notice
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Always show desktop tray indicator when monitoring is active.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={visibleNoticeRequired}
                    onChange={(e) =>
                      setVisibleNoticeRequired(e.target.checked)
                    }
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>

                <label className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/70 p-3 cursor-pointer">
                  <div>
                    <div className="font-medium text-zinc-100">
                      Automatic Privacy Blur for Sensitive Windows
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Blur banking, HR, and credential windows before upload.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={privacyBlurSensitiveApps}
                    onChange={(e) =>
                      setPrivacyBlurSensitiveApps(e.target.checked)
                    }
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 font-medium text-white hover:bg-violet-500"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Policy Settings</span>
                </button>
                {savedAt ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    <span>Saved in session ({savedAt})</span>
                  </span>
                ) : null}
              </div>
            </form>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Platform Foundation Tools"
            subtitle="Direct diagnostics for FastAPI, Postgres, and Desktop Agent."
          />
          <div className="space-y-2.5 p-5 text-xs">
            {[
              {
                href: "/connectivity",
                label: "API & Auth Diagnostics",
                desc: "Test /api/v1/health, JWT login, and RBAC guards.",
              },
              {
                href: "/agent",
                label: "Desktop Agent Bridge",
                desc: "Inspect PySide6 handshake and offline SQLite contract.",
              },
              {
                href: "/security",
                label: "Environment & Security",
                desc: "Verify Argon2id, CORS allowlist, and runtime mode.",
              },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/70 p-3 transition-colors hover:border-zinc-700 hover:bg-zinc-900"
              >
                <div>
                  <div className="font-medium text-zinc-100">{item.label}</div>
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    {item.desc}
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-zinc-400" />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
