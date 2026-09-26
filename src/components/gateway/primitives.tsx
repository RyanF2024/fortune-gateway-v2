import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { toneClass, type SignalTone } from "@/lib/gateway-data";

export function Panel({
  title,
  action,
  className,
  bodyClassName,
  children,
}: {
  title?: string;
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("panel", className)}>
      {title ? (
        <header className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <h2 className="rule-heading text-muted-foreground">{title}</h2>
          {action}
        </header>
      ) : null}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatusCapsule({
  tone = "runtime",
  children,
  pulse = false,
}: {
  tone?: SignalTone;
  children: ReactNode;
  pulse?: boolean;
}) {
  const t = toneClass[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-sm border px-2 py-1 font-mono text-[10px] tracking-[0.14em] uppercase",
        t.bg,
        t.border,
        t.text,
      )}
    >
      <span
        className={cn("h-1.5 w-1.5 rounded-full", t.fill)}
        style={pulse ? { animation: "pulse-node 2.4s ease-in-out infinite" } : undefined}
      />
      {children}
    </span>
  );
}

export function Metric({
  label,
  value,
  note,
  tone = "runtime",
}: {
  label: string;
  value: string;
  note?: string;
  tone?: SignalTone;
}) {
  const t = toneClass[tone];
  return (
    <div className="panel relative overflow-hidden p-4">
      <span className={cn("absolute inset-y-0 left-0 w-px", t.fill)} />
      <div className="mono-label">{label}</div>
      <div className={cn("mt-2 font-mono text-2xl tracking-tight", t.text)}>{value}</div>
      {note ? <div className="mt-1 font-mono text-[11px] text-muted-foreground">{note}</div> : null}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: string;
}) {
  return (
    <div className="max-w-3xl">
      {eyebrow ? <div className="rule-heading text-runtime">{eyebrow}</div> : null}
      <h2 className="mt-3 text-3xl leading-tight font-medium tracking-tight sm:text-4xl">{title}</h2>
      {subtitle ? <p className="mt-3 text-base text-muted-foreground">{subtitle}</p> : null}
    </div>
  );
}

export function DataTable({
  columns,
  rows,
}: {
  columns: string[];
  rows: ReactNode[][];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} className="mono-label border-b border-border px-3 py-2 font-normal">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="transition-colors hover:bg-graphite/60">
              {row.map((cell, j) => (
                <td key={j} className="border-b border-border/60 px-3 py-2.5 font-mono text-xs">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
