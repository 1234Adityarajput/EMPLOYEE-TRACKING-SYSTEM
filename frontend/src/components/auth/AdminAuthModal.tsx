"use client";

import { useState } from "react";
import { KeyRound, ShieldCheck, X } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type { UserRead } from "@/types/api";

interface AdminAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserRead) => void;
}

export function AdminAuthModal({
  open,
  onClose,
  onAuthenticated,
}: AdminAuthModalProps) {
  const [mode, setMode] = useState<"login" | "bootstrap">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const res =
      mode === "login"
        ? await apiClient.login({ email, password })
        : await apiClient.bootstrapAdmin({
            email,
            full_name: fullName,
            password,
            department: "Administration",
          });

    setBusy(false);

    if (!res.ok || !res.data) {
      setError(res.errorMessage ?? "Authentication failed.");
      return;
    }

    onAuthenticated(res.data.access_token, res.data.user);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_24px_60px_-18px_rgba(73,58,52,0.28)]"
      >
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D5B9A9] bg-[#E8D9C7]/60">
              <ShieldCheck className="h-4 w-4 text-[#B88B72]" />
            </div>
            <h3 className="font-heading text-sm font-semibold text-[#352C28]">
              {mode === "login"
                ? "Sign In to FastAPI Backend"
                : "Initialize First Admin Account"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#776B63] transition-colors hover:bg-[#E8D9C7]/60 hover:text-[#352C28]"
            aria-label="Close sign-in modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5 text-xs">
          <div className="inline-flex w-full rounded-xl border border-[#E9DED2] bg-[#F5EFE6] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${
                mode === "login"
                  ? "bg-white text-[#352C28] shadow-xs"
                  : "text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("bootstrap");
                setError(null);
              }}
              className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${
                mode === "bootstrap"
                  ? "bg-[#C99591]/20 text-[#493A34]"
                  : "text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              First-Run Admin Setup
            </button>
          </div>

          {mode === "bootstrap" ? (
            <div>
              <label className="mb-1.5 block font-medium text-[#352C28]">
                Full Name <span className="text-[#BB6666]">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Workforce Admin"
                className="w-full rounded-[9px] border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
          ) : null}

          <div>
            <label className="mb-1.5 block font-medium text-[#352C28]">
              Email <span className="text-[#BB6666]">*</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@workforce360.com"
              className="w-full rounded-[9px] border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-medium text-[#352C28]">
              Password <span className="text-[#BB6666]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={mode === "bootstrap" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-[9px] border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          {error ? (
            <div className="rounded-lg border border-[#BB6666]/35 bg-[#BB6666]/10 px-3 py-2 text-[#8C3B3B]">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[9px] border border-[#E9DED2] bg-[#E6D8CA] px-3.5 py-2 font-medium text-[#352C28] transition-colors hover:bg-[#DECBB8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#C99591] px-4 py-2 font-semibold text-white transition-colors hover:bg-[#B98283] disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {busy
                  ? "Authenticating..."
                  : mode === "login"
                    ? "Sign In"
                    : "Create Admin"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
