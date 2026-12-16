"use client";

import { Badge } from "@/components/ui/Badge";
import type { UsageClassification } from "@/types/usage-monitoring";

export function fmtUsageDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s === 0) return "0m";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

export function fmtHours(totalSeconds: number): string {
  return `${(Math.max(0, totalSeconds) / 3600).toFixed(1)}h`;
}

const CLASSIFICATION_STYLES: Record<
  UsageClassification,
  { label: string; variant: "emerald" | "purple" | "rose" | "neutral" }
> = {
  productive: { label: "Productive", variant: "emerald" },
  neutral: { label: "Neutral", variant: "purple" },
  unproductive: { label: "Unproductive", variant: "rose" },
  unclassified: { label: "Unclassified", variant: "neutral" },
};

export function ClassificationBadge({
  classification,
}: {
  classification: UsageClassification;
}) {
  const meta =
    CLASSIFICATION_STYLES[classification] ?? CLASSIFICATION_STYLES.unclassified;
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
