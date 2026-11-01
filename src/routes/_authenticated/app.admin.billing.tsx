import { createFileRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { pageMeta } from '@/lib/seo';
import { billingOverviewSchema, billingTotals } from '@/lib/launch-admin';
import { fieldCls } from '@/lib/ui-classes';

export const Route = createFileRoute('/_authenticated/app/admin/billing')({
  staticData: { sitemap: false },
  head: () => ({ meta: pageMeta({title:'Billing administration — FORTUNE//GATEWAY',description:'Recorded payments, active workspace plans, invoices and overdue balances.',noindex:true}) }),
  component: BillingAdmin,
});
const usd = (n:number) => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
function BillingAdmin() {
  const qc = useQueryClient();
  const [filter,setFilter] = useState('ALL');
  const [editing,setEditing] = useState<string|null>(null);
  const [reference,setReference] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const q = useQuery({queryKey:['admin','billing'],queryFn:async()=>{
    const {data,error} = await supabase.rpc('admin_billing_overview');
    if(error) throw error;
    return billingOverviewSchema.parse(data);
  }});
  async function update(id:string,status:'PAID'|'OPEN'|'VOID') {
    setBusy(true);setError('');
    const {error} = await supabase.rpc('admin_set_invoice_status',{_id:id,_status:status,_reference:reference});
    if(error) setError(error.message); else {setEditing(null);setReference('');await qc.invalidateQueries({queryKey:['admin','billing']});}
    setBusy(false);
  }
  if(q.isPending) return <p role="status">Loading billing…</p>;
  if(q.isError) return <div role="alert">{q.error.message}<Button onClick={()=>q.refetch()}>Try again</Button></div>;
  const totals=billingTotals(q.data);
  return <section className="space-y-6">
    <header className="flex items-center justify-between gap-3"><h1 className="text-xl font-semibold">Billing administration</h1><Button variant="outline" size="icon" aria-label="Refresh billing" onClick={()=>q.refetch()} disabled={q.isFetching}><RefreshCw className="size-4"/></Button></header>
    <p className="text-sm text-muted-foreground">Payments are administrator-recorded. No payment processor is connected.</p>
    <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[['Paid workspaces',totals.paidWorkspaces],['Recorded paid',usd(totals.paid)],['Outstanding',usd(totals.outstanding)],['Overdue',usd(totals.overdue)]].map(([k,v])=><div key={k} className="border-l-2 border-primary pl-3"><dt className="mono-label">{k}</dt><dd className="mt-2 text-xl">{v}</dd></div>)}</dl>
    <h2 className="font-semibold">Workspaces</h2>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Workspace','Plan','Subscription','Last paid','Outstanding','Overdue'].map(t=><th key={t} scope="col" className="border-b border-border p-2">{t}</th>)}</tr></thead><tbody>{q.data.organisations.map(o=><tr key={o.id}><th scope="row" className="p-2 font-medium">{o.name}</th><td className="p-2">{o.plan}</td><td className="p-2">{o.subscription_status??'No subscription'} / {o.org_status}</td><td className="p-2">{o.last_paid_at?new Date(o.last_paid_at).toLocaleDateString():'Not recorded'}</td><td className="p-2">{usd(o.outstanding_usd)}</td><td className="p-2 text-blocked">{usd(o.overdue_usd)}</td></tr>)}</tbody></table></div>
    <div className="flex items-center justify-between"><h2 className="font-semibold">Invoices</h2><select aria-label="Invoice status" className={fieldCls+' max-w-40'} value={filter} onChange={e=>setFilter(e.target.value)}>{['ALL','DRAFT','OPEN','PAID','OVERDUE','VOID'].map(s=><option key={s}>{s}</option>)}</select></div>
    {error&&<p role="alert" className="text-blocked">{error}</p>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Workspace / invoice','Status','Amount','Due','Payment reference','Actions'].map(t=><th key={t} scope="col" className="border-b border-border p-2">{t}</th>)}</tr></thead><tbody>{q.data.invoices.filter(i=>filter==='ALL'||(filter==='OVERDUE'?i.overdue:i.status===filter)).map(i=><tr key={i.id}><th scope="row" className="p-2 font-medium">{i.organization_name}<span className="block text-xs text-muted-foreground">{i.kind} · {i.id.slice(0,8)}</span></th><td className="p-2">{i.overdue?'OVERDUE':i.status}</td><td className="p-2">{usd(i.total_usd)}</td><td className="p-2">{i.due_at?new Date(i.due_at).toLocaleDateString():'—'}</td><td className="p-2">{i.payment_reference??'—'}</td><td className="p-2">{!['PAID','VOID'].includes(i.status)&&<div className="flex flex-wrap gap-2">{i.status==='DRAFT'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>update(i.id,'OPEN')}>Issue invoice</Button>}<Button size="sm" disabled={busy} onClick={()=>{setEditing(i.id);setReference('');}}>Record payment</Button></div>}</td></tr>)}</tbody></table>{q.data.invoices.length===0&&<p className="py-4 text-muted-foreground">No invoices recorded.</p>}</div>
    {editing&&<div role="dialog" aria-modal="true" aria-label="Record invoice payment" className="fixed inset-0 z-50 flex items-center justify-center bg-void/90 p-4"><div className="w-full max-w-md border border-border bg-background p-6 space-y-4"><h2 className="text-lg font-semibold">Record payment</h2><label className="block">Payment reference<input className={fieldCls} value={reference} onChange={e=>setReference(e.target.value)} maxLength={200}/></label><p className="text-sm text-muted-foreground">Confirm payment was received outside this platform. This does not charge a card.</p><div className="flex gap-2"><Button disabled={busy||!reference.trim()} onClick={()=>update(editing,'PAID')}>Confirm received</Button><Button variant="outline" onClick={()=>setEditing(null)} disabled={busy}>Cancel</Button></div></div></div>}
  </section>;
}