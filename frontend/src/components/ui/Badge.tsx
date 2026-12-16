import type { ReactNode } from "react";

type BadgeVariant = "neutral" | "purple" | "emerald" | "amber" | "rose";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "border-zinc-800 bg-zinc-900/90 text-zinc-300",
  purple: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  rose: "border-rose-500/30 bg-rose-500/10 text-rose-300",
};

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

export function Badge({
  children,
  variant = "neutral",
  dot = false,
  className = "",
}: BadgeProps) {
  const dotColor =
    variant === "emerald"
      ? "bg-emerald-400"
      : variant === "purple"
        ? "bg-violet-400"
        : variant === "amber"
          ? "bg-amber-400"
          : variant === "rose"
            ? "bg-rose-400"
            : "bg-zinc-400";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {dot ? <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} /> : null}
      {children}
    </span>
  );
}
