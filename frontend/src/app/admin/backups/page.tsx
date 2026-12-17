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
          <h1 className="text-xl font-bold tracking-tight text-[#352C28]">
            Backup & Recovery Management
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Create real database backup snapshots verified via SHA-256 checksums before marking successful, and execute confirmed restoration.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={!authToken || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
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
        className="flex flex-col gap-3 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-4 text-xs sm:flex-row sm:items-center"
      >
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional backup label or release note (e.g., Pre-migration checkpoint)..."
          className="flex-1 rounded-lg border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28]"
        />
        <button
          type="submit"
          disabled={!authToken || creating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C99591] px-4 py-2 font-semibold text-white hover:bg-[#B98283] disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? "Creating & Verifying..." : "Create Verified Backup"}
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-[#E9DED2] bg-[#FAF7F2]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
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
          <tbody className="divide-y divide-[#E9DED2]">
            {backups.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-[#352C28]0">
                  No verified database backups created yet.
                </td>
              </tr>
            ) : (
              backups.map((b) => (
                <tr key={b.id} className="hover:bg-[#E8D9C7]/45">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-mono font-semibold text-[#352C28]">
                      <Archive className="h-3.5 w-3.5 text-[#B88B72]" />
                      {b.backup_code}
                    </div>
                    {b.notes && <div className="text-[11px] text-[#352C28]0">{b.notes}</div>}
                  </td>
                  <td className="px-4 py-3 text-[#352C28]">{b.backup_type}</td>
                  <td className="px-4 py-3 font-mono text-[#352C28]">{formatBytes(b.size_bytes)}</td>
                  <td className="px-4 py-3">
                    <div className="inline-flex items-center gap-1 text-[#3E6B55]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {b.verification_status}
                    </div>
                    {b.sha256_checksum && (
                      <div className="font-mono text-[10px] text-[#352C28]0">
                        {b.sha256_checksum.slice(0, 20)}...
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#776B63]">{formatDateTime(b.created_at)}</td>
                  <td className="px-4 py-3 capitalize text-[#352C28]">
                    {b.status}
                    {b.restored_at && (
                      <div className="text-[10px] text-[#7189A8]">
                        Restored {formatDateTime(b.restored_at)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setRestoreTarget(b)}
                      className="inline-flex items-center gap-1 rounded border border-[#C59653]/35 bg-[#C59653]/10 px-2.5 py-1 text-[11px] text-[#7A5722] hover:bg-[#C59653]/22"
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
