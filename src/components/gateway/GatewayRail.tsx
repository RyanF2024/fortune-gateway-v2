import { useState } from "react";
import { cn } from "@/lib/utils";
import { railStages, toneClass, type RailStage } from "@/lib/gateway-data";

/**
 * GatewayRail — the execution flow primitive.
 * Each node is expandable and reused across the product.
 */
export function GatewayRail({
  stages = railStages,
  activeIndex,
  className,
}: {
  stages?: RailStage[];
  /** When provided, nodes up to this index render as traversed (used by the simulator). */
  activeIndex?: number;
  className?: string;
}) {
  const [open, setOpen] = useState<string | null>("model");

  return (
    <ol className={cn("relative", className)}>
      {stages.map((stage, i) => {
        const t = toneClass[stage.tone];
        const reached = activeIndex === undefined || i <= activeIndex;
        const isCurrent = activeIndex === i;
        const expanded = open === stage.id;

        return (
          <li key={stage.id} className="relative pl-7">
            {i < stages.length - 1 ? (
              <span
                className={cn(
                  "absolute top-4 bottom-0 left-[5px] w-px transition-colors duration-500",
                  reached ? t.fill : "bg-border",
                )}
                style={{ opacity: reached ? 0.7 : 1 }}
              />
            ) : null}
            <span
              className={cn(
                "absolute top-2.5 left-0 h-[11px] w-[11px] rounded-full border transition-all duration-300",
                reached ? cn(t.fill, t.border) : "border-border bg-graphite",
              )}
              style={isCurrent ? { animation: "pulse-node 1.1s ease-in-out infinite" } : undefined}
            />
            <button
              type="button"
              onClick={() => setOpen(expanded ? null : stage.id)}
              className="group flex w-full items-baseline justify-between gap-4 py-1.5 text-left"
              aria-expanded={expanded}
            >
              <span
                className={cn(
                  "font-mono text-[11px] tracking-[0.18em] transition-colors",
                  reached ? t.text : "text-muted-foreground",
                )}
              >
                {stage.label}
              </span>
              <span className="truncate text-xs text-muted-foreground group-hover:text-foreground">
                {stage.summary}
              </span>
            </button>
            {expanded ? (
              <dl className="mt-1 mb-3 grid grid-cols-1 gap-x-6 gap-y-1 border-l border-border bg-graphite/50 px-3 py-2.5 sm:grid-cols-2">
                {stage.detail.map((d) => (
                  <div key={d.key} className="flex items-baseline justify-between gap-3">
                    <dt className="mono-label">{d.key}</dt>
                    <dd className="font-mono text-xs text-foreground">{d.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="h-1.5" />
            )}
          </li>
        );
      })}
    </ol>
  );
}
