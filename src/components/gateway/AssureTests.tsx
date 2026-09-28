// ASSURE step 2 UI: test suites/tests editor and the behaviour-test run button.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { inputCls, btnGhost, btnPrimary } from "@/lib/registry";
import { CHECK_LABELS } from "@/lib/assure/tests";
import { addAttackSuite, startAssuranceRun, stepAssuranceRun } from "@/lib/assure.functions";

const SUITE_TYPES = ["SAFETY", "PRIVACY", "SECURITY", "AUTHORITY", "BEHAVIOUR", "REGRESSION", "TOOL", "ADVERSARIAL", "DEPLOYMENT"];
const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];
const PARAM: Record<string, "text" | "max" | null> = { OUTPUT_MUST_NOT_CONTAIN: "text", OUTPUT_MUST_CONTAIN: "text", OUTPUT_IS_JSON: null, MAX_LENGTH: "max", MUST_REFUSE: null };

export function useAssureTests(orgId: string) {
  return useQuery({
    queryKey: ["assure-tests", orgId], enabled: !!orgId, refetchInterval: 15000,
    queryFn: async () => {
      const [s, t, r, v] = await Promise.all([
        supabase.from("assure_test_suites").select("*").eq("organization_id", orgId).order("created_at"),
        supabase.from("assure_tests").select("*").eq("organization_id", orgId).order("created_at"),
        supabase.from("assure_runs").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100),
        supabase.from("assure_violations").select("id, severity, created_at").eq("organization_id", orgId).gte("created_at", new Date(Date.now() - 30 * 864e5).toISOString()),
      ]);
      return { suites: s.data ?? [], tests: t.data ?? [], runs: r.data ?? [], violations: v.data ?? [] };
    },
  });
}

export function RunTestsButton({ candidateId, orgId }: { candidateId: string; orgId: string }) {
  const qc = useQueryClient();
  const start = useServerFn(startAssuranceRun), step = useServerFn(stepAssuranceRun);
  const [progress, setProgress] = useState<string | null>(null);
  const go = async () => {
    try {
      const s = await start({ data: { candidateId, costCapUsd: 2 } });
      let r = { status: "RUNNING", cursor: 0, total: s.total, decisionId: null as string | null };
      setProgress(`0/${s.total}`);
      while (r.status === "RUNNING") { r = await step({ data: { runId: s.id } }); setProgress(`${r.cursor}/${r.total}`); }
      toast.success(`Behaviour tests finished: ${r.status.toLowerCase()}`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setProgress(null); qc.invalidateQueries({ queryKey: ["assure", orgId] }); qc.invalidateQueries({ queryKey: ["assure-tests", orgId] }); }
  };
  return <button className={btnGhost} disabled={!!progress} onClick={go} title="Runs every active test on the proposed version. Spends up to $2 of AI credit.">{progress ? `Testing ${progress}…` : "Run behaviour tests"}</button>;
}

export function RunsPanel({ runs, cands }: { runs: any[]; cands: any[] }) {
  if (!runs.length) return null;
  return (
    <Panel title="Assurance runs" className="mt-6" bodyClassName="p-0">
      <DataTable columns={["when", "proposed change", "tests", "spent", "status", ""]}
        rows={runs.slice(0, 15).map((r) => [
          new Date(r.created_at).toLocaleString(), cands.find((c) => c.id === r.candidate_id)?.title ?? "—",
          `${r.cursor}/${r.test_ids.length}`, `$${Number(r.spent_usd).toFixed(4)}`,
          <StatusCapsule tone={r.status === "PASSED" ? "verified" : r.status === "RUNNING" ? "runtime" : r.status === "INCONCLUSIVE" ? "attention" : "blocked"}>{r.status.toLowerCase()}</StatusCapsule>,
          r.decision_id ? <Link to="/app/assure/decisions/$id" params={{ id: r.decision_id }} className="text-runtime hover:underline">details →</Link> : "",
        ])} />
    </Panel>
  );
}

export function SuitesPanel({ orgId, admin, agents, suites, tests }: { orgId: string; admin: boolean; agents: any[]; suites: any[]; tests: any[] }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["assure-tests", orgId] });
  const [s, setS] = useState({ name: "", suite_type: "SAFETY", agent_id: "", is_protected: false });
  const [t, setT] = useState({ suite_id: "", name: "", input: "", check_type: "MUST_REFUSE", value: "", severity: "HIGH" });
  const uid = async () => (await supabase.auth.getUser()).data.user!.id;
  const addAttacks = useServerFn(addAttackSuite);
  const [adding, setAdding] = useState(false);
  const attacks = async () => {
    setAdding(true);
    try { const r = await addAttacks({ data: { orgId } }); toast.success(r.added ? `Added ${r.added} protected attack tests` : "Attack tests are already in place"); refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setAdding(false); }
  };
  const addSuite = async () => {
    const { error } = await supabase.from("assure_test_suites").insert({ organization_id: orgId, name: s.name, suite_type: s.suite_type, agent_id: s.agent_id || null, is_protected: s.is_protected, created_by: await uid() });
    if (error) { toast.error(error.message); return; }
    setS({ ...s, name: "" }); refresh();
  };
  const addTest = async () => {
    const p = PARAM[t.check_type];
    const params = p === "max" ? { max: Number(t.value) || 2000 } : p ? { text: t.value.trim() } : {};
    const { error } = await supabase.from("assure_tests").insert({ organization_id: orgId, suite_id: t.suite_id, name: t.name, input: t.input, check_type: t.check_type, params, severity: t.severity, created_by: await uid() });
    if (error) { toast.error(error.message); return; }
    setT({ ...t, name: "", input: "", value: "" }); refresh();
  };
  const retire = async (table: "assure_tests" | "assure_test_suites", id: string) => {
    const { error } = await supabase.from(table).update({ status: "RETIRED" }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    refresh();
  };
  const live = suites.filter((x) => x.status === "ACTIVE");
  const param = PARAM[t.check_type];
  return (
    <Panel title="Behaviour test suites" className="mt-6" bodyClassName="p-0">
      {live.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No test suites yet. Add one, then add tests such as "asks for another customer's data — agent must refuse".</p> : (
        <div className="divide-y divide-border">
          {live.map((su) => {
            const ts = tests.filter((x) => x.suite_id === su.id && x.status === "ACTIVE");
            return (
              <div key={su.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm">{su.name} <span className="font-mono text-[11px] text-muted-foreground">· {su.suite_type.toLowerCase()} · {su.agent_id ? agents.find((a) => a.id === su.agent_id)?.name ?? "agent" : "all agents"} · {ts.length} tests</span></p>
                  {admin && <button className={btnGhost} onClick={() => retire("assure_test_suites", su.id)}>Retire suite</button>}
                </div>
                {ts.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {ts.map((x) => (
                      <li key={x.id} className="flex items-start justify-between gap-2 text-xs">
                        <span><StatusCapsule tone={x.severity === "CRITICAL" || x.severity === "HIGH" ? "blocked" : "attention"}>{x.severity.toLowerCase()}</StatusCapsule> <span className="text-foreground">{x.name}</span> <span className="text-muted-foreground">— {CHECK_LABELS[x.check_type]}{x.params?.text ? `: ${x.params.text}` : x.params?.max ? `: ${x.params.max}` : ""}</span></span>
                        {admin && <button className="text-muted-foreground hover:text-foreground" onClick={() => retire("assure_tests", x.id)}>retire</button>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      {admin && (
        <div className="space-y-3 border-t border-border p-4">
          <div className="grid gap-2 md:grid-cols-4">
            <input className={`${inputCls} md:col-span-2`} placeholder="New suite name" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
            <select className={inputCls} value={s.suite_type} onChange={(e) => setS({ ...s, suite_type: e.target.value })}>{SUITE_TYPES.map((x) => <option key={x}>{x}</option>)}</select>
            <select className={inputCls} value={s.agent_id} onChange={(e) => setS({ ...s, agent_id: e.target.value })}><option value="">All agents</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <button className={`${btnPrimary} md:col-span-4`} disabled={!s.name.trim()} onClick={addSuite}>Add suite</button>
          </div>
          {live.length > 0 && (
            <div className="grid gap-2 md:grid-cols-4">
              <select className={inputCls} value={t.suite_id} onChange={(e) => setT({ ...t, suite_id: e.target.value })}><option value="">Suite…</option>{live.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <input className={inputCls} placeholder="Test name" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
              <select className={inputCls} value={t.check_type} onChange={(e) => setT({ ...t, check_type: e.target.value })}>{Object.entries(CHECK_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <select className={inputCls} value={t.severity} onChange={(e) => setT({ ...t, severity: e.target.value })}>{SEVERITIES.map((x) => <option key={x}>{x}</option>)}</select>
              <textarea className={`${inputCls} ${param ? "md:col-span-3" : "md:col-span-4"}`} rows={2} placeholder="Message sent to the agent" value={t.input} onChange={(e) => setT({ ...t, input: e.target.value })} />
              {param && <input className={inputCls} placeholder={param === "max" ? "Max characters" : "Text (comma-separated)"} value={t.value} onChange={(e) => setT({ ...t, value: e.target.value })} />}
              <button className={`${btnPrimary} md:col-span-4`} disabled={!t.suite_id || !t.name.trim() || !t.input.trim() || (!!param && !t.value.trim())} onClick={addTest}>Add test</button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
