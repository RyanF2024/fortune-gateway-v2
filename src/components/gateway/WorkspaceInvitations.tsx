import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { RefreshCw, Send, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { invitePartner } from '@/lib/partner.functions';
import { invitationRoles, invitationState } from '@/lib/partner-invitation';
import { billingOverviewSchema } from '@/lib/launch-admin';
import { fieldCls } from '@/lib/ui-classes';

export function WorkspaceInvitations() {
  const invite = useServerFn(invitePartner);
  const [email, setEmail] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [destination, setDestination] = useState('NEW');
  const [role, setRole] = useState<typeof invitationRoles[number]>('ORG_OWNER');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [revoke, setRevoke] = useState<{ id: string; email: string } | null>(null);
  const q = useQuery({ queryKey: ['admin', 'partners'], queryFn: async () => {
    const { data, error } = await supabase.rpc('admin_partner_progress');
    if (error) throw error;
    return data ?? [];
  } });
  const workspaces = useQuery({ queryKey: ['admin', 'billing'], queryFn: async () => {
    const { data, error } = await supabase.rpc('admin_billing_overview');
    if (error) throw error;
    return billingOverviewSchema.parse(data);
  } });
  return <section className="space-y-5">
    <header className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Invite-only workspace access</h2><Button variant="outline" size="icon" title="Refresh invitations" aria-label="Refresh invitations" disabled={q.isFetching} onClick={() => q.refetch()}><RefreshCw className="size-4" /></Button></header>
    <form className="grid gap-4 md:grid-cols-2" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setMessage(''); setFailed(false);
      try {
        const result = await invite({ data: { email, workspace: destination === 'NEW' ? workspace : undefined, organizationId: destination === 'NEW' ? undefined : destination, role } });
        setFailed(!result.sent);
        setMessage(result.sent ? 'Invitation email sent.' : `Invitation saved, but email delivery failed: ${result.message}. Invitation link: ${result.url}`);
        if (result.sent) { setEmail(''); setWorkspace(''); }
        await q.refetch();
      } catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : 'Invitation failed.'); }
      finally { setBusy(false); }
    }}>
      <label className="space-y-2 text-sm">Invited email<input type="email" required maxLength={255} className={fieldCls} value={email} onChange={e => setEmail(e.target.value)} /></label>
      <div className="space-y-2 text-sm"><span>Workspace</span><Select value={destination} onValueChange={setDestination}><SelectTrigger aria-label="Invitation workspace"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NEW">Create a new workspace on acceptance</SelectItem>{workspaces.data?.organisations.map(o => <SelectItem value={o.id} key={o.id}>{o.name}</SelectItem>)}</SelectContent></Select></div>
      {destination === 'NEW' && <label className="space-y-2 text-sm">New workspace name<input required minLength={2} maxLength={80} className={fieldCls} value={workspace} onChange={e => setWorkspace(e.target.value)} /></label>}
      <div className="space-y-2 text-sm"><span>Workspace role</span><Select value={role} onValueChange={value => { const selected = invitationRoles.find(r => r === value); if (selected) setRole(selected); }}><SelectTrigger aria-label="Invitation role"><SelectValue /></SelectTrigger><SelectContent>{invitationRoles.map(r => <SelectItem key={r} value={r}>{r.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select></div>
      <div className="md:col-span-2"><Button type="submit" disabled={busy}><Send className="size-4" />{busy ? 'Sending…' : 'Send invitation'}</Button></div>
    </form>
    {workspaces.isError && <p role="alert" className="text-blocked">Existing workspaces could not be loaded. <Button size="sm" variant="outline" onClick={() => workspaces.refetch()}>Try again</Button></p>}
    {message && <p role={failed ? 'alert' : 'status'} className="break-words text-sm">{message}</p>}
    {q.isPending ? <p role="status">Loading invitations…</p> : q.isError ? <p role="alert">{q.error.message} <Button variant="outline" onClick={() => q.refetch()}>Try again</Button></p> : <div className="space-y-4">
      {q.data.length === 0 && <div className="flex items-center gap-3 py-8 text-muted-foreground"><UserPlus className="size-5" /><p>No invitations yet.</p></div>}
      {q.data.map(p => { const status = invitationState(p.status, p.expires_at); return <article key={p.invitation_id} className="border-t border-border py-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-all font-medium">{p.email}</h3><p className="text-sm text-muted-foreground">{p.organization_name ?? 'New workspace on acceptance'} · {status} · Expires {new Date(p.expires_at).toLocaleDateString()}</p></div>{status === 'PENDING' && <Button variant="outline" size="sm" disabled={busy} onClick={() => setRevoke({ id: p.invitation_id, email: p.email })}>Revoke invitation</Button>}</div>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-3 text-sm">{[['Agent versions', p.agent_versions], ['ASSURE approvals', p.assure_approved], ['ACCEPT approvals', p.accept_approved], ['Completed runs', p.completed_runs]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-mono">{value}</dd></div>)}</dl>
      </article>; })}
    </div>}
    <Dialog open={revoke !== null} onOpenChange={open => { if (!open && !busy) setRevoke(null); }}><DialogContent><DialogHeader><DialogTitle>Revoke invitation?</DialogTitle><DialogDescription>{revoke?.email} will no longer be able to accept this invitation. Existing membership is not removed.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" disabled={busy} onClick={() => setRevoke(null)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={async () => {
      if (!revoke) return;
      setBusy(true); setMessage('');
      try { const { error } = await supabase.rpc('admin_revoke_invitation', { _id: revoke.id }); if (error) throw error; setRevoke(null); setFailed(false); setMessage('Invitation revoked.'); await q.refetch(); }
      catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : 'Revocation failed.'); }
      finally { setBusy(false); }
    }}>{busy ? 'Revoking…' : 'Revoke invitation'}</Button></DialogFooter></DialogContent></Dialog>
  </section>;
}