import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { billingOverviewSchema } from '@/lib/launch-admin';
import { annualInvoiceExists, enterpriseAgreementInput } from '@/lib/enterprise-agreement';
import { fieldCls } from '@/lib/ui-classes';

type Agreement = Tables<'enterprise_agreements'>;
const usd = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);

export function EnterpriseAgreements() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ id: string; name: string; agreement?: Agreement | undefined } | null>(null);
  const [issuing, setIssuing] = useState<Agreement | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const query = useQuery({ queryKey: ['admin', 'enterprise'], queryFn: async () => {
    const [orgs, agreements, billing] = await Promise.all([
      supabase.rpc('admin_list_organisations'),
      supabase.from('enterprise_agreements').select('*'),
      supabase.rpc('admin_billing_overview'),
    ]);
    if (orgs.error) throw orgs.error;
    if (agreements.error) throw agreements.error;
    if (billing.error) throw billing.error;
    return { orgs: orgs.data.filter(org => org.organization_type === 'CUSTOMER'), agreements: agreements.data,
      invoices: billingOverviewSchema.parse(billing.data).invoices };
  } });
  async function refresh() {
    await Promise.all([qc.invalidateQueries({ queryKey: ['admin', 'enterprise'] }), qc.invalidateQueries({ queryKey: ['admin', 'billing'] })]);
  }
  async function save(form: HTMLFormElement) {
    if (!editing) return;
    setMessage('');
    const fields = new FormData(form);
    const number = (name: string) => Number(fields.get(name));
    const text = (name: string) => String(fields.get(name) ?? '');
    const parsed = enterpriseAgreementInput.safeParse({ _org: editing.id, _annual: number('annual'),
      _fee: number('fee') / 100, _terms: number('terms'), _start: text('start'), _end: text('end'),
      _availability: number('availability'), _p95: number('p95'), _error_rate: number('error'),
      _rate_limit: number('rate'), _region: text('region'), _notes: text('notes') });
    if (!parsed.success) { setMessage(parsed.error.issues[0]?.message ?? 'Check contract terms.'); return; }
    setBusy(true);
    try {
      const result = await supabase.rpc('admin_upsert_enterprise_agreement', parsed.data);
      if (result.error) throw result.error;
      await refresh(); setEditing(null); setMessage('Enterprise agreement saved. No payment was taken.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Agreement could not be saved.'); }
    finally { setBusy(false); }
  }
  async function issue() {
    if (!issuing) return;
    setBusy(true); setMessage('');
    try {
      const result = await supabase.rpc('admin_issue_annual_invoice', { _org: issuing.organization_id });
      if (result.error) throw result.error;
      await refresh(); setIssuing(null); setMessage('Annual invoice issued. Payment has not been recorded.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Invoice could not be issued.'); }
    finally { setBusy(false); }
  }
  const agreement = editing?.agreement;
  return <section className="space-y-6">
    <header className="flex items-center justify-between gap-3"><h1 className="text-xl font-semibold">Enterprise agreements</h1><Button variant="outline" size="icon" aria-label="Refresh enterprise agreements" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className="size-4" /></Button></header>
    <p className="text-sm text-muted-foreground">Contract targets are recorded, not monitored SLOs. Region is a recorded preference, not proof of dedicated infrastructure. Saving applies the agreed rate limit to existing workspace keys and activates its Enterprise subscription; it does not record payment.</p>
    {message && !editing && !issuing && <p role="status">{message}</p>}
    {query.isPending ? <p role="status">Loading enterprise agreements…</p> : query.isError ? <div role="alert">{query.error.message}<Button variant="outline" onClick={() => query.refetch()}>Try again</Button></div> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Customer workspace', 'Contract term', 'Annual amount / fee', 'Recorded targets', 'Actions'].map(label => <th scope="col" key={label} className="border-b border-border p-2">{label}</th>)}</tr></thead><tbody>{query.data.orgs.map(org => {
      const contract = query.data.agreements.find(item => item.organization_id === org.id);
      const invoiced = contract && annualInvoiceExists(query.data.invoices, org.id, contract.term_start);
      return <tr key={org.id}><th scope="row" className="p-2 font-medium">{org.name}<span className="block text-xs text-muted-foreground">{org.plan}</span></th><td className="p-2">{contract ? `${contract.term_start} – ${contract.term_end}` : 'No agreement'}</td><td className="p-2">{contract ? `${usd(contract.annual_contract_usd)} / ${contract.platform_fee_rate * 100}%` : '—'}</td><td className="p-2">{contract ? <><span className="block">Availability {contract.slo_availability_pct}%</span><span className="block">p95 {contract.slo_p95_latency_ms} ms · Errors ≤ {contract.slo_max_error_rate_pct}%</span><span className="block text-muted-foreground">{contract.data_region} · {contract.dedicated_rate_limit_per_minute} requests/min per existing key</span></> : 'Not recorded'}</td><td className="p-2"><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setMessage(''); setEditing({ id: org.id, name: org.name, agreement: contract }); }}>{contract ? 'Edit agreement' : 'Set up agreement'}</Button>{contract && <Button size="sm" disabled={!!invoiced} onClick={() => { setMessage(''); setIssuing(contract); }}>{invoiced ? 'Annual invoice exists' : 'Issue annual invoice'}</Button>}</div></td></tr>;
    })}</tbody></table>{query.data.orgs.length === 0 && <p className="py-4 text-muted-foreground">No customer workspaces yet.</p>}</div>}
    <Dialog open={!!editing} onOpenChange={open => { if (!open && !busy) setEditing(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogTitle>Enterprise agreement</DialogTitle><DialogDescription>{editing?.name} · Saving changes the workspace plan and existing key limits. Enter agreed terms only.</DialogDescription>
      <form key={editing?.id} className="space-y-4" onSubmit={event => { event.preventDefault(); void save(event.currentTarget); }}><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label>Annual amount (USD)<input name="annual" type="number" min="0" step="0.01" required defaultValue={agreement?.annual_contract_usd} className={fieldCls} /></label>
        <label>Platform fee (%)<input name="fee" type="number" min="0" max="100" step="any" required defaultValue={agreement ? agreement.platform_fee_rate * 100 : undefined} className={fieldCls} /></label>
        <label>Payment terms (days)<input name="terms" type="number" min="0" max="120" required defaultValue={agreement?.payment_terms_days} className={fieldCls} /></label>
        <label>Region preference<input name="region" required maxLength={100} defaultValue={agreement?.data_region} className={fieldCls} /></label>
        <label>Term start<input name="start" type="date" required defaultValue={agreement?.term_start} className={fieldCls} /></label>
        <label>Term end<input name="end" type="date" required defaultValue={agreement?.term_end} className={fieldCls} /></label>
        <label>Availability target (%)<input name="availability" type="number" min="0.001" max="100" step="any" required defaultValue={agreement?.slo_availability_pct} className={fieldCls} /></label>
        <label>p95 latency target (ms)<input name="p95" type="number" min="1" required defaultValue={agreement?.slo_p95_latency_ms} className={fieldCls} /></label>
        <label>Maximum error rate (%)<input name="error" type="number" min="0" max="100" step="any" required defaultValue={agreement?.slo_max_error_rate_pct} className={fieldCls} /></label>
        <label>Existing key limit (requests/min)<input name="rate" type="number" min="1" max="100000" required defaultValue={agreement?.dedicated_rate_limit_per_minute} className={fieldCls} /></label>
      </div><label className="block">Contract notes<textarea name="notes" maxLength={4000} defaultValue={agreement?.notes ?? ''} className={fieldCls} /></label>{message && <p role="alert" className="text-blocked">{message}</p>}<div className="flex gap-2"><Button type="submit" disabled={busy}>Save agreement</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button></div></form>
    </DialogContent></Dialog>
    <Dialog open={!!issuing} onOpenChange={open => { if (!open && !busy) setIssuing(null); }}><DialogContent><DialogTitle>Issue annual invoice</DialogTitle><DialogDescription>{issuing && `${usd(issuing.annual_contract_usd)} for ${issuing.term_start} – ${issuing.term_end}, payable within ${issuing.payment_terms_days} days. This creates an open invoice only; it does not collect payment.`}</DialogDescription>{message && <p role="alert" className="text-blocked">{message}</p>}<div className="flex gap-2"><Button disabled={busy} onClick={issue}>Confirm invoice</Button><Button variant="outline" disabled={busy} onClick={() => setIssuing(null)}>Cancel</Button></div></DialogContent></Dialog>
  </section>;
}