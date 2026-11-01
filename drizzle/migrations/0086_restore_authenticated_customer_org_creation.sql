ALTER POLICY "Orgs create customer" ON public.organisations
  WITH CHECK (user_id = auth.uid());
COMMENT ON POLICY "Orgs create customer" ON public.organisations IS
  'Authenticated users may create self-owned customer workspaces. Invite-only account registration remains enforced by invite_only_signup_guard; organisations_guard forces customer billing and tenant defaults for non-platform admins.';