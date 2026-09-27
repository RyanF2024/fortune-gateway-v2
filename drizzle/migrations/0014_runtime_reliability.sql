ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS rate_limit_per_minute integer NOT NULL DEFAULT 60 CHECK (rate_limit_per_minute BETWEEN 1 AND 10000);

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  api_key_id uuid NOT NULL REFERENCES public.api_keys(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (api_key_id, window_start)
);
GRANT ALL ON public.api_rate_limits TO service_role;
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

-- Atomic fixed-window counter (1 minute). Service role only.
CREATE OR REPLACE FUNCTION public.consume_rate_limit(_key uuid)
RETURNS TABLE(allowed boolean, limit_per_minute integer, remaining integer, reset_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _limit int; _win timestamptz := date_trunc('minute', now()); _count int;
BEGIN
  SELECT k.rate_limit_per_minute INTO _limit FROM api_keys k WHERE k.id = _key;
  IF _limit IS NULL THEN RETURN QUERY SELECT false, 0, 0, _win + interval '1 minute'; RETURN; END IF;
  INSERT INTO api_rate_limits(api_key_id, window_start, request_count) VALUES (_key, _win, 1)
  ON CONFLICT (api_key_id, window_start) DO UPDATE SET request_count = api_rate_limits.request_count + 1
  RETURNING request_count INTO _count;
  DELETE FROM api_rate_limits WHERE api_key_id = _key AND window_start < _win - interval '10 minutes';
  RETURN QUERY SELECT _count <= _limit, _limit, greatest(_limit - _count, 0), _win + interval '1 minute';
END $$;
REVOKE ALL ON FUNCTION public.consume_rate_limit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(uuid) TO service_role;