-- Build 13.4: delegated external human approval for pending tool calls.

-- 1. Tenant attribution, action fingerprint and decision provenance on the canonical tool-call record.
ALTER TABLE public.tool_executions
  ADD COLUMN tenant_binding_id uuid REFERENCES public.application_tenant_bindings(id),
  ADD COLUMN tenant_ref text,
  ADD COLUMN actor_ref text,
  ADD COLUMN action_hash text CHECK (action_hash IS NULL OR action_hash ~ '^[0-9a-f]{64}$'),
  ADD COLUMN approver_ref text,
  ADD COLUMN approval_issuer_id uuid REFERENCES public.delegation_issuers(id),
  ADD COLUMN approval_jti text,
  ADD COLUMN approval_channel text CHECK (approval_channel IS NULL OR approval_channel IN ('GATEWAY_ADMIN','DELEGATED'));
CREATE INDEX tool_executions_tenant_binding_idx ON public.tool_executions (tenant_binding_id, created_at DESC) WHERE tenant_binding_id IS NOT NULL;
CREATE INDEX tool_executions_approval_issuer_idx ON public.tool_executions (approval_issuer_id) WHERE approval_issuer_id IS NOT NULL;

-- 2. The recorded action is immutable and a decision is final.
CREATE FUNCTION public.tool_execution_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
begin
  if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
     or new.tool_id is distinct from old.tool_id or new.risk_class is distinct from old.risk_class
     or new.input is distinct from old.input or new.action_hash is distinct from old.action_hash
     or new.tenant_binding_id is distinct from old.tenant_binding_id or new.tenant_ref is distinct from old.tenant_ref
     or new.actor_ref is distinct from old.actor_ref or new.trace_id is distinct from old.trace_id
     or new.created_at is distinct from old.created_at then
    raise exception 'A recorded tool call cannot be edited';
  end if;
  if old.decision <> 'PENDING_APPROVAL' then
    if new.decision is distinct from old.decision or new.reason is distinct from old.reason
       or new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at
       or new.approver_ref is distinct from old.approver_ref or new.approval_issuer_id is distinct from old.approval_issuer_id
       or new.approval_jti is distinct from old.approval_jti or new.approval_channel is distinct from old.approval_channel then
      raise exception 'This tool call was already decided';
    end if;
  elsif new.decision not in ('PENDING_APPROVAL','APPROVED','REJECTED') then
    raise exception 'A pending tool call can only be approved or rejected';
  end if;
  return new;
end $$;
CREATE TRIGGER tool_execution_guard BEFORE UPDATE ON public.tool_executions
  FOR EACH ROW EXECUTE FUNCTION public.tool_execution_guard();

-- 3. Approval signing is an explicit, separate permission on an issuer key (off by default).
ALTER TABLE public.delegation_issuers ADD COLUMN approval_enabled boolean NOT NULL DEFAULT false;

-- 4. What a spent token was spent on.
ALTER TABLE public.delegation_token_consumptions
  ADD COLUMN purpose text NOT NULL DEFAULT 'execution' CHECK (purpose IN ('execution','tool_execution','tool_approval')),
  ADD COLUMN tool_execution_id uuid REFERENCES public.tool_executions(id) ON DELETE SET NULL;
CREATE INDEX delegation_token_consumptions_tool_idx ON public.delegation_token_consumptions (tool_execution_id) WHERE tool_execution_id IS NOT NULL;

-- 5. Existing admin decision: same rules, now row-locked and recording its channel.
CREATE OR REPLACE FUNCTION public.decide_tool_execution(_id uuid, _approve boolean, _note text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare e public.tool_executions;
begin
  select * into e from public.tool_executions where id = _id for update;
  if e.id is null then raise exception 'Tool call not found'; end if;
  if not public.has_org_role(e.organization_id,'ADMIN') then raise exception 'You need admin rights to decide tool calls'; end if;
  if e.decision <> 'PENDING_APPROVAL' then raise exception 'This tool call was already decided'; end if;
  update public.tool_executions set decision = case when _approve then 'APPROVED' else 'REJECTED' end,
    reason = coalesce(nullif(trim(_note),''), case when _approve then 'Approved by a human.' else 'Rejected by a human.' end),
    decided_by = auth.uid(), decided_at = now(), approval_channel = 'GATEWAY_ADMIN' where id = _id;
  perform public.write_audit(e.organization_id, case when _approve then 'tool_call.approved' else 'tool_call.rejected' end, 'tool_execution', _id, null, jsonb_build_object('note', _note, 'channel', 'GATEWAY_ADMIN'), '{}'::jsonb);
end $function$;

-- 6. Delegated decision: every check and the single-use token spend in one transaction under the row lock.
CREATE FUNCTION public.decide_tool_execution_delegated(
  _id uuid, _org uuid, _app uuid, _binding uuid, _issuer_id uuid, _jti text, _expires_at timestamptz,
  _approver_ref text, _approve boolean, _action_hash text, _note text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare e public.tool_executions; iss public.delegation_issuers; b public.application_tenant_bindings; n int; want text;
begin
  if _id is null or _org is null or _app is null or _binding is null or _issuer_id is null or _approve is null
     or coalesce(_jti,'') = '' or coalesce(trim(_approver_ref),'') = '' or coalesce(_action_hash,'') = '' or _expires_at is null then
    return 'APPROVAL_CLAIMS_INVALID';
  end if;
  select * into e from public.tool_executions where id = _id and organization_id = _org and application_id = _app for update;
  -- A call of another tenant is indistinguishable from a missing one.
  if e.id is null or e.tenant_binding_id is null or e.tenant_binding_id <> _binding then return 'APPROVAL_NOT_FOUND'; end if;
  want := case when _approve then 'APPROVED' else 'REJECTED' end;
  if e.decision <> 'PENDING_APPROVAL' then
    -- A network retry of the same signed decision returns the recorded result without spending the token again.
    if e.approval_channel = 'DELEGATED' and e.approval_issuer_id = _issuer_id and e.approval_jti = _jti and e.decision = want then
      return 'IDEMPOTENT_REPLAY';
    end if;
    return 'APPROVAL_ALREADY_DECIDED';
  end if;
  select * into iss from public.delegation_issuers where id = _issuer_id and organization_id = _org and application_id = _app for share;
  if iss.id is null or iss.status <> 'ACTIVE' then return 'DELEGATION_ISSUER_REVOKED'; end if;
  if not iss.approval_enabled then return 'APPROVAL_ISSUER_NOT_AUTHORISED'; end if;
  select * into b from public.application_tenant_bindings where id = _binding and organization_id = _org and application_id = _app for share;
  if b.id is null or b.status <> 'ACTIVE' then return 'TENANT_BINDING_NOT_FOUND'; end if;
  if _expires_at <= now() then return 'DELEGATION_TOKEN_EXPIRED'; end if;
  if e.action_hash is null or e.action_hash <> _action_hash then return 'APPROVAL_ACTION_MISMATCH'; end if;
  -- Separation of duties: the requester is recorded and is never the approver.
  if e.actor_ref is null then return 'APPROVAL_REQUESTER_UNKNOWN'; end if;
  if lower(trim(e.actor_ref)) = lower(trim(_approver_ref)) then return 'APPROVAL_SELF_APPROVAL'; end if;

  insert into public.delegation_token_consumptions
    (application_id, issuer, jti, organization_id, delegation_issuer_id, tenant_binding_id, actor_ref, task_id, expires_at, purpose, tool_execution_id)
  values (_app, iss.issuer, _jti, _org, _issuer_id, _binding, _approver_ref, e.task_id, _expires_at, 'tool_approval', e.id)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return 'DELEGATION_TOKEN_REPLAYED'; end if;

  update public.tool_executions set decision = want,
    reason = coalesce(nullif(trim(_note),''), case when _approve then 'Approved by a tenant supervisor.' else 'Rejected by a tenant supervisor.' end),
    decided_at = now(), approver_ref = trim(_approver_ref), approval_issuer_id = _issuer_id, approval_jti = _jti, approval_channel = 'DELEGATED'
  where id = e.id;
  perform public.write_audit(_org, case when _approve then 'tool_call.approved' else 'tool_call.rejected' end, 'tool_execution', e.id, null,
    jsonb_build_object('note', _note, 'channel', 'DELEGATED'),
    jsonb_build_object('approver_ref', trim(_approver_ref), 'requester_ref', e.actor_ref, 'tenant_binding_id', _binding, 'tenant_ref', b.tenant_ref,
      'delegation_issuer_id', _issuer_id, 'issuer', iss.issuer, 'key_id', iss.key_id, 'jti', _jti, 'action_hash', e.action_hash));
  if e.task_id is not null then
    insert into public.execution_events (organization_id, task_id, event_type, sequence_number, payload, trace_id, producer, schema_version)
    values (_org, e.task_id, 'TOOL_APPROVAL_DECIDED', 0,
      jsonb_build_object('execution_id', e.id, 'decision', want, 'channel', 'DELEGATED', 'approver_ref', trim(_approver_ref), 'tenant_binding_id', _binding, 'issuer_id', _issuer_id),
      e.trace_id, 'approval_api', 1);
  end if;
  return 'DECIDED';
end $$;
REVOKE ALL ON FUNCTION public.decide_tool_execution_delegated(uuid,uuid,uuid,uuid,uuid,text,timestamptz,text,boolean,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decide_tool_execution_delegated(uuid,uuid,uuid,uuid,uuid,text,timestamptz,text,boolean,text,text) TO service_role;