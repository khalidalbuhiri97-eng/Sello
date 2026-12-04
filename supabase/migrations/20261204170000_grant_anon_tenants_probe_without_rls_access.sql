-- Allow the unauthenticated Supabase client to perform a harmless
-- connectivity probe against tenants. RLS remains enabled and there is
-- deliberately no anon policy, so anon users cannot read or modify rows.
grant select on table public.tenants to anon;
