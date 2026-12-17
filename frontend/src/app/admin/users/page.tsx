"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, RefreshCw, Shield, UserCheck, UserX } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { AdminUserRead, RoleRead } from "@/types/phase13";

export default function AdminUsersPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [users, setUsers] = useState<AdminUserRead[]>([]);
  const [roles, setRoles] = useState<RoleRead[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    email: "",
    full_name: "",
    password: "",
    role: "employee" as "admin" | "manager" | "employee",
    role_id: "",
    department: "",
    is_super_admin: false,
  });

  const [resetTarget, setResetTarget] = useState<AdminUserRead | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [uList, rList] = await Promise.all([
        phase13Service.listAdminUsers(authToken),
        phase13Service.listRoles(authToken),
      ]);
      setUsers(uList);
      setRoles(rList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    try {
      await phase13Service.createAdminUser(authToken, {
        email: createForm.email,
        full_name: createForm.full_name,
        password: createForm.password,
        role: createForm.role,
        role_id: createForm.role_id || null,
        department: createForm.department || null,
        is_super_admin: createForm.is_super_admin,
      });
      setShowCreate(false);
      setCreateForm({
        email: "",
        full_name: "",
        password: "",
        role: "employee",
        role_id: "",
        department: "",
        is_super_admin: false,
      });
      pushToast({ type: "success", title: "User Account Created" });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Create Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  const toggleActive = async (u: AdminUserRead) => {
    if (!authToken) return;
    try {
      await phase13Service.updateAdminUser(authToken, u.id, { is_active: !u.is_active });
      pushToast({
        type: "success",
        title: u.is_active ? "User Deactivated" : "User Activated",
      });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Guardrail Blocked Action",
        message: err instanceof Error ? err.message : "Failed",
      });
    }
  };

  const changeUserRole = async (u: AdminUserRead, roleId: string) => {
    if (!authToken) return;
    const selected = roles.find((r) => r.id === roleId);
    try {
      await phase13Service.updateAdminUser(authToken, u.id, {
        role_id: roleId || null,
        role: (selected?.base_role as "admin" | "manager" | "employee") || u.role,
        is_super_admin: selected?.is_super_admin ?? false,
      });
      pushToast({ type: "success", title: "Role Assignment Updated" });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Role Update Failed",
        message: err instanceof Error ? err.message : "Failed",
      });
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !resetTarget) return;
    try {
      await phase13Service.resetUserPassword(authToken, resetTarget.id, newPassword);
      setResetTarget(null);
      setNewPassword("");
      pushToast({
        type: "success",
        title: "Credentials Reset & Active Sessions Revoked",
      });
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Password Reset Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            User & Identity Management
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Create accounts, assign RBAC roles and departments, reset credentials, and enforce last Super Admin safeguards.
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
            Create User
          </button>
        </div>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Role Assignment</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Last Login</th>
              <th className="px-4 py-3">Account Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9DED2]">
            {users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#352C28]0">
                  No users loaded.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-[#E8D9C7]/45">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#352C28]">{u.full_name}</span>
                      {u.is_super_admin && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#C99591]/18 px-1.5 py-0.5 text-[10px] font-semibold text-[#8A614A]">
                          <Shield className="h-2.5 w-2.5" /> SUPER ADMIN
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#352C28]0">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role_id ?? ""}
                      onChange={(e) => void changeUserRole(u, e.target.value)}
                      className="rounded border border-[#E9DED2] bg-white px-2 py-1 text-xs text-[#352C28]"
                    >
                      <option value="">Base: {u.role}</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-[#352C28]">{u.department ?? "—"}</td>
                  <td className="px-4 py-3 text-[#776B63]">{formatDateTime(u.last_login_at)}</td>
                  <td className="px-4 py-3">
                    {u.locked_until ? (
                      <span className="rounded-full border border-[#BB6666]/30 bg-[#BB6666]/10 px-2 py-0.5 text-[11px] text-[#9E4949]">
                        Locked
                      </span>
                    ) : u.is_active ? (
                      <span className="rounded-full border border-[#54856D]/30 bg-[#54856D]/10 px-2 py-0.5 text-[11px] text-[#3E6B55]">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full border border-[#D5B9A9] bg-[#E6D8CA] px-2 py-0.5 text-[11px] text-[#776B63]">
                        Inactive
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setResetTarget(u)}
                        title="Reset Password"
                        className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleActive(u)}
                        className="inline-flex items-center gap-1 rounded border border-[#E9DED2] bg-[#E8D9C7]/55 px-2 py-1 text-[11px] text-[#352C28] hover:bg-[#E8D9C7]/75"
                      >
                        {u.is_active ? (
                          <>
                            <UserX className="h-3 w-3 text-[#BB6666]" /> Deactivate
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3 w-3 text-[#54856D]" /> Activate
                          </>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md space-y-3 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-6 text-xs"
          >
            <h3 className="text-sm font-bold text-[#352C28]">Create User Account</h3>
            <div>
              <label className="mb-1 block text-[#776B63]">Full Name</label>
              <input
                required
                value={createForm.full_name}
                onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#776B63]">Email</label>
              <input
                required
                type="email"
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#776B63]">Initial Password</label>
              <input
                required
                type="password"
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[#776B63]">RBAC Role</label>
                <select
                  value={createForm.role_id}
                  onChange={(e) => {
                    const r = roles.find((x) => x.id === e.target.value);
                    setCreateForm({
                      ...createForm,
                      role_id: e.target.value,
                      role: (r?.base_role as "admin" | "manager" | "employee") || createForm.role,
                      is_super_admin: r?.is_super_admin ?? false,
                    });
                  }}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                >
                  <option value="">Default (Employee)</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#776B63]">Department</label>
                <input
                  value={createForm.department}
                  onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                  className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
                />
              </div>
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
                Create User
              </button>
            </div>
          </form>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/40 p-4">
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-sm space-y-3 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-6 text-xs"
          >
            <h3 className="text-sm font-bold text-[#352C28]">
              Reset Password — {resetTarget.full_name}
            </h3>
            <p className="text-[#776B63]">
              All active JWT sessions for {resetTarget.email} will be immediately invalidated.
            </p>
            <input
              required
              type="password"
              placeholder="New policy-compliant password..."
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg border border-[#E9DED2] px-3 py-1.5 text-[#352C28]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#C99591] px-4 py-1.5 font-semibold text-white"
              >
                Reset Credentials
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
