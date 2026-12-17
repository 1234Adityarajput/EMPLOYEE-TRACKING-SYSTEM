"use client";

import { useEffect, useState } from "react";
import { Camera, Lock } from "lucide-react";
import { screenshotApi } from "@/lib/screenshot-service";
import type { ScreenshotItemRead } from "@/types/screenshot-management";

export function fmtBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

interface AuthorizedThumbnailProps {
  item: ScreenshotItemRead;
  authToken: string | null;
  isDemoMode: boolean;
  className?: string;
}

export function AuthorizedThumbnail({
  item,
  authToken,
  isDemoMode,
  className = "h-40 w-full",
}: AuthorizedThumbnailProps) {
  const [srcUrl, setSrcUrl] = useState<string | null>(
    isDemoMode && item.demo_image_url ? item.demo_image_url : null
  );
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode) {
      setSrcUrl(item.demo_image_url ?? null);
      setErrMsg(null);
      return;
    }
    if (!authToken) {
      setSrcUrl(null);
      setErrMsg("Auth required");
      return;
    }
    let active = true;
    let objUrl: string | null = null;
    setErrMsg(null);
    screenshotApi
      .fetchViewObjectUrl(authToken, item.id)
      .then((u) => {
        if (!active) {
          URL.revokeObjectURL(u);
          return;
        }
        objUrl = u;
        setSrcUrl(u);
      })
      .catch((err) => {
        if (active) {
          setErrMsg(err instanceof Error ? err.message : "Forbidden");
        }
      });

    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [item.id, item.demo_image_url, authToken, isDemoMode]);

  if (errMsg) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-md border border-[#E9DED2] bg-[#F5EFE6] text-[#352C28]0 ${className}`}
      >
        <Lock className="h-5 w-5 text-[#A59A91]" />
        <span className="mt-1.5 text-[11px]">{errMsg}</span>
      </div>
    );
  }

  if (!srcUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-md border border-[#E9DED2] bg-[#F5EFE6] text-[#352C28]0 ${className}`}
      >
        <Camera className="h-5 w-5 animate-pulse text-[#A59A91]" />
        <span className="mt-1.5 text-[11px]">Loading capture...</span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-md border border-[#E9DED2] bg-[#F5EFE6] ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={srcUrl}
        alt={`Screenshot of ${item.employee_name}`}
        className="h-full w-full object-cover"
      />
      {isDemoMode ? (
        <span className="absolute top-2 right-2 rounded border border-amber-500/50 bg-[#C59653]/16 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#8C6429]">
          DEMO
        </span>
      ) : null}
    </div>
  );
}
