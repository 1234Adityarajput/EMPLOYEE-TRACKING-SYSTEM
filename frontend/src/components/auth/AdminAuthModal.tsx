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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              {mode === "login"
                ? "Sign In to FastAPI Backend"
                : "Initialize First Admin Account"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            aria-label="Close sign-in modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5 text-xs">
          <div className="inline-flex w-full rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 rounded py-1.5 font-medium ${
                mode === "login"
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-400 hover:text-zinc-200"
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
              className={`flex-1 rounded py-1.5 font-medium ${
                mode === "bootstrap"
                  ? "bg-violet-500/20 text-violet-200"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              First-Run Admin Setup
            </button>
          </div>

          {mode === "bootstrap" ? (
            <div>
              <label className="mb-1 block font-medium text-zinc-300">
                Full Name <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Workforce Admin"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
              />
            </div>
          ) : null}

          <div>
            <label className="mb-1 block font-medium text-zinc-300">
              Email <span className="text-rose-400">*</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@company.com"
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-zinc-300">
              Password <span className="text-rose-400">*</span>
            </label>
            <input
              type="password"
              required
              minLength={mode === "bootstrap" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
            />
          </div>

          {error ? (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-300">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 font-medium text-white hover:bg-violet-500 disabled:opacity-50"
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
