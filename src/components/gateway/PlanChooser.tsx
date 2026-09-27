import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { BUILDING, PAY_MODES, PRIORITIES, planByCode, suggestPlan } from "@/lib/plans";

function Chip({ on, children, onClick }: { on: boolean; children: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-sm border px-3 py-1.5 text-left text-xs ${on ? "border-runtime bg-runtime/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

export function PlanChooser({ onClose }: { onClose: () => void }) {
  const [building, setBuilding] = useState<string | null>(null);
  const [priorities, setPriorities] = useState<string[]>([]);
  const [pay, setPay] = useState<string | null>(null);
  const ready = building && priorities.length && pay;
  const plan = planByCode(suggestPlan(building, priorities));
  const toggle = (p: string) => setPriorities((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-void/80 px-4" role="dialog" aria-modal="true" aria-label="Help me choose a plan" onClick={onClose}>
      <div className="panel max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div className="rule-heading text-runtime">find your plan</div>
          <button onClick={onClose} className="font-mono text-xs text-muted-foreground hover:text-foreground" aria-label="Close">✕</button>
        </div>

        <div className="mt-5 space-y-5">
          <section>
            <div className="mono-label mb-2">what are you building?</div>
            <div className="flex flex-wrap gap-2">{BUILDING.map((b) => <Chip key={b} on={building === b} onClick={() => setBuilding(b)}>{b}</Chip>)}</div>
          </section>
          <section>
            <div className="mono-label mb-2">what matters most? (pick any)</div>
            <div className="flex flex-wrap gap-2">{PRIORITIES.map((p) => <Chip key={p} on={priorities.includes(p)} onClick={() => toggle(p)}>{p}</Chip>)}</div>
          </section>
          <section>
            <div className="mono-label mb-2">how do you want to pay for AI?</div>
            <div className="flex flex-wrap gap-2">{PAY_MODES.map((m) => <Chip key={m} on={pay === m} onClick={() => setPay(m)}>{m}</Chip>)}</div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">
              {pay === "Gateway-managed" ? "Provider costs are passed through at cost, shown separately from the plan." : "Use your own provider keys; providers bill you directly."}
            </p>
          </section>
        </div>

        <div className="mt-6 rounded-sm border border-border p-4">
          <div className="mono-label">suggested plan</div>
          {ready ? (
            <div className="mt-2 flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-2xl">{plan.name}</span>
              <span className="font-mono text-sm text-muted-foreground">{plan.price} {plan.cadence}</span>
              <p className="w-full text-sm text-muted-foreground">{plan.line}</p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Answer the three questions to see a suggestion.</p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/app" className="rounded-sm bg-runtime px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-primary-foreground">Start with Free</Link>
          <button onClick={onClose} className="rounded-sm border border-border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] hover:bg-graphite">Compare all plans</button>
        </div>
      </div>
    </div>
  );
}
