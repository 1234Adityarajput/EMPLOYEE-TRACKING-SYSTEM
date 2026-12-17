"use client";

import { Eye, HardDrive, Laptop, Lock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { SIMULATED_AGENT_PREVIEW_ROWS } from "@/lib/sample-data";

const PLANNED_CAPABILITIES = [
  {
    title: "Employee Sign-In & Device Binding",
    detail:
      "Authenticates via FastAPI JWT and registers machine fingerprint + OS metadata into the devices table.",
    icon: Lock,
  },
  {
    title: "Work Session, Active/Idle & Break Lifecycle",
    detail:
      "Tracks shift clock-in/out, Windows idle thresholds, foreground app usage, and break pauses.",
    icon: Laptop,
  },
  {
    title: "Visible Employee Awareness",
    detail:
      "Mandatory tray indicator, disclosure banner, and explicit status badges whenever screenshot monitoring is active.",
    icon: Eye,
  },
  {
    title: "SQLite Offline Queue & Sync",
    detail:
      "Buffers telemetry locally in SQLite during network drops and reconciles cleanly when FastAPI reconnects.",
    icon: HardDrive,
  },
];

export default function DesktopAgentBridgePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <Badge variant="purple">PySide6 Windows Client</Badge>
          <Badge variant="amber">Foundation Mode · Tracking Inactive</Badge>
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#352C28]">
          Desktop Agent Integration Bridge
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[#776B63]">
          Architectural contract between the Windows PySide6 desktop agent and
          the FastAPI backend. In this foundation release, only the desktop shell,
          SQLite queue setup, and health probe are active.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {PLANNED_CAPABILITIES.map((cap) => {
          const Icon = cap.icon;
          return (
            <Card key={cap.title} className="p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-md border border-[#E9DED2] bg-white p-2">
                  <Icon className="h-4 w-4 text-[#B88B72]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#352C28]">
                      {cap.title}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#776B63]">
                    {cap.detail}
                  </p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader
          title="Device Check-In Schema Preview"
          subtitle="Sample payload structure for Phase 2 desktop agent sync — clearly isolated from live monitoring."
          action={
            <Badge variant="amber" dot>
              SIMULATED DEMO DATA
            </Badge>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-5 py-3 font-medium">Simulated Device</th>
                <th className="px-4 py-3 font-medium">OS Profile</th>
                <th className="px-4 py-3 font-medium">Session State</th>
                <th className="px-4 py-3 font-medium">Visible Awareness</th>
                <th className="px-5 py-3 font-medium">Origin Tag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {SIMULATED_AGENT_PREVIEW_ROWS.map((row) => (
                <tr key={row.deviceAlias} className="hover:bg-[#E8D9C7]/55/50">
                  <td className="px-5 py-3.5 font-mono text-[#352C28]">
                    {row.deviceAlias}
                  </td>
                  <td className="px-4 py-3.5 text-[#776B63]">{row.osProfile}</td>
                  <td className="px-4 py-3.5">
                    <Badge
                      variant={
                        row.sessionState === "active"
                          ? "emerald"
                          : row.sessionState === "on_break"
                            ? "purple"
                            : "neutral"
                      }
                    >
                      {row.sessionState}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-[#776B63]">
                    {row.visibleNotice}
                  </td>
                  <td className="px-5 py-3.5">
                    <Badge variant="amber">{row.dataSource}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
