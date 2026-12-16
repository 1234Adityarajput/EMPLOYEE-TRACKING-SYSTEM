"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { apiClient } from "@/lib/api-client";

export default function LoginPage() {
  const router = useRouter();
  const { healthProbe, currentUser, authenticate, signOut } = useSystemTelemetry();

  const [mode, setMode] = useState<"login" | "register" | "bootstrap">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("Engineering");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apiOnline = Boolean(healthProbe?.ok);
  const dbStatus = healthProbe?.data?.database.status;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const res =
      mode === "login"
        ? await apiClient.login({ email, password })
        : mode === "register"
          ? await apiClient.register({
              email,
              full_name: fullName,
              password,
              department,
            })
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

    authenticate(res.data.access_token, res.data.user);
    if (res.data.user.role === "admin" || res.data.user.role === "manager") {
      router.push("/admin");
    } else {
      router.push("/my-attendance");
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#09090b] px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-violet-500/40 bg-violet-500/15 text-base font-bold tracking-tight text-violet-200 shadow-lg shadow-violet-950/30">
            W3
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-zinc-100">
            Workforce360 Portal
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Sign in to access System Administration, Live Telemetry, Attendance & Reports
          </p>
        </div>

        {/* Connectivity Pill */}
        <div className="flex items-center justify-between rounded-lg border border-zinc-800/90 bg-[#111114] px-3.5 py-2 text-[11px]">
          <span className="text-zinc-400">Backend & Neon PostgreSQL</span>
          {!healthProbe ? (
            <span className="text-zinc-400">Checking connectivity...</span>
          ) : apiOnline && dbStatus === "connected" ? (
            <span className="font-medium text-emerald-400">
              Connected ({healthProbe.latencyMs}ms)
            </span>
          ) : (
            <span className="font-medium text-rose-400">Backend Unreachable</span>
          )}
        </div>

        {/* Already Authenticated View */}
        {currentUser ? (
          <div className="space-y-4 rounded-xl border border-zinc-800 bg-[#111114] p-6 text-xs">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <div>
                <div className="font-semibold text-zinc-100">{currentUser.full_name}</div>
                <div className="text-zinc-400">
                  {currentUser.email} · <span className="uppercase">{currentUser.role}</span>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Link
                href={currentUser.role === "employee" ? "/my-attendance" : "/admin"}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 font-medium text-zinc-300 hover:bg-zinc-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-800/90 bg-[#111114] p-6 shadow-2xl">
            {/* Mode Switcher */}
            <div className="mb-5 grid grid-cols-3 rounded-lg border border-zinc-800 bg-zinc-950 p-1 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`rounded-md py-1.5 transition ${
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
                  setMode("register");
                  setError(null);
                }}
                className={`rounded-md py-1.5 transition ${
                  mode === "register"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("bootstrap");
                  setError(null);
                }}
                className={`rounded-md py-1.5 transition ${
                  mode === "bootstrap"
                    ? "bg-violet-500/20 text-violet-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                First Admin
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
              {mode !== "login" && (
                <div>
                  <label className="mb-1.5 block font-medium text-zinc-300">
                    Full Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full name"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
                  />
                </div>
              )}

              {mode === "register" && (
                <div>
                  <label className="mb-1.5 block font-medium text-zinc-300">
                    Department
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Engineering"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block font-medium text-zinc-300">
                  Email Address <span className="text-rose-400">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@workforce360.com"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-zinc-300">
                  Password <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-3 pr-9 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-2 text-zinc-500 hover:text-zinc-300"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 py-2.5 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-60"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>
                  {busy
                    ? "Signing In..."
                    : mode === "login"
                      ? "Sign In to Workforce360"
                      : mode === "register"
                        ? "Create Employee Account"
                        : "Initialize Admin Account"}
                </span>
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-[11px] text-zinc-500">
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3 w-3" /> JWT + Argon2id Secured
              </span>
              <Link href="/" className="text-violet-400 hover:text-violet-300">
                Back to Dashboard
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
