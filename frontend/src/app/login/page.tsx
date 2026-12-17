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
    <div className="flex min-h-screen items-center justify-center bg-[#F5EFE6] px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D5B9A9] bg-[#493A34] text-base font-bold tracking-tight text-[#FAF7F2] shadow-[0_12px_28px_-10px_rgba(73,58,52,0.35)]">
            W3
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight font-heading text-[#352C28]">
            Workforce360 Portal
          </h1>
          <p className="mt-1 text-xs text-[#776B63]">
            Sign in to access System Administration, Live Telemetry, Attendance & Reports
          </p>
        </div>

        {/* Connectivity Pill */}
        <div className="flex items-center justify-between rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_12px_32px_-14px_rgba(73,58,52,0.12)] px-3.5 py-2 text-[11px]">
          <span className="text-[#776B63]">Backend & Neon PostgreSQL</span>
          {!healthProbe ? (
            <span className="text-[#776B63]">Checking connectivity...</span>
          ) : apiOnline && dbStatus === "connected" ? (
            <span className="font-medium text-[#54856D]">
              Connected ({healthProbe.latencyMs}ms)
            </span>
          ) : (
            <span className="font-medium text-[#BB6666]">Backend Unreachable</span>
          )}
        </div>

        {/* Already Authenticated View */}
        {currentUser ? (
          <div className="space-y-4 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_12px_32px_-14px_rgba(73,58,52,0.12)] p-6 text-xs">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-[#54856D]" />
              <div>
                <div className="font-semibold font-heading text-[#352C28]">{currentUser.full_name}</div>
                <div className="text-[#776B63]">
                  {currentUser.email} · <span className="uppercase">{currentUser.role}</span>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Link
                href={currentUser.role === "employee" ? "/my-attendance" : "/admin"}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#C99591] px-4 py-2 font-semibold text-white hover:bg-[#B98283]"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-[#E6D8CA] hover:bg-[#DECBB8] px-3.5 py-2 font-medium text-[#352C28] "
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_12px_32px_-14px_rgba(73,58,52,0.12)] p-6 shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]">
            {/* Mode Switcher */}
            <div className="mb-5 grid grid-cols-3 rounded-lg border border-[#E9DED2] bg-[#F5EFE6] p-1 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`rounded-md py-1.5 transition ${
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
                  setMode("register");
                  setError(null);
                }}
                className={`rounded-md py-1.5 transition ${
                  mode === "register"
                    ? "bg-white text-[#352C28] shadow-xs"
                    : "text-[#776B63] hover:text-[#352C28]"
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
                    ? "bg-[#C99591]/20 text-[#493A34]"
                    : "text-[#776B63] hover:text-[#352C28]"
                }`}
              >
                First Admin
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
              {mode !== "login" && (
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
                    placeholder="Full name"
                    className="w-full rounded-[9px] border border-[#E9DED2] bg-white px-3 py-2 font-heading text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  />
                </div>
              )}

              {mode === "register" && (
                <div>
                  <label className="mb-1.5 block font-medium text-[#352C28]">
                    Department
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Engineering"
                    className="w-full rounded-[9px] border border-[#E9DED2] bg-white px-3 py-2 font-heading text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block font-medium text-[#352C28]">
                  Email Address <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@workforce360.com"
                  className="w-full rounded-[9px] border border-[#E9DED2] bg-white px-3 py-2 font-heading text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-[#352C28]">
                  Password <span className="text-[#BB6666]">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-[9px] border border-[#E9DED2] bg-white py-2 pl-3 pr-9 font-heading text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-2 text-[#A59A91] hover:text-[#352C28]"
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
                <div className="rounded-lg border border-[#BB6666]/35 bg-[#BB6666]/10 px-3 py-2 text-[11px] text-[#8C3B3B]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#C99591] py-2.5 text-xs font-semibold text-white transition hover:bg-[#B98283] disabled:opacity-60"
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

            <div className="mt-4 flex items-center justify-between border-t border-[#E9DED2] pt-3 text-[11px] text-[#A59A91]">
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3 w-3" /> JWT + Argon2id Secured
              </span>
              <Link href="/" className="font-medium text-[#B88B72] hover:text-[#493A34]">
                Back to Dashboard
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
