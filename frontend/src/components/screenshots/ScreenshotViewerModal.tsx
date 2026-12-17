"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { fmtBytes } from "@/components/screenshots/AuthorizedThumbnail";
import { screenshotApi } from "@/lib/screenshot-service";
import type { ScreenshotItemRead } from "@/types/screenshot-management";

interface ScreenshotViewerModalProps {
  items: ScreenshotItemRead[];
  currentIndex: number;
  authToken: string | null;
  isDemoMode: boolean;
  onClose: () => void;
  onSelectIndex: (idx: number) => void;
  onDownload: (item: ScreenshotItemRead) => void;
  onRequestDelete?: (item: ScreenshotItemRead) => void;
}

export function ScreenshotViewerModal({
  items,
  currentIndex,
  authToken,
  isDemoMode,
  onClose,
  onSelectIndex,
  onDownload,
  onRequestDelete,
}: ScreenshotViewerModalProps) {
  const item = items[currentIndex] ?? null;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(100);
  const [fitToScreen, setFitToScreen] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    if (!item) return;
    if (isDemoMode) {
      setImgUrl(item.demo_image_url ?? null);
      setErrMsg(null);
      return;
    }
    if (!authToken) {
      setImgUrl(null);
      setErrMsg("Authentication required.");
      return;
    }
    let active = true;
    let objUrl: string | null = null;
    setImgUrl(null);
    setErrMsg(null);
    screenshotApi
      .fetchViewObjectUrl(authToken, item.id)
      .then((u) => {
        if (!active) {
          URL.revokeObjectURL(u);
          return;
        }
        objUrl = u;
        setImgUrl(u);
      })
      .catch((err) => {
        if (active) {
          setErrMsg(err instanceof Error ? err.message : "Access denied.");
        }
      });

    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [item, authToken, isDemoMode]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && currentIndex > 0) onSelectIndex(currentIndex - 1);
      if (e.key === "ArrowRight" && currentIndex < items.length - 1)
        onSelectIndex(currentIndex + 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentIndex, items.length, onClose, onSelectIndex]);

  if (!item) return null;

  async function toggleFullscreen() {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  }

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-[#352C28]/85 backdrop-blur-sm"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DED2] bg-[#0c0c10] px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-[#352C28]">
            {item.employee_name}
          </span>
          <span className="font-mono text-xs text-[#776B63]">
            {item.employee_code}
          </span>
          {isDemoMode ? <Badge variant="amber">DEMO</Badge> : null}
          <span className="text-xs text-[#352C28]0">
            {currentIndex + 1} / {items.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={currentIndex <= 0}
            onClick={() => onSelectIndex(currentIndex - 1)}
            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75 disabled:opacity-40"
            title="Previous screenshot"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={currentIndex >= items.length - 1}
            onClick={() => onSelectIndex(currentIndex + 1)}
            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75 disabled:opacity-40"
            title="Next screenshot"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <div className="mx-1 h-5 w-px bg-[#E6D8CA]" />
          <button
            type="button"
            onClick={() => {
              setFitToScreen(false);
              setZoom((z) => Math.max(50, z - 25));
            }}
            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-11 text-center font-mono text-xs text-[#352C28]">
            {fitToScreen ? "FIT" : `${zoom}%`}
          </span>
          <button
            type="button"
            onClick={() => {
              setFitToScreen(false);
              setZoom((z) => Math.min(200, z + 25));
            }}
            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFitToScreen((f) => !f);
              setZoom(100);
            }}
            className={`rounded border px-2.5 py-1 text-xs ${
              fitToScreen
                ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                : "border-[#E9DED2] bg-[#E8D9C7]/55 text-[#352C28]"
            }`}
          >
            Fit to Screen
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
            title="Toggle full-screen"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onDownload(item)}
            className="inline-flex items-center gap-1 rounded border border-[#E9DED2] bg-[#E8D9C7]/55 px-2.5 py-1.5 text-xs text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
          {onRequestDelete && !isDemoMode ? (
            <button
              type="button"
              onClick={() => onRequestDelete(item)}
              className="rounded border border-[#BB6666]/35 bg-[#BB6666]/10 p-1.5 text-[#9E4949] hover:bg-[#BB6666]/20"
              title="Delete screenshot"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#E9DED2] bg-[#E8D9C7]/55 p-1.5 text-[#352C28] hover:bg-[#E8D9C7]/75"
            title="Close viewer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Split: Canvas + Metadata Sidebar */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#060608] p-4">
          {errMsg ? (
            <div className="rounded-md border border-[#BB6666]/35 bg-[#BB6666]/10 px-4 py-3 text-xs text-[#9E4949]">
              {errMsg}
            </div>
          ) : !imgUrl ? (
            <div className="text-xs text-[#776B63]">Loading original capture...</div>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={imgUrl}
              alt={`Full screenshot of ${item.employee_name}`}
              style={
                fitToScreen
                  ? { maxHeight: "100%", maxWidth: "100%", objectFit: "contain" }
                  : { width: `${zoom}%`, maxWidth: "none" }
              }
              className="rounded border border-[#E9DED2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
            />
          )}
        </div>

        <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-[#E9DED2] bg-[#FAF7F2] p-4 lg:block">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#776B63]">
            Capture Metadata
          </h3>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Employee</dt>
              <dd className="text-right font-medium text-[#352C28]">{item.employee_name}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Employee ID</dt>
              <dd className="font-mono text-[#352C28]">{item.employee_code}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Department</dt>
              <dd className="text-[#352C28]">{item.department_name}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Captured At</dt>
              <dd className="text-right text-[#352C28]">
                {new Date(item.captured_at).toLocaleString()}
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Device</dt>
              <dd className="text-[#352C28]">{item.device_name}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Work Session</dt>
              <dd className="font-mono text-[11px] text-[#352C28]">
                {item.work_session_id.slice(0, 8)}...
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Active App</dt>
              <dd className="text-[#352C28]">{item.active_application ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Resolution</dt>
              <dd className="font-mono text-[#352C28]">
                {item.image_width > 0
                  ? `${item.image_width} × ${item.image_height}`
                  : "Unknown"}{" "}
                ({item.image_format.toUpperCase()})
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">File Size</dt>
              <dd className="font-mono text-[#352C28]">{fmtBytes(item.file_size_bytes)}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-[#E9DED2] pb-2">
              <dt className="text-[#352C28]0">Upload Status</dt>
              <dd>
                <Badge
                  variant={
                    item.upload_status === "uploaded"
                      ? "emerald"
                      : item.upload_status === "pending"
                        ? "amber"
                        : "rose"
                  }
                >
                  {item.upload_status}
                </Badge>
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#352C28]0">Retention Expiry</dt>
              <dd className="text-right text-[#352C28]">
                {item.retention_expires_at
                  ? new Date(item.retention_expires_at).toLocaleDateString()
                  : "Never"}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
