"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  Laptop,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldOff,
  XCircle,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type {
  AdminDeviceRead,
  DeviceRegistrationRequestRead,
  DeviceSecurityHistoryResponse,
} from "@/types/phase13";

const STATUS_BADGES: Record<string, string> = {
  active: "border-[#54856D]/30 bg-[#54856D]/10 text-[#3E6B55]",
  offline: "border-[#D5B9A9] bg-[#E6D8CA] text-[#352C28]",
  pending_approval: "border-[#C59653]/30 bg-[#C59653]/10 text-[#8C6429]",
  revoked: "border-[#BB6666]/30 bg-[#BB6666]/10 text-[#9E4949]",
  disabled: "border-orange-500/30 bg-[#B88B72]/10 text-[#8A614A]",
  rejected: "border-[#BB6666]/30 bg-[#BB6666]/10 text-[#9E4949]",
  update_required: "border-[#7189A8]/35 bg-[#7189A8]/12 text-[#4E698A]",
};

export default function AdminDevicesPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [devices, setDevices] = useState<AdminDeviceRead[]>([]);
  const [requests, setRequests] = useState<DeviceRegistrationRequestRead[]>([]);
  const [tab, setTab] = useState<"devices" | "requests">("devices");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [historyData, setHistoryData] = useState<DeviceSecurityHistoryResponse | null>(null);
  const [issuedTokenModal, setIssuedTokenModal] = useState<{
    deviceName: string;
    token: string;
  } | null>(null);

  const [showRegister, setShowRegister] = useState(false);
  const [regForm, setRegForm] = useState({
    device_name: "",
    device_identifier: "",
    os_name: "Windows 11 Pro",
    os_version: "23H2",
    agent_version: "1.0.0",
  });

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [devs, reqs] = await Promise.all([
        phase13Service.listDevices(authToken, {
          status: statusFilter || undefined,
          search: search || undefined,
        }),
        phase13Service.listDeviceRequests(authToken),
      ]);
      setDevices(devs);
      setRequests(reqs);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load devices.");
    } finally {
      setLoading(false);
    }
  }, [authToken, statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (
    deviceId: string,
    action: "approve" | "reject" | "disable" | "activate" | "revoke"
  ) => {
    if (!authToken) return;
    try {
      if (action === "approve") {
        const res = await phase13Service.approveDevice(
          authToken,
          deviceId,
          "Approved by administrator"
        );
        pushToast({ type: "success", title: "Device Approved", message: res.device.device_name });
        if (res.device_credential_token) {
          setIssuedTokenModal({
            deviceName: res.device.device_name,
            token: res.device_credential_token,
          });
        }
      } else if (action === "reject") {
        await phase13Service.rejectDevice(authToken, deviceId, "Rejected by administrator");
        pushToast({ type: "info", title: "Device Rejected" });
      } else if (action === "disable") {
        await phase13Service.disableDevice(authToken, deviceId, "Temporarily disabled");
        pushToast({ type: "info", title: "Device Disabled" });
      } else if (action === "activate") {
        await phase13Service.activateDevice(authToken, deviceId, "Re-enabled by admin");
        pushToast({ type: "success", title: "Device Activated" });
      } else {
        await phase13Service.revokeDevice(authToken, deviceId, "Credential revoked by admin");
        pushToast({ type: "success", title: "Device Access Revoked" });
      }
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Action Failed",
        message: err instanceof Error ? err.message : "Request failed",
      });
    }
  };

  const openHistory = async (deviceId: string) => {
    if (!authToken) return;
    try {
      const h = await phase13Service.getDeviceHistory(authToken, deviceId);
      setHistoryData(h);
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Failed to Load History",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    try {
      const res = await phase13Service.registerDevice(authToken, regForm);
      setShowRegister(false);
      setRegForm({
        device_name: "",
        device_identifier: "",
        os_name: "Windows 11 Pro",
        os_version: "23H2",
        agent_version: "1.0.0",
      });
      pushToast({
        type: "success",
        title: res.approval_required
          ? "Device Submitted (Pending Approval)"
          : "Device Registered & Credential Issued",
      });
      if (res.device_credential_token) {
        setIssuedTokenModal({
          deviceName: res.device.device_name,
          token: res.device_credential_token,
        });
      }
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Registration Rejected",
        message: err instanceof Error ? err.message : "Failed",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Device Management & Windows Registration
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Approve, disable, activate, or revoke Windows tracking endpoints and cryptographic device credentials.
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
            onClick={() => setShowRegister(true)}
            disabled={!authToken}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Register Windows Device
          </button>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="flex flex-col gap-3 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("devices")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "devices"
                ? "bg-[#C99591] text-white"
                : "bg-[#E8D9C7]/55 text-[#776B63] hover:text-[#352C28]"
            }`}
          >
            Registered Devices ({devices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "requests"
                ? "bg-[#C99591] text-white"
                : "bg-[#E8D9C7]/55 text-[#776B63] hover:text-[#352C28]"
            }`}
          >
            Registration Requests ({requests.length})
          </button>
        </div>

        {tab === "devices" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#352C28]0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search device or employee..."
                className="rounded-lg border border-[#E9DED2] bg-white py-1.5 pl-8 pr-3 text-xs text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="offline">Offline</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="disabled">Disabled</option>
              <option value="revoked">Revoked</option>
              <option value="update_required">Update Required</option>
            </select>
          </div>
        )}
      </div>

      {tab === "devices" ? (
        <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
              <tr>
                <th className="px-4 py-3 font-medium">Device</th>
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">OS / Agent</th>
                <th className="px-4 py-3 font-medium">Credential</th>
                <th className="px-4 py-3 font-medium">Last Sync</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#352C28]0">
                    No devices found matching filters.
                  </td>
                </tr>
              ) : (
                devices.map((d) => (
                  <tr key={d.id} className="hover:bg-[#E8D9C7]/45">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Laptop className="h-4 w-4 text-[#7189A8]" />
                        <div>
                          <div className="font-semibold text-[#352C28]">{d.device_name}</div>
                          <div className="font-mono text-[11px] text-[#352C28]0">
                            {d.device_identifier}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#352C28]">{d.employee_name}</div>
                      <div className="text-[11px] text-[#352C28]0">
                        {d.employee_code} · {d.department_name}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-[#352C28]">
                        {d.os_name} {d.os_version ?? ""}
                      </div>
                      <div className="font-mono text-[11px] text-[#352C28]0">
                        Agent v{d.agent_version}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      {d.has_active_credential ? (
                        <span className="inline-flex items-center gap-1 text-[#3E6B55]">
                          <KeyRound className="h-3 w-3" />
                          {d.credential_prefix}...
                        </span>
                      ) : (
                        <span className="text-[#352C28]0">None / Revoked</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#776B63]">
                      {formatDateTime(d.last_sync_at || d.last_active_at)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                          STATUS_BADGES[d.effective_status] ||
                          "border-[#D5B9A9] bg-[#E6D8CA] text-[#352C28]"
                        }`}
                      >
                        {d.effective_status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openHistory(d.id)}
                          title="Security & Sync History"
                          className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {d.approval_status === "pending_approval" && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleAction(d.id, "approve")}
                              title="Approve Device"
                              className="rounded border border-[#54856D]/30 bg-[#54856D]/10 p-1.5 text-[#3E6B55] hover:bg-[#54856D]/20"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAction(d.id, "reject")}
                              title="Reject Device"
                              className="rounded border border-[#BB6666]/30 bg-[#BB6666]/10 p-1.5 text-[#9E4949] hover:bg-[#BB6666]/20"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {d.approval_status === "active" && (
                          <button
                            type="button"
                            onClick={() => void handleAction(d.id, "disable")}
                            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 px-2 py-1 text-[11px] text-[#8C6429] hover:bg-[#E8D9C7]/75"
                          >
                            Disable
                          </button>
                        )}
                        {d.approval_status === "disabled" && (
                          <button
                            type="button"
                            onClick={() => void handleAction(d.id, "activate")}
                            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 px-2 py-1 text-[11px] text-[#3E6B55] hover:bg-[#E8D9C7]/75"
                          >
                            Activate
                          </button>
                        )}
                        {d.approval_status !== "revoked" && (
                          <button
                            type="button"
                            onClick={() => void handleAction(d.id, "revoke")}
                            title="Revoke Credential"
                            className="rounded border border-[#BB6666]/30 bg-[#BB6666]/10 px-2 py-1 text-[11px] text-[#9E4949] hover:bg-[#BB6666]/20"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
              <tr>
                <th className="px-4 py-3 font-medium">Requested At</th>
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Device</th>
                <th className="px-4 py-3 font-medium">OS / Version</th>
                <th className="px-4 py-3 font-medium">Duplicate Check</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#352C28]0">
                    No device registration requests logged.
                  </td>
                </tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.id} className="hover:bg-[#E8D9C7]/45">
                    <td className="px-4 py-3 text-[#776B63]">{formatDateTime(r.requested_at)}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#352C28]">{r.employee_name}</div>
                      <div className="text-[11px] text-[#352C28]0">{r.department_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#352C28]">{r.device_name}</div>
                      <div className="font-mono text-[11px] text-[#352C28]0">{r.device_identifier}</div>
                    </td>
                    <td className="px-4 py-3 text-[#352C28]">
                      {r.os_name} · v{r.agent_version}
                    </td>
                    <td className="px-4 py-3">
                      {r.is_duplicate_detected ? (
                        <span className="inline-flex items-center gap-1 text-[#8C6429]">
                          <ShieldAlert className="h-3.5 w-3.5" /> Duplicate Detected
                        </span>
                      ) : (
                        <span className="text-[#352C28]0">Unique</span>
                      )}
                    </td>
                    <td className="px-4 py-3 capitalize text-[#352C28]">{r.status}</td>
                    <td className="px-4 py-3 text-right">
                      {r.status === "pending" && r.employee_device_id ? (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleAction(r.employee_device_id!, "approve")}
                            className="rounded bg-[#54856D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#46705B]"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAction(r.employee_device_id!, "reject")}
                            className="rounded border border-[#BB6666]/35 bg-[#BB6666]/10 px-2.5 py-1 text-[11px] text-[#9E4949] hover:bg-[#BB6666]/20"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[#352C28]0">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* One-time Issued Credential Modal */}
      {issuedTokenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#54856D]/35 bg-[#FAF7F2] p-6">
            <h3 className="text-sm font-bold text-[#3E6B55]">
              Device Credential Issued ({issuedTokenModal.deviceName})
            </h3>
            <p className="mt-2 text-xs text-[#776B63]">
              Store this revocable credential securely in the Windows tracking agent. It is hashed with SHA-256 on the server and will not be displayed again.
            </p>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#E9DED2] bg-white p-3 font-mono text-xs text-[#352C28]">
              <span className="break-all">{issuedTokenModal.token}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(issuedTokenModal.token);
                  pushToast({ type: "success", title: "Credential Copied" });
                }}
                className="shrink-0 rounded border border-[#E9DED2] p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setIssuedTokenModal(null)}
                className="rounded-lg bg-[#C99591] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register Windows Device Modal */}
      {showRegister && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4">
          <form
            onSubmit={handleRegister}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-6"
          >
            <h3 className="text-sm font-bold text-[#352C28]">Register Windows Device</h3>
            <p className="text-xs text-[#776B63]">
              Initial scope supports Windows endpoints only. Non-Windows OS submissions are rejected server-side.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[#776B63]">Device Name</label>
                <input
                  required
                  value={regForm.device_name}
                  onChange={(e) => setRegForm({ ...regForm, device_name: e.target.value })}
                  placeholder="WIN11-CORP-042"
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Hardware / Machine Identifier</label>
                <input
                  required
                  value={regForm.device_identifier}
                  onChange={(e) => setRegForm({ ...regForm, device_identifier: e.target.value })}
                  placeholder="WIN-UUID-9942-A"
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[#776B63]">OS Name</label>
                  <input
                    required
                    value={regForm.os_name}
                    onChange={(e) => setRegForm({ ...regForm, os_name: e.target.value })}
                    className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#776B63]">Agent Version</label>
                  <input
                    required
                    value={regForm.agent_version}
                    onChange={(e) => setRegForm({ ...regForm, agent_version: e.target.value })}
                    className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRegister(false)}
                className="rounded-lg border border-[#E9DED2] px-3 py-1.5 text-xs text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#C99591] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#B98283]"
              >
                Submit Registration
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Device Security History Modal */}
      {historyData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-6">
            <div className="flex items-center justify-between border-b border-[#E9DED2] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#352C28]">
                  {historyData.device.device_name} — Security & Credential History
                </h3>
                <p className="text-xs text-[#776B63]">
                  {historyData.device.employee_name} ({historyData.device.employee_code}) ·{" "}
                  {historyData.device.os_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryData(null)}
                className="rounded-lg border border-[#E9DED2] px-2.5 py-1 text-xs text-[#352C28]"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-5 text-xs">
              <div>
                <h4 className="mb-2 font-semibold text-[#352C28]">Issued Credentials</h4>
                <div className="space-y-2">
                  {historyData.credentials.length === 0 ? (
                    <p className="text-[#352C28]0">No credentials issued.</p>
                  ) : (
                    historyData.credentials.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between rounded-lg border border-[#E9DED2] bg-white p-3"
                      >
                        <div>
                          <span className="font-mono text-[#352C28]">{c.token_prefix}...</span>
                          <div className="text-[11px] text-[#352C28]0">
                            Issued: {formatDateTime(c.issued_at)}
                          </div>
                        </div>
                        <span
                          className={
                            c.is_active
                              ? "text-[#3E6B55]"
                              : "inline-flex items-center gap-1 text-[#BB6666]"
                          }
                        >
                          {c.is_active ? "Active" : (
                            <>
                              <ShieldOff className="h-3 w-3" /> Revoked ({c.revoke_reason ?? "Admin"})
                            </>
                          )}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h4 className="mb-2 font-semibold text-[#352C28]">Recent Security Events</h4>
                <div className="space-y-1.5">
                  {historyData.security_events.length === 0 ? (
                    <p className="text-[#352C28]0">No security events recorded.</p>
                  ) : (
                    historyData.security_events.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-[#E9DED2] bg-white p-2.5"
                      >
                        <div className="flex justify-between">
                          <span className="font-medium text-[#352C28]">{ev.event_type}</span>
                          <span className="text-[#352C28]0">{formatDateTime(ev.occurred_at)}</span>
                        </div>
                        <p className="mt-1 text-[#776B63]">{ev.description}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
