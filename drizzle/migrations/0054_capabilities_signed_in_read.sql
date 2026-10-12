DROP POLICY IF EXISTS "capabilities readable" ON public.capabilities;
REVOKE SELECT ON public.capabilities FROM anon;
CREATE POLICY "capabilities readable by signed-in users" ON public.capabilities FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);