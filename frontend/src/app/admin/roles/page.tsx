"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, RefreshCw, Save, Shield } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import { AdminAuthNotice, AdminSubNav, ErrorBanner } from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { PermissionMatrixResponse, RoleRead } from "@/types/phase13";

export default function RolesAndPermissionsPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [matrix, setMatrix] = useState<PermissionMatrixResponse | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [draftCodes, setDraftCodes] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newRole, setNewRole] = useState({
    code: "",
    name: "",
    description: "",
    base_role: "manager",
  });

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.getPermissionMatrix(authToken);
      setMatrix(res);
      const firstRole = res.roles.find((r) => r.id === selectedRoleId) ?? res.roles[0];
      if (firstRole) {
        setSelectedRoleId(firstRole.id);
        setDraftCodes(new Set(firstRole.permission_codes));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load RBAC matrix.");
    } finally {
      setLoading(false);
    }
  }, [authToken, selectedRoleId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectRole = (r: RoleRead) => {
    setSelectedRoleId(r.id);
    setDraftCodes(new Set(r.permission_codes));
  };

  const selectedRole = matrix?.roles.find((r) => r.id === selectedRoleId) ?? null;

  const togglePermission = (code: string) => {
    if (selectedRole?.is_super_admin) return;
    setDraftCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const handleSave = async () => {
    if (!authToken || !selectedRole) return;
    setSaving(true);
    try {
      await phase13Service.updateRole(authToken, selectedRole.id, {
        permission_codes: Array.from(draftCodes),
      });
      pushToast({ type: "success", title: `Permissions Saved for ${selectedRole.name}` });
      await load();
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

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    try {
      const created = await phase13Service.createRole(authToken, {
        ...newRole,
        permission_codes: [],
      });
      setShowCreate(false);
      setNewRole({ code: "", name: "", description: "", base_role: "manager" });
      setSelectedRoleId(created.id);
      pushToast({ type: "success", title: `Role "${created.name}" Created` });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Create Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Role & Permission Matrix (RBAC)
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Configure granular 16-module × 7-action permissions enforced server-side on every backend API endpoint.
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
            onClick={() => setShowCreate(true)}
            disabled={!authToken}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            New Custom Role
          </button>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      {matrix && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          <div className="space-y-2 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#776B63]">
              Configured Roles
            </h2>
            {matrix.roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => selectRole(r)}
                className={`w-full rounded-lg border p-3 text-left text-xs transition ${
                  r.id === selectedRoleId
                    ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#352C28]"
                    : "border-[#E9DED2] bg-[#F5EFE6]/75 text-[#352C28] hover:bg-[#E8D9C7]/55"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{r.name}</span>
                  {r.is_super_admin && <Shield className="h-3.5 w-3.5 text-[#B88B72]" />}
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-[#352C28]0">
                  <span>{r.permission_codes.length} permissions</span>
                  <span>{r.user_count} user(s)</span>
                </div>
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-5 lg:col-span-3">
            <div className="mb-4 flex flex-col gap-3 border-b border-[#E9DED2] pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-[#352C28]">
                  <KeyRound className="h-4 w-4 text-[#B88B72]" />
                  {selectedRole?.name ?? "Select a role"} Permission Matrix
                </h2>
                <p className="text-xs text-[#776B63]">
                  {selectedRole?.is_super_admin
                    ? "Super Admin retains full immutable access across all system modules."
                    : "Toggle individual capability cells and save to enforce on backend routes."}
                </p>
              </div>
              {selectedRole && !selectedRole.is_super_admin && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C99591] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : "Save Matrix"}
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E9DED2] text-[#776B63]">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Module</th>
                    {matrix.actions.map((act) => (
                      <th key={act} className="px-2 py-2 text-center font-medium capitalize">
                        {act}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {matrix.modules.map((mod) => (
                    <tr key={mod} className="hover:bg-[#E8D9C7]/45">
                      <td className="py-2.5 pr-4 font-medium capitalize text-[#352C28]">
                        {mod.replace(/_/g, " ")}
                      </td>
                      {matrix.actions.map((act) => {
                        const code = `${mod}:${act}`;
                        const checked = draftCodes.has(code);
                        return (
                          <td key={code} className="px-2 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={selectedRole?.is_super_admin}
                              onChange={() => togglePermission(code)}
                              className="h-4 w-4 accent-[#C99591]"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4">
          <form
            onSubmit={handleCreateRole}
            className="w-full max-w-sm space-y-3 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-6 text-xs"
          >
            <h3 className="text-sm font-bold text-[#352C28]">Create Custom RBAC Role</h3>
            <div>
              <label className="mb-1 block text-[#776B63]">Role Code</label>
              <input
                required
                placeholder="compliance_auditor"
                value={newRole.code}
                onChange={(e) => setNewRole({ ...newRole, code: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#776B63]">Role Display Name</label>
              <input
                required
                placeholder="Compliance Auditor"
                value={newRole.name}
                onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#776B63]">Base Privilege Tier</label>
              <select
                value={newRole.base_role}
                onChange={(e) => setNewRole({ ...newRole, base_role: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              >
                <option value="manager">Manager</option>
                <option value="employee">Employee</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-[#E9DED2] px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#C99591] px-4 py-1.5 font-semibold text-white"
              >
                Create Role
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
