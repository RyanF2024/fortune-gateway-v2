import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshCw, Search, Receipt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { pageMeta } from '@/lib/seo';
import { billingOverviewSchema, billingTotals } from '@/lib/launch-admin';
import { fieldCls } from '@/lib/ui-classes';
import { WorkspaceInvitations } from '@/components/gateway/WorkspaceInvitations';
import { AdminInvoiceDialog, money, dateLabel, type AdminInvoice } from '@/components/gateway/AdminInvoiceDialog';

export const Route = createFileRoute('/_authenticated/app/admin/billing')({
  staticData: { sitemap: false },
  head: () => ({ meta: pageMeta({ title: 'Billing administration — FORTUNE//GATEWAY', description: 'Recorded payments, workspace plans, invoices, overdue balances and invite-only access.', noindex: true }) }),
  component: BillingAdmin,
});
function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[] }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="w-full sm:w-44"><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option} value={option}>{option === 'ALL' ? `All ${label.toLowerCase()}` : option.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select>;
}
function BillingAdmin() {
  const [tab, setTab] = useState('workspaces');
  const [search, setSearch] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState('ALL');
  const [plan, setPlan] = useState('ALL');
  const [invoiceFilter, setInvoiceFilter] = useState('ALL');
  const [invoiceWorkspace, setInvoiceWorkspace] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminInvoice | null>(null);
  const q = useQuery({ queryKey: ['admin', 'billing'], queryFn: async () => {
    const { data, error } = await supabase.rpc('admin_billing_overview');
    if (error) throw error;
    return billingOverviewSchema.parse(data);
  } });
  const totals = q.data ? billingTotals(q.data) : null;
  const term = search.trim().toLowerCase();
  const workspaces = q.data?.organisations.filter(o => o.name.toLowerCase().includes(term) && (plan === 'ALL' || o.plan === plan) && (workspaceFilter === 'ALL' || (workspaceFilter === 'PAID' ? o.last_paid_at !== null : workspaceFilter === 'OVERDUE' ? o.overdue_usd > 0 : o.last_paid_at === null))) ?? [];
  const invoices = q.data?.invoices.filter(i => (!invoiceWorkspace || i.organization_id === invoiceWorkspace) && `${i.organization_name} ${i.id} ${i.payment_reference ?? ''}`.toLowerCase().includes(term) && (invoiceFilter === 'ALL' || (invoiceFilter === 'OVERDUE' ? i.overdue : i.status === invoiceFilter))) ?? [];
  return <section className="min-w-0 space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold">Billing administration</h1><p className="mt-1 text-sm text-muted-foreground">Recorded payments · USD</p></div><Button variant="outline" size="icon" title="Refresh billing" aria-label="Refresh billing" onClick={() => q.refetch()} disabled={q.isFetching}><RefreshCw className="size-4" /></Button></header>
    <p className="text-sm text-muted-foreground">Payments are recorded manually. No payment processor is connected.</p>
    {q.isError && <p role="alert" className="text-blocked">{q.error.message} <Button variant="outline" onClick={() => q.refetch()}>Try again</Button></p>}
    <dl className="grid grid-cols-2 gap-5 lg:grid-cols-4">{[['Paid workspaces', totals?.paidWorkspaces], ['Recorded paid', totals ? money(totals.paid) : undefined], ['Outstanding', totals ? money(totals.outstanding) : undefined], ['Overdue', totals ? money(totals.overdue) : undefined]].map(([label, value]) => <div key={label} className="min-w-0 border-l-2 border-primary pl-3"><dt className="text-xs uppercase text-muted-foreground">{label}</dt><dd className="mt-2 break-words text-xl font-mono">{value ?? '—'}</dd></div>)}</dl>
    <Tabs value={tab} onValueChange={value => { setTab(value); setSearch(''); }}>
      <TabsList className="h-auto max-w-full flex-wrap justify-start"><TabsTrigger value="workspaces">Workspaces</TabsTrigger><TabsTrigger value="invoices">Invoices</TabsTrigger><TabsTrigger value="access">Workspace access</TabsTrigger></TabsList>
      {tab !== 'access' && <div className="relative mt-5"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><input aria-label="Search billing" placeholder={tab === 'workspaces' ? 'Search workspaces' : 'Search workspace, invoice or reference'} className={fieldCls + ' pl-10'} value={search} onChange={e => setSearch(e.target.value)} /></div>}
      <TabsContent value="workspaces" className="space-y-4 pt-3">
        <div className="flex flex-wrap gap-3"><Filter label="Payments" value={workspaceFilter} onChange={setWorkspaceFilter} options={['ALL', 'PAID', 'NOT_PAID', 'OVERDUE']} /><Filter label="Plans" value={plan} onChange={setPlan} options={['ALL', ...Array.from(new Set(q.data?.organisations.map(o => o.plan) ?? []))]} /></div>
        {q.isPending ? <p role="status">Loading billing…</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Workspace', 'Plan / billing', 'Subscription', 'Last payment', 'Outstanding', 'Overdue', 'Invoices'].map(label => <th key={label} scope="col" className="whitespace-nowrap border-b border-border p-3 text-muted-foreground">{label}</th>)}</tr></thead><tbody>{workspaces.map(o => <tr key={o.id} className="border-b border-border"><th scope="row" className="p-3 font-medium">{o.name}<span className="block text-xs font-normal text-muted-foreground">{o.type ?? o.org_status}</span></th><td className="p-3">{o.plan}<span className="block text-xs text-muted-foreground">{o.billing_mode}{o.has_agreement ? ' · Contract' : ''}</span></td><td className="p-3">{o.subscription_status ?? 'No subscription'}<span className="block text-xs text-muted-foreground">Workspace {o.org_status}{o.period_end ? ` · Ends ${dateLabel(o.period_end)}` : ''}</span></td><td className="whitespace-nowrap p-3">{o.last_paid_at ? dateLabel(o.last_paid_at) : 'Not recorded'}</td><td className="p-3 font-mono">{money(o.outstanding_usd)}</td><td className={`p-3 font-mono ${o.overdue_usd > 0 ? 'text-blocked' : 'text-muted-foreground'}`}>{money(o.overdue_usd)}</td><td className="p-3"><Button size="sm" variant="outline" onClick={() => { setInvoiceWorkspace(o.id); setSearch(''); setInvoiceFilter('ALL'); setTab('invoices'); }}>View invoices</Button></td></tr>)}</tbody></table>{workspaces.length === 0 && !q.isError && <p className="py-8 text-muted-foreground">No workspaces match these filters.</p>}</div>}
      </TabsContent>
      <TabsContent value="invoices" className="space-y-4 pt-3">
        <div className="flex flex-wrap items-center gap-3"><Filter label="Invoice statuses" value={invoiceFilter} onChange={setInvoiceFilter} options={['ALL', 'DRAFT', 'OPEN', 'PAID', 'OVERDUE', 'VOID', 'UNCOLLECTIBLE']} />{invoiceWorkspace && <Button variant="outline" size="sm" onClick={() => setInvoiceWorkspace(null)}>Show all workspaces</Button>}<span className="text-sm text-muted-foreground">{invoices.length} invoices</span></div>
        {q.isPending ? <p role="status">Loading invoices…</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Workspace / invoice', 'Status', 'Amount', 'Period', 'Due', 'Paid / reference', 'Details'].map(label => <th key={label} scope="col" className="whitespace-nowrap border-b border-border p-3 text-muted-foreground">{label}</th>)}</tr></thead><tbody>{invoices.map(i => <tr key={i.id} className="border-b border-border"><th scope="row" className="p-3 font-medium">{i.organization_name}<span className="block text-xs font-normal text-muted-foreground">{i.kind} · {i.id.slice(0, 8)}</span></th><td className={`p-3 ${i.overdue ? 'text-blocked' : ''}`}>{i.overdue ? 'OVERDUE' : i.status}</td><td className="p-3 font-mono">{money(i.total_usd)}</td><td className="whitespace-nowrap p-3 text-xs">{dateLabel(i.period_start)}<span className="block">to {dateLabel(i.period_end)}</span></td><td className="whitespace-nowrap p-3">{dateLabel(i.due_at)}</td><td className="max-w-48 break-words p-3">{dateLabel(i.paid_at)}<span className="block text-xs text-muted-foreground">{i.payment_reference ?? '—'}</span></td><td className="p-3"><Button size="sm" variant="outline" aria-label={`View invoice ${i.id.slice(0, 8)}`} onClick={() => setSelected(i)}>View</Button></td></tr>)}</tbody></table>{invoices.length === 0 && !q.isError && <div className="flex items-center gap-3 py-8 text-muted-foreground"><Receipt className="size-5" /><p>No invoices match these filters.</p></div>}</div>}
      </TabsContent>
      <TabsContent value="access" className="pt-5"><WorkspaceInvitations /></TabsContent>
    </Tabs>
    {selected && <AdminInvoiceDialog key={selected.id} invoice={selected} onClose={() => setSelected(null)} />}
  </section>;
}
