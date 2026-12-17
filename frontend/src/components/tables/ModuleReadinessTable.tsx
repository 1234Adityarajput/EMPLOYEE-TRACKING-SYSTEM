"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import type { ModuleCapability, ModuleLayer, ModuleStage } from "@/types/api";

interface ModuleReadinessTableProps {
  modules: ModuleCapability[];
  isFallback?: boolean;
}

const LAYER_LABELS: Record<ModuleLayer, string> = {
  backend: "Backend",
  database: "Database",
  frontend: "Frontend",
  "desktop-agent": "Desktop Agent",
};

export function ModuleReadinessTable({
  modules,
  isFallback = false,
}: ModuleReadinessTableProps) {
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | ModuleStage>("all");
  const [selected, setSelected] = useState<ModuleCapability | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return modules.filter((mod) => {
      const matchesStage = stageFilter === "all" || mod.stage === stageFilter;
      const matchesQuery =
        !q ||
        mod.name.toLowerCase().includes(q) ||
        mod.description.toLowerCase().includes(q) ||
        mod.layer.toLowerCase().includes(q);
      return matchesStage && matchesQuery;
    });
  }, [modules, query, stageFilter]);

  return (
    <Card>
      <CardHeader
        title="Platform Architecture & Module Readiness"
        subtitle={
          isFallback
            ? "Offline blueprint catalog (connect FastAPI backend to load live module inventory)."
            : "Live capability registry served from GET /api/v1/system/foundation."
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#352C28]0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter modules..."
                className="h-7.5 w-44 rounded-md border border-[#E9DED2] bg-white pl-8 pr-2.5 text-xs text-[#352C28] placeholder:text-[#A59A91] focus:border-[#D5B9A9] focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) =>
                setStageFilter(e.target.value as "all" | ModuleStage)
              }
              className="h-7.5 rounded-md border border-[#E9DED2] bg-white px-2.5 text-xs text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
            >
              <option value="all">All Stages</option>
              <option value="foundation_ready">Foundation Ready</option>
              <option value="planned_phase_2">Planned Phase 2</option>
            </select>
          </div>
        }
      />

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
              <th className="px-5 py-3 font-medium">Module</th>
              <th className="px-4 py-3 font-medium">Layer</th>
              <th className="px-4 py-3 font-medium">Stage</th>
              <th className="px-5 py-3 font-medium">Scope</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E9DED2]">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-5 py-8 text-center text-xs text-[#352C28]0"
                >
                  No modules match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((mod) => {
                const isReady = mod.stage === "foundation_ready";
                const isActiveRow = selected?.key === mod.key;
                return (
                  <tr
                    key={mod.key}
                    onClick={() => setSelected(isActiveRow ? null : mod)}
                    className={`cursor-pointer transition-colors ${
                      isActiveRow
                        ? "bg-[#C99591]/12"
                        : "hover:bg-[#E8D9C7]/55"
                    }`}
                  >
                    <td className="px-5 py-3.5 font-medium text-[#352C28]">
                      <div className="flex flex-col">
                        <span>{mod.name}</span>
                        <span className="mt-0.5 font-mono text-[11px] text-[#352C28]0">
                          {mod.key}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant="neutral">{LAYER_LABELS[mod.layer]}</Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={isReady ? "emerald" : "purple"} dot>
                        {isReady ? "Foundation Ready" : "Phase 2 Planned"}
                      </Badge>
                    </td>
                    <td className="max-w-md px-5 py-3.5 text-[#776B63]">
                      {mod.description}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selected ? (
        <div className="flex items-start justify-between gap-4 border-t border-[#E9DED2] bg-white px-5 py-3.5 text-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#352C28]">{selected.name}</span>
              <Badge variant={selected.stage === "foundation_ready" ? "emerald" : "purple"}>
                {selected.stage === "foundation_ready"
                  ? "Implemented in Foundation"
                  : "Scheduled for Next Phase"}
              </Badge>
            </div>
            <p className="mt-1 text-[#776B63]">{selected.description}</p>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
            aria-label="Close module detail"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </Card>
  );
}
