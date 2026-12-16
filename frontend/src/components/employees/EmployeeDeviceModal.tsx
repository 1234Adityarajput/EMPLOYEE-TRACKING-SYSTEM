"use client";

import { useState } from "react";
import { Laptop, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type {
  EmployeeDeviceAssignPayload,
  EmployeeDeviceRead,
} from "@/types/employee-management";

interface AssignDeviceModalProps {
  open: boolean;
  onClose: () => void;
  onAssign: (payload: EmployeeDeviceAssignPayload) => Promise<void>;
}

export function AssignDeviceModal({
  open,
  onClose,
  onAssign,
}: AssignDeviceModalProps) {
  const [deviceName, setDeviceName] = useState("");
  const [deviceIdentifier, setDeviceIdentifier] = useState("");
  const [osName, setOsName] = useState("Windows 11 Pro");
  const [osVersion, setOsVersion] = useState("24H2");
  const [agentVersion, setAgentVersion] = useState("0.1.0");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!deviceName.trim() || !deviceIdentifier.trim()) {
      setError("Device name and Device ID are required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onAssign({
        device_name: deviceName.trim(),
        device_identifier: deviceIdentifier.trim().toUpperCase(),
        os_name: osName.trim(),
        os_version: osVersion.trim() || null,
        agent_version: agentVersion.trim(),
      });
      setDeviceName("");
      setDeviceIdentifier("");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to assign device."
      );
    } finally {
      setSubmitting(false);
    }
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
            <Laptop className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Assign Workstation Device
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 p-5 text-xs"
        >
          {error ? (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
              {error}
            </div>
          ) : null}

          <div>
            <label className="mb-1 block font-medium text-zinc-300">
              Device Name <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="WIN11-ENG-204"
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-zinc-300">
              Device ID / Fingerprint <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={deviceIdentifier}
              onChange={(e) => setDeviceIdentifier(e.target.value)}
              placeholder="DEV-WIN11-204"
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-100 focus:border-violet-500/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-zinc-300">
                Operating System <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={osName}
                onChange={(e) => setOsName(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-300">
                OS Version
              </label>
              <input
                type="text"
                value={osVersion}
                onChange={(e) => setOsVersion(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-violet-500/60 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-zinc-300">
              Agent Version
            </label>
            <input
              type="text"
              required
              value={agentVersion}
              onChange={(e) => setAgentVersion(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-zinc-100 focus:border-violet-500/60 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-violet-600 px-4 py-2 font-medium text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {submitting ? "Assigning..." : "Assign Device"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeviceDetailModal({
  device,
  onClose,
}: {
  device: EmployeeDeviceRead | null;
  onClose: () => void;
}) {
  if (!device) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              {device.device_name}
            </h3>
            {device.is_demo ? <Badge variant="amber">DEMO</Badge> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-5 text-xs">
          {[
            ["Device ID", device.device_identifier],
            ["Operating System", `${device.os_name} ${device.os_version ?? ""}`.trim()],
            ["Agent Version", device.agent_version],
            ["Connection Status", device.connection_status],
            ["Registration Status", device.registration_status],
            [
              "Last Seen",
              device.last_seen_at
                ? new Date(device.last_seen_at).toLocaleString()
                : "Never",
            ],
            ["Origin", device.is_demo ? "Demo Preview Fixture" : "Registered Endpoint"],
          ].map(([k, v]) => (
            <div
              key={k}
              className="flex items-center justify-between border-b border-zinc-800/60 pb-2"
            >
              <span className="text-zinc-400">{k}</span>
              <span className="font-mono text-zinc-100">{v}</span>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
