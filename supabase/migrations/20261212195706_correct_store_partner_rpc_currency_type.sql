DROP FUNCTION IF EXISTS public.create_tenant_for_account(text, text, character, text);

CREATE OR REPLACE FUNCTION public.create_tenant_for_account(
  p_name text,
  p_slug text,
  p_currency_code text DEFAULT 'USD',
  p_account_type text DEFAULT 'partner'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_tenant_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING errcode = '42501';
  END IF;
  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'workspace name must be 2..160 characters';
  END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
    RAISE EXCEPTION 'slug must be lowercase URL-safe text';
  END IF;
  IF p_account_type NOT IN ('store', 'partner') THEN
    RAISE EXCEPTION 'invalid account type';
  END IF;

  INSERT INTO public.tenants (name, slug, currency_code, account_type)
  VALUES (btrim(p_name), p_slug, upper(coalesce(nullif(btrim(p_currency_code), ''), 'USD')), p_account_type)
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_members (tenant_id, user_id, role)
  VALUES (v_tenant_id, auth.uid(), 'owner');

  INSERT INTO public.tenant_subscriptions (tenant_id, plan_code, status, current_period_start)
  VALUES (v_tenant_id, 'free', 'trialing', now());

  RETURN v_tenant_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_tenant_for_account(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_tenant_for_account(text, text, text, text) TO authenticated;
