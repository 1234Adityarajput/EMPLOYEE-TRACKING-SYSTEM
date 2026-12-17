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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
      >
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
          <div className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-[#B88B72]" />
            <h3 className="text-sm font-semibold text-[#352C28]">
              Assign Workstation Device
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 p-5 text-xs"
        >
          {error ? (
            <div className="rounded border border-[#BB6666]/35 bg-[#BB6666]/10 px-3 py-2 text-[#9E4949]">
              {error}
            </div>
          ) : null}

          <div>
            <label className="mb-1 block font-medium text-[#352C28]">
              Device Name <span className="text-[#BB6666]">*</span>
            </label>
            <input
              type="text"
              required
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="WIN11-ENG-204"
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-[#352C28]">
              Device ID / Fingerprint <span className="text-[#BB6666]">*</span>
            </label>
            <input
              type="text"
              required
              value={deviceIdentifier}
              onChange={(e) => setDeviceIdentifier(e.target.value)}
              placeholder="DEV-WIN11-204"
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 font-mono text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-[#352C28]">
                Operating System <span className="text-[#BB6666]">*</span>
              </label>
              <input
                type="text"
                required
                value={osName}
                onChange={(e) => setOsName(e.target.value)}
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[#352C28]">
                OS Version
              </label>
              <input
                type="text"
                value={osVersion}
                onChange={(e) => setOsVersion(e.target.value)}
                className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-[#352C28]">
              Agent Version
            </label>
            <input
              type="text"
              required
              value={agentVersion}
              onChange={(e) => setAgentVersion(e.target.value)}
              className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 font-mono text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
      >
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-5 py-4">
          <div className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-[#B88B72]" />
            <h3 className="text-sm font-semibold text-[#352C28]">
              {device.device_name}
            </h3>
            {device.is_demo ? <Badge variant="amber">DEMO</Badge> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75"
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
              className="flex items-center justify-between border-b border-[#E9DED2] pb-2"
            >
              <span className="text-[#776B63]">{k}</span>
              <span className="font-mono text-[#352C28]">{v}</span>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-[#E9DED2] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-1.5 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
