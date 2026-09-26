import { useEffect, useRef, useState } from "react";
import { GatewayRail } from "./GatewayRail";
import { railStages } from "@/lib/gateway-data";

/** RequestSimulator — teaches the product by walking a request through the rail. */
export function RequestSimulator() {
  const [index, setIndex] = useState(-1);
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!running) return;
    timer.current = setInterval(() => {
      setIndex((i) => {
        if (i >= railStages.length - 1) {
          setRunning(false);
          return i;
        }
        return i + 1;
      });
    }, 520);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [running]);

  return (
    <div className="panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h3 className="rule-heading text-muted-foreground">Watch a request travel through Gateway</h3>
        <button
          type="button"
          onClick={() => {
            setIndex(-1);
            setRunning(true);
          }}
          className="rounded-sm border border-runtime/50 bg-runtime/10 px-3 py-1.5 font-mono text-[11px] tracking-[0.16em] text-runtime uppercase transition-colors hover:bg-runtime/20"
        >
          {running ? "running…" : "run demo request →"}
        </button>
      </div>
      <div className="p-4">
        <GatewayRail activeIndex={index < 0 ? -1 : index} />
      </div>
    </div>
  );
}
