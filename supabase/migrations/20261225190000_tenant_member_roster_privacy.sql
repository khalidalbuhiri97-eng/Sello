-- Restrict tenant member directory visibility to the signed-in member and authorized managers.
-- Conversation and customer records remain tenant-scoped by their existing RLS policies.
drop policy if exists members_select on public.tenant_members;

create policy members_select_self_or_managers
on public.tenant_members
for select
to authenticated
using (
  user_id = (select auth.uid())
  or private.has_tenant_role(
    tenant_id,
    array['owner'::text, 'admin'::text, 'manager'::text]
  )
);
