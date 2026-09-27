CREATE OR REPLACE FUNCTION public.admin_economics(_days integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _from timestamptz := now() - make_interval(days => greatest(1, least(_days, 365)));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  RETURN jsonb_build_object(
    'customers', coalesce((
      SELECT jsonb_agg(row_to_json(c) ORDER BY c.ai_cost DESC) FROM (
        SELECT o.id, o.name, o.plan, o.organization_type, o.platform_fee_rate,
          count(t.id) AS runs,
          coalesce(sum(t.cost_amount),0) AS ai_cost,
          coalesce(sum(t.cost_amount) FILTER (WHERE p.connection_mode='BYOK'),0) AS byok_cost
        FROM organisations o
        LEFT JOIN ai_tasks t ON t.organization_id=o.id AND t.created_at>=_from
        LEFT JOIN providers p ON p.id=t.selected_provider_id
        GROUP BY o.id) c), '[]'::jsonb),
    'invoices', coalesce((
      SELECT jsonb_agg(row_to_json(i) ORDER BY i.month DESC) FROM (
        SELECT to_char(date_trunc('month', coalesce(period_start, created_at)),'YYYY-MM') AS month,
          sum(subscription_usd) AS subscription, sum(platform_fee_usd) AS fees,
          sum(managed_ai_cost_usd) AS managed_ai, sum(byok_ai_cost_usd) AS byok_ai,
          sum(total_usd) AS total, count(*) AS invoices
        FROM billing_invoices GROUP BY 1 ORDER BY 1 DESC LIMIT 12) i), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.admin_economics(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_economics(integer) TO authenticated;