import type { ReactNode } from "react";

type BadgeVariant = "neutral" | "purple" | "emerald" | "amber" | "rose" | "info";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "border-[#E9DED2] bg-[#E8D9C7]/60 text-[#78665A]",
  purple: "border-[#D5B9A9] bg-[#C99591]/18 text-[#493A34]",
  emerald: "border-[#54856D]/30 bg-[#54856D]/12 text-[#3F6B56]",
  amber: "border-[#C59653]/35 bg-[#C59653]/14 text-[#8D652B]",
  rose: "border-[#BB6666]/35 bg-[#BB6666]/14 text-[#934646]",
  info: "border-[#7189A8]/35 bg-[#7189A8]/14 text-[#4B6380]",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[#A89789]",
  purple: "bg-[#C99591]",
  emerald: "bg-[#54856D]",
  amber: "bg-[#C59653]",
  rose: "bg-[#BB6666]",
  info: "bg-[#7189A8]",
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
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {dot ? (
        <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[variant]}`} />
      ) : null}
      <span>{children}</span>
    </span>
  );
}
