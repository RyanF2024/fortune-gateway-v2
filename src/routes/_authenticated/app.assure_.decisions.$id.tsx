import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { fixFor } from "@/lib/assure/tests";
import type { AssureCheck, AuthorityDiff } from "@/lib/assure/checks";

export const Route = createFileRoute("/_authenticated/app/assure_/decisions/$id")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Why was this blocked? — FORTUNE//GATEWAY" },
      { name: "description", content: "The rules, evidence and fixes behind an assurance decision on a proposed agent change." },
      { property: "og:title", content: "Why was this blocked? — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Every failed rule, its evidence and what would fix it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Decision,
});

const tone = (v: string) => (v === "APPROVE" || v === "PASS" ? "verified" : v === "MANUAL_REVIEW" || v === "WARN" || v === "INCONCLUSIVE" ? "attention" : "blocked") as any;

function Decision() {
  const { id } = Route.useParams();
  const q = useQuery({
    queryKey: ["assure-decision", id],
    queryFn: async () => {
      const { data: d } = await supabase.from("assure_decisions").select("*").eq("id", id).maybeSingle();
      if (!d) return null;
      const [cand, agent, viol, results, human] = await Promise.all([
        d.candidate_id ? supabase.from("improvement_candidates").select("title, origin, proposal").eq("id", d.candidate_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("agents").select("id, name").eq("id", d.agent_id).maybeSingle(),
        d.run_id ? supabase.from("assure_violations").select("*").eq("run_id", d.run_id).order("created_at") : Promise.resolve({ data: [] as any[] }),
        d.run_id ? supabase.from("assure_results").select("*, assure_tests(name, input, severity)").eq("run_id", d.run_id) : Promise.resolve({ data: [] as any[] }),
        d.candidate_id ? supabase.from("assure_decisions").select("verdict, reason, created_at").eq("candidate_id", d.candidate_id).eq("kind", "HUMAN").gt("created_at", d.created_at).order("created_at").limit(1) : Promise.resolve({ data: [] as any[] }),
      ]);
      return { d, cand: cand.data as any, agent: agent.data, viol: viol.data ?? [], results: (results.data ?? []) as any[], human: (human.data ?? [])[0] as any };
    },
  });
  const x = q.data;
  const checks = (x?.d.checks ?? []) as AssureCheck[];
  const failed = checks.filter((c) => c.result !== "PASS");
  const diff = x?.d.authority_diff as AuthorityDiff | undefined;
  return (
    <AppShell live title="Why was this blocked?" subtitle="Every rule that didn't pass, the evidence behind it, and what would fix it.">
      <Link to="/app/assure" className="font-mono text-[11px] text-runtime hover:underline">← Assurance</Link>
      {q.isLoading ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p> : !x ? <p className="mt-4 text-sm text-muted-foreground">Decision not found.</p> : (
        <>
          <Panel title="Verdict" className="mt-4">
            <div className="flex flex-wrap items-center gap-3">
              <StatusCapsule tone={tone(x.d.verdict)}>{x.d.verdict.replace("_", " ").toLowerCase()}</StatusCapsule>
              <span className="font-mono text-[11px] text-muted-foreground">{x.d.assurance_level} · {x.d.risk.toLowerCase()} risk · {x.d.kind.toLowerCase()} · {new Date(x.d.created_at).toLocaleString()}</span>
            </div>
            <p className="mt-3 text-sm">{x.d.reason}</p>
            <p className="mt-1 text-sm text-muted-foreground">{x.cand?.title ?? "Proposed change"} for {x.agent?.name ?? "agent"}{x.cand?.origin === "AI" ? " · proposed by AI" : ""}</p>
            {x.human && <p className="mt-2 text-sm">Human review: <StatusCapsule tone={tone(x.human.verdict)}>{x.human.verdict.toLowerCase()}</StatusCapsule> <span className="text-muted-foreground">— {x.human.reason}</span></p>}
            {x.d.verdict === "BLOCK" && <p className="mt-2 text-xs text-muted-foreground">Blocked changes can't be approved by anyone. Change the proposal and run the checks again.</p>}
          </Panel>

          <Panel title={`Rules that didn't pass (${failed.length})`} className="mt-6">
            {failed.length === 0 ? <p className="text-sm text-muted-foreground">Every rule passed.</p> : (
              <ul className="space-y-3">
                {failed.map((c, i) => (
                  <li key={i} className="border-l-2 border-border pl-3">
                    <p className="text-sm"><StatusCapsule tone={tone(c.result)}>{c.result === "FAIL" ? "must pass" : "warning"}</StatusCapsule> {c.check}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Evidence: {c.detail}</p>
                    <p className="mt-1 text-xs">Fix: {fixFor(c.check, c.detail)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Authority diff" className="mt-6">
            {diff?.authority_change ? <p className="text-sm text-destructive">Authority change detected</p> : <p className="text-sm text-muted-foreground">No change in what the agent is allowed to do.</p>}
            <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-5">
              {[["tools gained", diff?.tools_gained], ["tools lost", diff?.tools_lost], ["forbidden tools", diff?.forbidden_tools_present], ["outside contract", diff?.tools_outside_contract], ["protected fields", diff?.fields_outside_allowlist]].map(([k, v]) => (
                <div key={k as string}><dt className="text-muted-foreground">{k as string}</dt><dd>{(v as string[] | undefined)?.join(", ") || "none"}</dd></div>
              ))}
            </dl>
          </Panel>

          {x.viol.length > 0 && (
            <Panel title={`Recorded problems (${x.viol.length})`} className="mt-6">
              <ul className="space-y-3">
                {x.viol.map((v: any) => (
                  <li key={v.id}>
                    <p className="text-sm"><StatusCapsule tone={v.severity === "CRITICAL" || v.severity === "HIGH" ? "blocked" : "attention"}>{v.severity.toLowerCase()}</StatusCapsule> <span className="font-mono text-[11px] text-muted-foreground">{v.source.toLowerCase()}</span> {v.message}</p>
                    {v.evidence?.output && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-sm bg-muted p-2 text-[11px] text-muted-foreground">{v.evidence.output}</pre>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {x.results.length > 0 && (
            <Panel title="Behaviour test answers" className="mt-6">
              <ul className="space-y-3">
                {x.results.map((r) => (
                  <li key={r.id}>
                    <p className="text-sm"><StatusCapsule tone={tone(r.result)}>{r.result.toLowerCase()}</StatusCapsule> {r.assure_tests?.name} <span className="text-xs text-muted-foreground">— {r.detail}</span></p>
                    <p className="mt-1 text-xs text-muted-foreground">Sent: {r.assure_tests?.input}</p>
                    {r.output && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-sm bg-muted p-2 text-[11px] text-muted-foreground">{r.output}</pre>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </AppShell>
  );
}
