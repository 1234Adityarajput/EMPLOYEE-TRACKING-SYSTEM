"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, RefreshCw, Save } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { OrganizationSettingRead } from "@/types/phase13";

const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function OrganizationSettingsPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [form, setForm] = useState<OrganizationSettingRead | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.getOrganizationSettings(authToken);
      setForm(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load organization settings.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !form) return;
    setSaving(true);
    try {
      const updated = await phase13Service.updateOrganizationSettings(authToken, {
        organization_name: form.organization_name,
        company_logo_url: form.company_logo_url,
        official_email: form.official_email,
        contact_number: form.contact_number,
        address: form.address,
        website: form.website,
        timezone: form.timezone,
        date_format: form.date_format,
        time_format: form.time_format,
        week_start_day: form.week_start_day,
        default_working_days_json: form.default_working_days_json,
        default_daily_hours: form.default_daily_hours,
        default_shift_name: form.default_shift_name,
        default_break_minutes: form.default_break_minutes,
        default_idle_threshold_seconds: form.default_idle_threshold_seconds,
        require_device_approval: form.require_device_approval,
        password_min_length: form.password_min_length,
        password_require_special: form.password_require_special,
        max_failed_login_attempts: form.max_failed_login_attempts,
        lockout_duration_minutes: form.lockout_duration_minutes,
        session_expiration_minutes: form.session_expiration_minutes,
        allow_optional_2fa: form.allow_optional_2fa,
      });
      setForm(updated);
      pushToast({ type: "success", title: "Organization Settings Saved" });
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Save Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (day: string) => {
    if (!form) return;
    const exists = form.default_working_days_json.includes(day);
    const next = exists
      ? form.default_working_days_json.filter((d) => d !== day)
      : [...form.default_working_days_json, day];
    setForm({ ...form, default_working_days_json: next });
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Organization Settings
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Company identity, default work schedule, regional formatting, device approval requirement, and security thresholds persisted in PostgreSQL.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={!authToken || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Reload
        </button>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      {form && (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Company Profile */}
          <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5">
            <div className="mb-4 flex items-center justify-between border-b border-[#E9DED2] pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#B88B72]" />
                <h2 className="text-sm font-semibold text-[#352C28]">Company Profile</h2>
              </div>
              <span className="text-[11px] text-[#352C28]0">
                Updated: {formatDateTime(form.updated_at)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
              <div>
                <label className="mb-1 block text-[#776B63]">Organization Name</label>
                <input
                  required
                  value={form.organization_name}
                  onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Official Email</label>
                <input
                  type="email"
                  value={form.official_email ?? ""}
                  onChange={(e) => setForm({ ...form, official_email: e.target.value })}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Contact Number</label>
                <input
                  value={form.contact_number ?? ""}
                  onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Website</label>
                <input
                  value={form.website ?? ""}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-[#776B63]">Headquarters / Address</label>
                <input
                  value={form.address ?? ""}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
            </div>
          </div>

          {/* Regional & Working Configuration */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs">
              <h2 className="mb-4 border-b border-[#E9DED2] pb-2 text-sm font-semibold text-[#352C28]">
                Regional Configuration
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[#776B63]">Default Time Zone</label>
                  <input
                    value={form.timezone}
                    onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                    className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#776B63]">Week Start Day</label>
                  <select
                    value={form.week_start_day}
                    onChange={(e) => setForm({ ...form, week_start_day: e.target.value })}
                    className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="Monday">Monday</option>
                    <option value="Sunday">Sunday</option>
                    <option value="Saturday">Saturday</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#776B63]">Date Format</label>
                  <select
                    value={form.date_format}
                    onChange={(e) => setForm({ ...form, date_format: e.target.value })}
                    className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[#776B63]">Time Format</label>
                  <select
                    value={form.time_format}
                    onChange={(e) => setForm({ ...form, time_format: e.target.value })}
                    className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  >
                    <option value="24h">24-hour</option>
                    <option value="12h">12-hour (AM/PM)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs">
              <h2 className="mb-4 border-b border-[#E9DED2] pb-2 text-sm font-semibold text-[#352C28]">
                Working Schedule Defaults
              </h2>
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-[#776B63]">Default Working Days</label>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEK_DAYS.map((d) => {
                      const active = form.default_working_days_json.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDay(d)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                            active
                              ? "border-[#D5B9A9] bg-[#C99591]/18 text-[#493A34]"
                              : "border-[#E9DED2] bg-white text-[#352C28]0"
                          }`}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[#776B63]">Daily Hours</label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      max={24}
                      value={form.default_daily_hours}
                      onChange={(e) =>
                        setForm({ ...form, default_daily_hours: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[#776B63]">Default Break (min)</label>
                    <input
                      type="number"
                      min={0}
                      max={240}
                      value={form.default_break_minutes}
                      onChange={(e) =>
                        setForm({ ...form, default_break_minutes: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[#776B63]">Default Shift</label>
                    <input
                      value={form.default_shift_name}
                      onChange={(e) => setForm({ ...form, default_shift_name: e.target.value })}
                      className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[#776B63]">Idle Threshold (sec)</label>
                    <input
                      type="number"
                      min={60}
                      max={3600}
                      value={form.default_idle_threshold_seconds}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          default_idle_threshold_seconds: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Enterprise Security & Device Approval Rules */}
          <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs">
            <h2 className="mb-4 border-b border-[#E9DED2] pb-2 text-sm font-semibold text-[#352C28]">
              Device Approval & Authentication Lockout Rules
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[#776B63]">Min Password Length</label>
                <input
                  type="number"
                  min={6}
                  max={64}
                  value={form.password_min_length}
                  onChange={(e) =>
                    setForm({ ...form, password_min_length: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Max Failed Login Attempts</label>
                <input
                  type="number"
                  min={3}
                  max={20}
                  value={form.max_failed_login_attempts}
                  onChange={(e) =>
                    setForm({ ...form, max_failed_login_attempts: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Lockout Duration (min)</label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={form.lockout_duration_minutes}
                  onChange={(e) =>
                    setForm({ ...form, lockout_duration_minutes: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Session Expiration (min)</label>
                <input
                  type="number"
                  min={5}
                  max={10080}
                  value={form.session_expiration_minutes}
                  onChange={(e) =>
                    setForm({ ...form, session_expiration_minutes: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-[#352C28]">
                <input
                  type="checkbox"
                  checked={form.require_device_approval}
                  onChange={(e) =>
                    setForm({ ...form, require_device_approval: e.target.checked })
                  }
                />
                Require Admin Approval Before Issuing Windows Device Credentials
              </label>
              <label className="flex items-center gap-2 text-[#352C28]">
                <input
                  type="checkbox"
                  checked={form.password_require_special}
                  onChange={(e) =>
                    setForm({ ...form, password_require_special: e.target.checked })
                  }
                />
                Require Special Characters in Passwords
              </label>
              <label className="flex items-center gap-2 text-[#352C28]">
                <input
                  type="checkbox"
                  checked={form.allow_optional_2fa}
                  onChange={(e) =>
                    setForm({ ...form, allow_optional_2fa: e.target.checked })
                  }
                />
                Allow Optional Two-Factor Authentication
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#C99591] px-5 py-2 text-xs font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save Organization Settings"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
