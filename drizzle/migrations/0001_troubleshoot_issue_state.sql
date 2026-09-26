alter table public.troubleshoot_logs add column issue_state text not null default 'open';
alter table public.troubleshoot_logs add column resolved_at timestamptz;
alter table public.troubleshoot_logs add column resolved_by uuid;
alter table public.troubleshoot_logs add constraint troubleshoot_logs_issue_state_check check (issue_state in ('open','closed'));

create or replace function public.admin_set_issue_state(_id uuid, _state text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden'; end if;
  if _state not in ('open','closed') then raise exception 'invalid state'; end if;
  update public.troubleshoot_logs
     set issue_state = _state,
         resolved_at = case when _state = 'closed' then now() else null end,
         resolved_by = case when _state = 'closed' then auth.uid() else null end
   where id = _id;
end $$;
revoke execute on function public.admin_set_issue_state(uuid, text) from public, anon;
grant execute on function public.admin_set_issue_state(uuid, text) to authenticated;