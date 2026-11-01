import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { invitePartner } from '@/lib/partner.functions';
import { pageMeta } from '@/lib/seo';
import { fieldCls } from '@/lib/ui-classes';
export const Route = createFileRoute('/_authenticated/app/admin/partners')({staticData:{sitemap:false},head:()=>({meta:pageMeta({title:'Partner invitations — FORTUNE//GATEWAY',description:'Invite-only workspace access and partner governance progress.',noindex:true})}),component:Partners});
function Partners(){
  const invite=useServerFn(invitePartner);
  const [email,setEmail]=useState('');const [workspace,setWorkspace]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  const q=useQuery({queryKey:['admin','partners'],queryFn:async()=>{const {data,error}=await supabase.rpc('admin_partner_progress');if(error)throw error;return data??[];}});
  return <section className="space-y-6"><h1 className="text-xl font-semibold">Partner invitations</h1><form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{const result=await invite({data:{email,workspace}});setMessage(result.sent?'Invitation email sent.':`Invitation saved; email not sent: ${result.message}. Share ${result.url}`);await q.refetch();}catch(e){setMessage(e instanceof Error?e.message:'Invitation failed.');}finally{setBusy(false);}}}>
    <label>Email<input type="email" required className={fieldCls} value={email} onChange={e=>setEmail(e.target.value)}/></label><label>New workspace name<input required minLength={2} maxLength={80} className={fieldCls} value={workspace} onChange={e=>setWorkspace(e.target.value)}/></label><Button type="submit" disabled={busy}>{busy?'Sending…':'Send partner invite'}</Button></form>
    {message&&<p role="status" className="text-sm break-words">{message}</p>}
    {q.isPending?<p>Loading invitations…</p>:q.isError?<p role="alert">{q.error.message}<Button onClick={()=>q.refetch()}>Try again</Button></p>:<div className="space-y-4">{q.data.length===0&&<p className="text-muted-foreground">No partner invitations yet.</p>}{q.data.map(p=><article key={p.invitation_id} className="border-b border-border pb-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-medium break-all">{p.email}</h2><p className="text-sm text-muted-foreground">{p.organization_name??'Workspace created on acceptance'} · {p.status} · Expires {new Date(p.expires_at).toLocaleDateString()}</p></div>{p.status==='PENDING'&&<Button variant="outline" size="sm" onClick={async()=>{const {error}=await supabase.rpc('admin_revoke_invitation',{_id:p.invitation_id});if(error)setMessage(error.message);else await q.refetch();}}>Revoke</Button>}</div><dl className="mt-3 flex flex-wrap gap-5 text-sm">{[['Versions',p.agent_versions],['ASSURE approved',p.assure_approved],['ACCEPT approved',p.accept_approved],['Completed runs',p.completed_runs]].map(([k,v])=><div key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}</dl></article>)}</div>}
  </section>;
}