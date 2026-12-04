-- Protect delegated platform administrator records from direct table access.
-- Access remains through SECURITY DEFINER RPCs that verify the caller's
-- authenticated identity and platform-admin authorization.

ALTER TABLE private.platform_admin_delegates ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.platform_admin_delegates FORCE ROW LEVEL SECURITY;

-- Intentionally no client policies:
-- anon/authenticated have no USAGE on schema private and no table privileges.
-- The existing RPC functions are owned by postgres (BYPASSRLS) and retain
-- their explicit authorization checks before accessing delegate records.
