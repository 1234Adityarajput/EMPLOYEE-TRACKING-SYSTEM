"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Lock, LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { LoginHistoryRead, UserSessionRead } from "@/types/phase13";

export default function SecurityAndSessionsPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [sessions, setSessions] = useState<UserSessionRead[]>([]);
  const [logins, setLogins] = useState<LoginHistoryRead[]>([]);
  const [onlyFailures, setOnlyFailures] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pwdForm, setPwdForm] = useState({ current_password: "", new_password: "" });

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [sess, hist] = await Promise.all([
        phase13Service.listSessions(authToken, true),
        phase13Service.listLoginHistory(
          authToken,
          onlyFailures ? { success: false, limit: 100 } : { limit: 100 }
        ),
      ]);
      setSessions(sess);
      setLogins(hist);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load security telemetry.");
    } finally {
      setLoading(false);
    }
  }, [authToken, onlyFailures]);

  useEffect(() => {
    void load();
  }, [load]);

  const terminateSession = async (sessionId: string) => {
    if (!authToken) return;
    try {
      await phase13Service.revokeSession(authToken, sessionId);
      pushToast({ type: "success", title: "Session Terminated" });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Termination Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  const logoutAll = async () => {
    if (!authToken) return;
    try {
      const res = await phase13Service.logoutAllSessions(authToken);
      pushToast({ type: "success", title: res.message });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Action Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    try {
      const res = await phase13Service.changeOwnPassword(
        authToken,
        pwdForm.current_password,
        pwdForm.new_password
      );
      setPwdForm({ current_password: "", new_password: "" });
      pushToast({ type: "success", title: res.message });
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Password Policy Rejected Update",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Security Settings, Active Sessions & Login History
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Inspect active user sessions, revoke access immediately, review failed login & lockout events, and rotate credentials.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={!authToken || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void logoutAll()}
            disabled={!authToken}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#BB6666]/35 bg-[#BB6666]/14 px-3 py-1.5 text-xs font-semibold text-[#8C3B3B] hover:bg-[#A65353]/25 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout All My Sessions
          </button>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Active Sessions */}
        <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] lg:col-span-2">
          <div className="flex items-center justify-between border-b border-[#E9DED2] px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#352C28]">
              <Lock className="h-4 w-4 text-[#54856D]" />
              Active User Sessions ({sessions.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <tr>
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-4 py-2.5">IP / Agent</th>
                  <th className="px-4 py-2.5">Issued</th>
                  <th className="px-4 py-2.5">Expires</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {sessions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#352C28]0">
                      No active tracked sessions found.
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-[#352C28]">{s.user_name}</div>
                        <div className="text-[11px] text-[#352C28]0">{s.user_email}</div>
                      </td>
                      <td className="px-4 py-2.5 text-[#776B63]">
                        <div className="font-mono">{s.ip_address ?? "unknown"}</div>
                        <div className="max-w-[180px] truncate text-[10px] text-[#352C28]0">
                          {s.user_agent ?? "—"}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[#776B63]">{formatDateTime(s.issued_at)}</td>
                      <td className="px-4 py-2.5 text-[#776B63]">{formatDateTime(s.expires_at)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void terminateSession(s.id)}
                          className="rounded border border-[#BB6666]/35 bg-[#BB6666]/10 px-2.5 py-1 text-[11px] text-[#9E4949] hover:bg-[#BB6666]/20"
                        >
                          Terminate
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Change Own Password */}
        <form
          onSubmit={handleChangePassword}
          className="space-y-4 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5 text-xs"
        >
          <h2 className="flex items-center gap-2 border-b border-[#E9DED2] pb-2 text-sm font-semibold text-[#352C28]">
            <KeyRound className="h-4 w-4 text-[#B88B72]" />
            Change Own Password
          </h2>
          <div>
            <label className="mb-1 block text-[#776B63]">Current Password</label>
            <input
              required
              type="password"
              value={pwdForm.current_password}
              onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
              className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[#776B63]">New Password</label>
            <input
              required
              type="password"
              value={pwdForm.new_password}
              onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
              className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
          </div>
          <button
            type="submit"
            disabled={!authToken}
            className="w-full rounded-lg bg-[#C99591] py-2 font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
          >
            Update Password & Invalidate Old Tokens
          </button>
        </form>
      </div>

      {/* Login History */}
      <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#352C28]">
            <ShieldAlert className="h-4 w-4 text-[#A87A35]" />
            Authentication & Lockout History
          </h2>
          <label className="flex items-center gap-2 text-xs text-[#352C28]">
            <input
              type="checkbox"
              checked={onlyFailures}
              onChange={(e) => setOnlyFailures(e.target.checked)}
            />
            Failed Logins Only
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Result</th>
                <th className="px-4 py-2.5">Failure / Lockout Reason</th>
                <th className="px-4 py-2.5">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {logins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[#352C28]0">
                    No authentication events logged yet.
                  </td>
                </tr>
              ) : (
                logins.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-[#776B63]">{formatDateTime(l.occurred_at)}</td>
                    <td className="px-4 py-2.5 font-medium text-[#352C28]">{l.email}</td>
                    <td className="px-4 py-2.5">
                      {l.success ? (
                        <span className="text-[#3E6B55]">Success</span>
                      ) : (
                        <span className="text-[#BB6666]">Failed</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#776B63]">{l.failure_reason ?? "—"}</td>
                    <td className="px-4 py-2.5 font-mono text-[#776B63]">{l.ip_address ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
