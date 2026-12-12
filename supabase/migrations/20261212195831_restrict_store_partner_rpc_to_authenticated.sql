REVOKE EXECUTE ON FUNCTION public.create_tenant_for_account(text, text, text, text) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_tenant_for_account(text, text, text, text) TO authenticated;
