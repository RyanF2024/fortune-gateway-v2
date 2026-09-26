import { useState } from "react";
import { cn } from "@/lib/utils";
import { toneClass, type SignalTone } from "@/lib/gateway-data";

type FabricNode = {
  id: string;
  label: string;
  x: number;
  y: number;
  tone: SignalTone;
  detail: string;
};

const NODES: FabricNode[] = [
  { id: "request", label: "REQUEST", x: 60, y: 160, tone: "runtime", detail: "2,184 req/min · demo" },
  { id: "routing", label: "ROUTING", x: 190, y: 90, tone: "runtime", detail: "policy production-v4" },
  { id: "context", label: "CONTEXT", x: 190, y: 230, tone: "context", detail: "4 sources · 31% waste" },
  { id: "model", label: "MODEL", x: 330, y: 160, tone: "inference", detail: "claude-sonnet · 1.42s" },
  { id: "tools", label: "TOOLS", x: 460, y: 80, tone: "context", detail: "9 registered · 0 denied" },
  { id: "evaluate", label: "EVALUATE", x: 460, y: 240, tone: "improve", detail: "score 0.94" },
  { id: "assure", label: "ASSURE", x: 590, y: 160, tone: "verified", detail: "0 violations" },
  { id: "outcome", label: "OUTCOME", x: 710, y: 160, tone: "verified", detail: "v27 · $0.081" },
];

const EDGES: [string, string][] = [
  ["request", "routing"],
  ["request", "context"],
  ["routing", "model"],
  ["context", "model"],
  ["model", "tools"],
  ["model", "evaluate"],
  ["tools", "assure"],
  ["evaluate", "assure"],
  ["assure", "outcome"],
];

const byId = (id: string) => NODES.find((n) => n.id === id)!;

/**
 * GatewayFabric — the signature relationship graph.
 * Signals continuously travel the execution path (demo environment).
 */
export function GatewayFabric({ className, height = 320 }: { className?: string; height?: number }) {
  const [selected, setSelected] = useState<FabricNode | null>(null);

  return (
    <div className={cn("panel grid-field relative overflow-hidden", className)}>
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <h2 className="rule-heading text-muted-foreground">Gateway Fabric</h2>
        <span className="mono-label text-attention">demo environment</span>
      </div>

      <svg viewBox="0 0 780 320" className="w-full" style={{ height }} role="img" aria-label="Gateway execution fabric">
        {EDGES.map(([a, b]) => {
          const from = byId(a);
          const to = byId(b);
          return (
            <g key={`${a}-${b}`}>
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="currentColor"
                className="text-slate"
                strokeWidth={1}
              />
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="currentColor"
                className={toneClass[to.tone].text}
                strokeWidth={1.25}
                strokeDasharray="3 9"
                opacity={0.9}
                style={{ animation: "dash-flow 1.6s linear infinite" }}
              />
            </g>
          );
        })}

        {NODES.map((n) => (
          <g
            key={n.id}
            transform={`translate(${n.x} ${n.y})`}
            className="cursor-pointer"
            onClick={() => setSelected(selected?.id === n.id ? null : n)}
          >
            <circle r={16} className={cn("fill-obsidian stroke-current", toneClass[n.tone].text)} strokeWidth={1.25} />
            <circle
              r={5}
              className={cn("fill-current", toneClass[n.tone].text)}
              style={{ animation: "pulse-node 2.6s ease-in-out infinite" }}
            />
            <text
              y={34}
              textAnchor="middle"
              className="fill-current font-mono text-[9px] tracking-[0.16em] text-muted-foreground"
            >
              {n.label}
            </text>
          </g>
        ))}
      </svg>

      <div className="border-t border-border px-4 py-2.5 font-mono text-[11px]">
        {selected ? (
          <span>
            <span className={toneClass[selected.tone].text}>{selected.label}</span>
            <span className="text-muted-foreground"> · {selected.detail}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">Select a node to inspect it.</span>
        )}
      </div>
    </div>
  );
}
