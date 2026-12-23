-- Build 13.1: first-party product registry and authoritative tenant bindings (additive).

CREATE TABLE public.first_party_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  product_key text NOT NULL UNIQUE CHECK (product_key ~ '^[a-z][a-z0-9-]{1,62}[a-z0-9]$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  description text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','RETIRED')),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX first_party_products_org_idx ON public.first_party_products (organization_id);

GRANT SELECT, INSERT, UPDATE ON public.first_party_products TO authenticated;
GRANT ALL ON public.first_party_products TO service_role;
ALTER TABLE public.first_party_products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Products read by members" ON public.first_party_products FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Products insert by platform admins" ON public.first_party_products FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Products update by platform admins" ON public.first_party_products FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE FUNCTION public.first_party_product_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
begin
  if (select organization_type from public.organisations where id = new.organization_id) is distinct from 'INTERNAL'::public.org_type then
    raise exception 'First-party products belong to the internal organisation only';
  end if;
  if tg_op = 'UPDATE' then
    if new.product_key is distinct from old.product_key or new.organization_id is distinct from old.organization_id
       or new.id is distinct from old.id or new.created_at is distinct from old.created_at
       or new.created_by is distinct from old.created_by then
      raise exception 'Product identity is immutable';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
CREATE TRIGGER first_party_product_guard BEFORE INSERT OR UPDATE ON public.first_party_products
  FOR EACH ROW EXECUTE FUNCTION public.first_party_product_guard();
CREATE TRIGGER first_party_products_audit AFTER INSERT OR UPDATE OR DELETE ON public.first_party_products
  FOR EACH ROW EXECUTE FUNCTION public.audit_row('first_party_product');

INSERT INTO public.first_party_products (organization_id, product_key, name, description, created_by)
SELECT o.id, v.k, v.n, v.d, o.user_id
FROM (SELECT id, user_id FROM public.organisations WHERE organization_type = 'INTERNAL' ORDER BY created_at LIMIT 1) o
CROSS JOIN (VALUES
  ('demand-radar', 'DEMAND//RADAR', 'First-party demand intelligence product.'),
  ('collect-os', 'COLLECT//OS', 'First-party collections product.')
) AS v(k, n, d);

-- Applications: optional link to a first-party product, settable by platform admins only.
ALTER TABLE public.applications
  ADD COLUMN first_party_product_id uuid REFERENCES public.first_party_products(id);
CREATE INDEX applications_first_party_product_idx ON public.applications (first_party_product_id)
  WHERE first_party_product_id IS NOT NULL;

CREATE FUNCTION public.application_product_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare changed boolean;
begin
  changed := case when tg_op = 'INSERT' then new.first_party_product_id is not null
                  else new.first_party_product_id is distinct from old.first_party_product_id end;
  if not changed then return new; end if;
  if auth.uid() is not null and not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Only platform admins can link an application to a first-party product';
  end if;
  if new.first_party_product_id is not null and not exists (
    select 1 from public.first_party_products p
    where p.id = new.first_party_product_id and p.organization_id = new.organization_id) then
    raise exception 'The product must belong to the application''s organisation';
  end if;
  if tg_op = 'UPDATE' and old.first_party_product_id is not null and exists (
    select 1 from public.application_tenant_bindings b where b.application_id = old.id) then
    raise exception 'An application with tenant bindings cannot change its product';
  end if;
  return new;
end $$;
REVOKE EXECUTE ON FUNCTION public.application_product_guard() FROM public, anon, authenticated;

-- Tenant bindings: the authoritative record that a downstream tenant is installed on an application.
CREATE TABLE public.application_tenant_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.applications(id),
  tenant_ref text NOT NULL CHECK (tenant_ref ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  display_name text CHECK (display_name IS NULL OR length(display_name) <= 200),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid,
  UNIQUE (application_id, tenant_ref)
);
CREATE INDEX application_tenant_bindings_org_idx ON public.application_tenant_bindings (organization_id);

GRANT SELECT, INSERT, UPDATE ON public.application_tenant_bindings TO authenticated;
GRANT ALL ON public.application_tenant_bindings TO service_role;
ALTER TABLE public.application_tenant_bindings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Bindings read by members" ON public.application_tenant_bindings FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Bindings insert by admins" ON public.application_tenant_bindings FOR INSERT TO authenticated
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN'::public.member_role));
CREATE POLICY "Bindings update by admins" ON public.application_tenant_bindings FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, 'ADMIN'::public.member_role))
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN'::public.member_role));

CREATE FUNCTION public.tenant_binding_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare a public.applications;
begin
  if tg_op = 'INSERT' then
    select * into a from public.applications where id = new.application_id;
    if a.id is null or a.organization_id <> new.organization_id then
      raise exception 'The application must belong to the binding''s organisation';
    end if;
    if a.first_party_product_id is null then
      raise exception 'Tenant bindings are only allowed on applications linked to a first-party product';
    end if;
    if new.status <> 'ACTIVE' then raise exception 'A new tenant binding starts ACTIVE'; end if;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now(); new.updated_at := now();
    new.revoked_at := null; new.revoked_by := null;
    return new;
  end if;
  if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
     or new.application_id is distinct from old.application_id or new.tenant_ref is distinct from old.tenant_ref
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Tenant binding identity is immutable';
  end if;
  if old.status = 'REVOKED' then raise exception 'A revoked tenant binding is permanent'; end if;
  if new.status = 'REVOKED' then
    new.revoked_at := now(); new.revoked_by := auth.uid();
  else
    new.revoked_at := null; new.revoked_by := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
REVOKE EXECUTE ON FUNCTION public.tenant_binding_guard() FROM public, anon, authenticated;

CREATE TRIGGER tenant_binding_guard BEFORE INSERT OR UPDATE ON public.application_tenant_bindings
  FOR EACH ROW EXECUTE FUNCTION public.tenant_binding_guard();
CREATE TRIGGER tenant_bindings_audit AFTER INSERT OR UPDATE OR DELETE ON public.application_tenant_bindings
  FOR EACH ROW EXECUTE FUNCTION public.audit_row('tenant_binding');

CREATE TRIGGER application_product_guard BEFORE INSERT OR UPDATE OF first_party_product_id ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.application_product_guard();