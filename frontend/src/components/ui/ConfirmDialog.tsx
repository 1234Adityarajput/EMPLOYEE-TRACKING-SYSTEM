"use client";

import type { ReactNode } from "react";
import { AlertTriangle, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
  busy?: boolean;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  variant = "danger",
  busy = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const confirmClass =
    variant === "danger"
      ? "bg-[#BB6666] hover:bg-[#A65353] text-white"
      : variant === "warning"
        ? "bg-[#C59653] hover:bg-[#B08344] text-white"
        : "bg-[#C99591] hover:bg-[#B98283] text-white";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#493A34]/35 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-[16px] border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_48px_-12px_rgba(73,58,52,0.22)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E9DED2] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[#C59653]/35 bg-[#C59653]/12">
              <AlertTriangle className="h-4 w-4 text-[#C59653]" />
            </div>
            <h3 className="font-heading text-sm font-semibold text-[#352C28]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-[#776B63] transition-colors hover:bg-[#E8D9C7]/60 hover:text-[#352C28]"
            aria-label="Close confirmation dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 text-xs text-[#352C28]">
          <p className="leading-relaxed text-[#776B63]">{description}</p>
          {children}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#E9DED2] px-5 py-3.5 text-xs">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-[10px] border border-[#E9DED2] bg-[#E6D8CA]/65 px-3.5 py-1.5 font-medium text-[#493A34] transition-colors hover:bg-[#E8D9C7] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-[10px] px-3.5 py-1.5 font-semibold transition-colors disabled:opacity-50 ${confirmClass}`}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
