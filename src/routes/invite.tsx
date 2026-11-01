import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { pageMeta } from '@/lib/seo';
import { fieldCls } from '@/lib/ui-classes';
import { invitationIdSchema } from '@/lib/invitation-access';

export const Route = createFileRoute('/invite')({
  staticData: { sitemap: false },
  head: () => ({ meta: pageMeta({ title: 'Accept workspace invitation — FORTUNE//GATEWAY', description: 'Join your invited workspace with verified, invite-only access.', noindex: true }) }),
  validateSearch: (search: Record<string, unknown>) => ({ id: typeof search['id'] === 'string' ? search['id'] : '' }),
  component: Invitation,
});

function Invitation() {
  const { id } = Route.useSearch();
  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = invitationIdSchema.safeParse(id).success;
  useEffect(() => {
    if (valid) sessionStorage.setItem('fg:invite', id);
    supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)));
    return () => data.subscription.unsubscribe();
  }, [id, valid]);
  const q = useQuery({ queryKey: ['invitation', id], enabled: valid && signedIn === true, queryFn: async () => {
    const { data, error } = await supabase.from('tenant_invitations').select('id,email,status,new_org_name,expires_at,accepted_by').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Invitation unavailable. Sign in with the email address that was invited.');
    return data;
  }});
  const available = q.data?.status === 'PENDING' && Date.parse(q.data.expires_at) > Date.now();
  return <main className="grid-field flex min-h-screen items-center justify-center bg-background p-5"><section className="w-full max-w-md space-y-5">
    <Link to="/" className="font-mono">FORTUNE<span className="text-runtime">//</span>GATEWAY</Link>
    <h1 className="text-2xl font-semibold">Workspace invitation</h1>
    {!valid ? <p role="alert">This invitation link is invalid.</p> : signedIn === null ? <p role="status">Checking sign-in…</p> : !signedIn ? <><p className="text-muted-foreground">Open the sign-in link in your invitation email, or sign in with your invited email address.</p><Button asChild><a href={`/auth?invite=${encodeURIComponent(id)}`}>Sign in</a></Button></> : q.isPending ? <p role="status">Loading invitation…</p> : q.isError ? <p role="alert">{q.error.message}</p> : <>
      <p>{q.data?.new_org_name ?? 'Your workspace'} · {q.data?.email}</p>
      {available ? <form className="space-y-4" onSubmit={async event => {
        event.preventDefault(); setBusy(true); setError('');
        try {
          if (password) { const result = await supabase.auth.updateUser({ password }); if (result.error) throw result.error; }
          const result = await supabase.rpc('accept_invitation', { _id: id });
          if (result.error) throw result.error;
          sessionStorage.removeItem('fg:invite');
          await navigate({ to: '/app' });
        } catch (cause) { setError(cause instanceof Error ? cause.message : 'Invitation could not be accepted.'); }
        finally { setBusy(false); }
      }}><label className="block space-y-2">Password (optional for existing accounts)<input type="password" autoComplete="new-password" minLength={8} className={fieldCls} value={password} onChange={event => setPassword(event.target.value)} /></label><Button type="submit" disabled={busy}>{busy ? 'Joining…' : 'Accept invitation'}</Button></form> : <p role="status">This invitation is {q.data?.status === 'PENDING' ? 'expired' : q.data?.status.toLowerCase()}.</p>}
    </>}
    {error && <p role="alert" className="text-blocked">{error}</p>}
  </section></main>;
}