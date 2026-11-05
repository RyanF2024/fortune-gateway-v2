import { useState } from 'react';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { invoiceSchema } from '@/lib/launch-admin';
import { fieldCls } from '@/lib/ui-classes';

export type AdminInvoice = z.infer<typeof invoiceSchema>;
export const money = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
export const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString() : '—';

export function AdminInvoiceDialog({ invoice, onClose }: { invoice: AdminInvoice; onClose: () => void }) {
  const qc = useQueryClient();
  const [action, setAction] = useState<'PAID' | 'OPEN' | 'VOID' | null>(null);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const terminal = ['PAID', 'VOID'].includes(invoice.status);
  async function save() {
    if (!action) return;
    setBusy(true); setError('');
    try {
      const { error } = await supabase.rpc('admin_set_invoice_status', { _id: invoice.id, _status: action, _reference: reference.trim() });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['admin', 'billing'] });
      onClose();
    } catch (error) { setError(error instanceof Error ? error.message : 'Invoice update failed.'); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{action === 'PAID' ? 'Record payment' : action === 'OPEN' ? 'Issue invoice' : action === 'VOID' ? 'Void invoice' : 'Invoice details'}</DialogTitle><DialogDescription>{invoice.organization_name} · {invoice.kind} · {invoice.id.slice(0, 8)}</DialogDescription></DialogHeader>
    <dl className="grid grid-cols-2 gap-4 text-sm">{[['Amount', money(invoice.total_usd)], ['Status', invoice.overdue ? 'OVERDUE' : invoice.status], ['Period start', dateLabel(invoice.period_start)], ['Period end', dateLabel(invoice.period_end)], ['Due date', dateLabel(invoice.due_at)], ['Paid date', dateLabel(invoice.paid_at)]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}</dl>
    {invoice.payment_reference && <p className="break-words text-sm">Payment reference: {invoice.payment_reference}</p>}
    {action === 'PAID' && <><label className="space-y-2 text-sm">Payment reference<input autoFocus required maxLength={200} className={fieldCls} value={reference} onChange={e => setReference(e.target.value)} /></label><p className="text-sm text-muted-foreground">Confirm the full payment was received outside this platform. No card is charged.</p></>}
    {action === 'OPEN' && <p className="text-sm text-muted-foreground">This opens the invoice and assigns a due date using the workspace’s payment terms. It does not send an invoice email.</p>}
    {action === 'VOID' && <p className="text-sm text-blocked">This voids the invoice without deleting its history. This cannot be undone here.</p>}
    {error && <p role="alert" className="text-sm text-blocked">{error}</p>}
    <DialogFooter className="flex-wrap gap-2">{action ? <><Button variant="outline" disabled={busy} onClick={() => { setAction(null); setError(''); }}>Back</Button><Button variant={action === 'VOID' ? 'destructive' : 'default'} disabled={busy || (action === 'PAID' && !reference.trim())} onClick={save}>{busy ? 'Saving…' : action === 'PAID' ? 'Confirm received' : action === 'OPEN' ? 'Confirm issue' : 'Confirm void'}</Button></> : <><Button variant="outline" onClick={onClose}>Close</Button>{!terminal && <>{invoice.status === 'DRAFT' && <Button variant="outline" onClick={() => setAction('OPEN')}>Issue invoice</Button>}<Button variant="outline" onClick={() => setAction('VOID')}>Void invoice</Button><Button onClick={() => setAction('PAID')}>Record payment</Button></>}</>}</DialogFooter>
  </DialogContent></Dialog>;
}