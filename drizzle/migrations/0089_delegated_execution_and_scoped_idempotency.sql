-- Build 13.2: delegation issuers, single-use token consumption, tenant attribution and tenant-scoped idempotency (additive).

-- 1. Delegation issuers: public verification keys only. Gateway never holds a private signing key.
CREATE TABLE public.delegation_issuers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.applications(id),
  issuer text NOT NULL CHECK (issuer ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$'),
  key_id text NOT NULL CHECK (key_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  algorithm text NOT NULL CHECK (algorithm IN ('ES256','EdDSA')),
  public_key_jwk jsonb NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid,
  UNIQUE (application_id, issuer, key_id)
);
CREATE INDEX delegation_issuers_org_idx ON public.delegation_issuers (organization_id);

GRANT SELECT, INSERT, UPDATE ON public.delegation_issuers TO authenticated;
GRANT ALL ON public.delegation_issuers TO service_role;
ALTER TABLE public.delegation_issuers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Issuers read by members" ON public.delegation_issuers FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Issuers insert by platform admins" ON public.delegation_issuers FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Issuers update by platform admins" ON public.delegation_issuers FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE FUNCTION public.delegation_issuer_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare a public.applications; j jsonb;
begin
  if tg_op = 'INSERT' then
    select * into a from public.applications where id = new.application_id;
    if a.id is null or a.organization_id <> new.organization_id then
      raise exception 'The application must belong to the issuer''s organisation';
    end if;
    if a.first_party_product_id is null then
      raise exception 'Delegation issuers are only allowed on applications linked to a first-party product';
    end if;
    j := new.public_key_jwk;
    if jsonb_typeof(j) <> 'object' or j ?| array['d','p','q','dp','dq','qi','k'] then
      raise exception 'Only a public key may be stored; private or symmetric key material is refused';
    end if;
    if new.algorithm = 'ES256' and not (j->>'kty' = 'EC' and j->>'crv' = 'P-256' and j ? 'x' and j ? 'y') then
      raise exception 'An ES256 issuer needs an EC P-256 public key';
    end if;
    if new.algorithm = 'EdDSA' and not (j->>'kty' = 'OKP' and j->>'crv' = 'Ed25519' and j ? 'x') then
      raise exception 'An EdDSA issuer needs an OKP Ed25519 public key';
    end if;
    if new.status <> 'ACTIVE' then raise exception 'A new delegation issuer starts ACTIVE'; end if;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now(); new.updated_at := now();
    new.revoked_at := null; new.revoked_by := null;
    return new;
  end if;
  if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
     or new.application_id is distinct from old.application_id or new.issuer is distinct from old.issuer
     or new.key_id is distinct from old.key_id or new.algorithm is distinct from old.algorithm
     or new.public_key_jwk is distinct from old.public_key_jwk
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Delegation issuer identity and key are immutable; register a new key id to rotate';
  end if;
  if old.status = 'REVOKED' then raise exception 'A revoked delegation issuer is permanent'; end if;
  if new.status = 'REVOKED' then new.revoked_at := now(); new.revoked_by := auth.uid(); end if;
  new.updated_at := now();
  return new;
end $$;
REVOKE EXECUTE ON FUNCTION public.delegation_issuer_guard() FROM public, anon, authenticated;
CREATE TRIGGER delegation_issuer_guard BEFORE INSERT OR UPDATE ON public.delegation_issuers
  FOR EACH ROW EXECUTE FUNCTION public.delegation_issuer_guard();
CREATE TRIGGER delegation_issuers_audit AFTER INSERT OR UPDATE OR DELETE ON public.delegation_issuers
  FOR EACH ROW EXECUTE FUNCTION public.audit_row('delegation_issuer');

-- 2. Canonical task attribution (written only by the runtime under service role).
ALTER TABLE public.ai_tasks
  ADD COLUMN tenant_binding_id uuid REFERENCES public.application_tenant_bindings(id),
  ADD COLUMN tenant_ref text,
  ADD COLUMN actor_ref text,
  ADD COLUMN delegation_issuer_id uuid REFERENCES public.delegation_issuers(id),
  ADD COLUMN delegation_jti text;
CREATE INDEX ai_tasks_tenant_binding_idx ON public.ai_tasks (tenant_binding_id, created_at DESC)
  WHERE tenant_binding_id IS NOT NULL;

-- 3. Single-use token consumption. Service role only: no client grants, no policies.
CREATE TABLE public.delegation_token_consumptions (
  application_id uuid NOT NULL REFERENCES public.applications(id),
  issuer text NOT NULL,
  jti text NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  delegation_issuer_id uuid NOT NULL REFERENCES public.delegation_issuers(id),
  tenant_binding_id uuid NOT NULL REFERENCES public.application_tenant_bindings(id),
  actor_ref text,
  task_id uuid REFERENCES public.ai_tasks(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, issuer, jti)
);
CREATE INDEX delegation_token_consumptions_expires_idx ON public.delegation_token_consumptions (expires_at);
CREATE INDEX delegation_token_consumptions_org_idx ON public.delegation_token_consumptions (organization_id);
GRANT ALL ON public.delegation_token_consumptions TO service_role;
ALTER TABLE public.delegation_token_consumptions ENABLE ROW LEVEL SECURITY;

-- 4. Idempotency scope: (organisation, application, tenant binding or zero uuid, key).
ALTER TABLE public.idempotency_keys
  ADD COLUMN application_id uuid REFERENCES public.applications(id),
  ADD COLUMN tenant_binding_id uuid REFERENCES public.application_tenant_bindings(id);
UPDATE public.idempotency_keys k SET application_id = t.application_id
  FROM public.ai_tasks t WHERE t.id = k.task_id AND k.application_id IS NULL;

CREATE FUNCTION public.idempotency_key_scope() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
begin
  if new.application_id is null then
    select application_id into new.application_id from public.ai_tasks where id = new.task_id;
  end if;
  return new;
end $$;
CREATE TRIGGER idempotency_key_scope BEFORE INSERT ON public.idempotency_keys
  FOR EACH ROW EXECUTE FUNCTION public.idempotency_key_scope();

ALTER TABLE public.idempotency_keys DROP CONSTRAINT idempotency_keys_pkey;
CREATE UNIQUE INDEX idempotency_keys_scope_key ON public.idempotency_keys (
  organization_id,
  COALESCE(application_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(tenant_binding_id, '00000000-0000-0000-0000-000000000000'::uuid),
  idempotency_key);
CREATE INDEX idempotency_keys_task_idx ON public.idempotency_keys (task_id);

-- 5. Atomic claim: prior idempotency record first, then single-use token, then reservation. One transaction.
CREATE FUNCTION public.claim_delegated_request(
  _org uuid, _app uuid, _binding uuid, _issuer_id uuid, _jti text, _expires_at timestamptz,
  _actor_ref text, _idempotency_key text, _request_hash text, _task_id uuid
) RETURNS TABLE (outcome text, prior_task_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare p record; st text; iss public.delegation_issuers; n int;
begin
  if _idempotency_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(_app::text || ':' || _binding::text || ':' || _idempotency_key, 0));
    select k.request_hash, k.task_id into p from public.idempotency_keys k
      where k.organization_id = _org and k.application_id = _app and k.tenant_binding_id = _binding
        and k.idempotency_key = _idempotency_key;
    if found then
      if p.request_hash <> _request_hash then return query select 'IDEMPOTENCY_CONFLICT'::text, p.task_id; return; end if;
      select t.status::text into st from public.ai_tasks t where t.id = p.task_id;
      if st in ('COMPLETED','FAILED','TIMEOUT','CANCELLED') then return query select 'IDEMPOTENT_REPLAY'::text, p.task_id;
      else return query select 'IDEMPOTENCY_IN_PROGRESS'::text, p.task_id; end if;
      return;
    end if;
  end if;

  -- Final-boundary recheck under row locks: authority must still hold at the moment the token is spent.
  select * into iss from public.delegation_issuers i
    where i.id = _issuer_id and i.organization_id = _org and i.application_id = _app for share;
  if iss.id is null or iss.status <> 'ACTIVE' then return query select 'DELEGATION_ISSUER_REVOKED'::text, null::uuid; return; end if;
  perform 1 from public.application_tenant_bindings b
    where b.id = _binding and b.organization_id = _org and b.application_id = _app and b.status = 'ACTIVE' for share;
  if not found then return query select 'TENANT_BINDING_NOT_FOUND'::text, null::uuid; return; end if;
  if _expires_at <= now() then return query select 'DELEGATION_TOKEN_EXPIRED'::text, null::uuid; return; end if;

  insert into public.delegation_token_consumptions
    (application_id, issuer, jti, organization_id, delegation_issuer_id, tenant_binding_id, actor_ref, task_id, expires_at)
  values (_app, iss.issuer, _jti, _org, _issuer_id, _binding, _actor_ref, _task_id, _expires_at)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return query select 'DELEGATION_TOKEN_REPLAYED'::text, null::uuid; return; end if;

  if _idempotency_key is not null then
    insert into public.idempotency_keys (organization_id, application_id, tenant_binding_id, idempotency_key, request_hash, task_id)
    values (_org, _app, _binding, _idempotency_key, _request_hash, _task_id);
  end if;

  -- Opportunistic bounded prune: an expired token is refused on its own, so old rows guard nothing.
  delete from public.delegation_token_consumptions c where c.ctid in (
    select ctid from public.delegation_token_consumptions
    where expires_at < now() - interval '1 day' limit 50 for update skip locked);

  return query select 'CLAIMED'::text, null::uuid;
end $$;
REVOKE EXECUTE ON FUNCTION public.claim_delegated_request(uuid,uuid,uuid,uuid,text,timestamptz,text,text,text,uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_delegated_request(uuid,uuid,uuid,uuid,text,timestamptz,text,text,text,uuid) TO service_role;