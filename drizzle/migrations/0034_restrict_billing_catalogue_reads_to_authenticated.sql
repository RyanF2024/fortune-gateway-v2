DROP POLICY "Meters" ON public.billing_meters;
CREATE POLICY "Meters" ON public.billing_meters FOR SELECT TO authenticated USING (true);

DROP POLICY "Plan features" ON public.billing_plan_features;
CREATE POLICY "Plan features" ON public.billing_plan_features FOR SELECT TO authenticated USING (true);

DROP POLICY "Price rules" ON public.billing_price_rules;
CREATE POLICY "Price rules" ON public.billing_price_rules FOR SELECT TO authenticated USING (true);