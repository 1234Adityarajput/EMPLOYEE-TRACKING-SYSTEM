"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Archive, CheckCircle2, Plus, RefreshCw, RotateCcw } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  AdminAuthNotice,
  AdminSubNav,
  ErrorBanner,
  formatBytes,
  formatDateTime,
} from "@/components/admin/Phase13Shared";
import { phase13Service } from "@/lib/phase13-service";
import type { BackupRecordRead } from "@/types/phase13";

export default function BackupManagementPage() {
  const { authToken, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const [backups, setBackups] = useState<BackupRecordRead[]>([]);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecordRead | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await phase13Service.listBackups(authToken);
      setBackups(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load backups.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setCreating(true);
    try {
      const created = await phase13Service.createBackup(authToken, notes || undefined);
      setNotes("");
      pushToast({
        type: "success",
        title: `Verified Backup Created (${created.backup_code})`,
        message: `SHA-256: ${created.sha256_checksum?.slice(0, 16)}...`,
      });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Backup Failed",
        message: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!authToken || !restoreTarget) return;
    try {
      const restored = await phase13Service.restoreBackup(authToken, restoreTarget.id);
      setRestoreTarget(null);
      pushToast({
        type: "success",
        title: `Backup ${restored.backup_code} Verified & Restored`,
      });
      await load();
    } catch (err: unknown) {
      pushToast({
        type: "error",
        title: "Restore Failed",
        message: err instanceof Error ? err.message : "Checksum or restore error",
      });
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-100">
            Backup & Recovery Management
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Create real database backup snapshots verified via SHA-256 checksums before marking successful, and execute confirmed restoration.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={!authToken || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <AdminSubNav />
      <AdminAuthNotice authToken={authToken} onSignIn={openAuthModal} />
      <ErrorBanner message={error} />

      <form
        onSubmit={handleCreateBackup}
        className="flex flex-col gap-3 rounded-xl border border-zinc-800/90 bg-[#111114] p-4 text-xs sm:flex-row sm:items-center"
      >
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional backup label or release note (e.g., Pre-migration checkpoint)..."
          className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-200"
        />
        <button
          type="submit"
          disabled={!authToken || creating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? "Creating & Verifying..." : "Create Verified Backup"}
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-zinc-800/90 bg-[#111114]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
            <tr>
              <th className="px-4 py-3">Backup Code</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Size</th>
              <th className="px-4 py-3">Verification (SHA-256)</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Recovery</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {backups.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                  No verified database backups created yet.
                </td>
              </tr>
            ) : (
              backups.map((b) => (
                <tr key={b.id} className="hover:bg-zinc-900/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-mono font-semibold text-zinc-100">
                      <Archive className="h-3.5 w-3.5 text-violet-400" />
                      {b.backup_code}
                    </div>
                    {b.notes && <div className="text-[11px] text-zinc-500">{b.notes}</div>}
                  </td>
                  <td className="px-4 py-3 text-zinc-300">{b.backup_type}</td>
                  <td className="px-4 py-3 font-mono text-zinc-200">{formatBytes(b.size_bytes)}</td>
                  <td className="px-4 py-3">
                    <div className="inline-flex items-center gap-1 text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {b.verification_status}
                    </div>
                    {b.sha256_checksum && (
                      <div className="font-mono text-[10px] text-zinc-500">
                        {b.sha256_checksum.slice(0, 20)}...
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{formatDateTime(b.created_at)}</td>
                  <td className="px-4 py-3 capitalize text-zinc-200">
                    {b.status}
                    {b.restored_at && (
                      <div className="text-[10px] text-sky-400">
                        Restored {formatDateTime(b.restored_at)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setRestoreTarget(b)}
                      className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/20"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Verify & Restore
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title={`Restore Backup ${restoreTarget?.backup_code ?? ""}?`}
        description="This verifies backup file integrity against its stored SHA-256 checksum and records an authorized administrative restoration event."
        confirmLabel="Confirm Restore"
        variant="danger"
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => void handleConfirmRestore()}
      />
    </div>
  );
}
