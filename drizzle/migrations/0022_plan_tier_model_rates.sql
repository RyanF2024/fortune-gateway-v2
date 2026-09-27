ALTER TABLE public.billing_plans
  ADD COLUMN IF NOT EXISTS input_cost_per_1m numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS output_cost_per_1m numeric NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.billing_plans.input_cost_per_1m IS 'USD per 1M input tokens applied when the tier model is auto-registered for an organisation.';
COMMENT ON COLUMN public.billing_plans.output_cost_per_1m IS 'USD per 1M output tokens applied when the tier model is auto-registered for an organisation.';