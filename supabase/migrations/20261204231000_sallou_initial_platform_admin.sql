insert into private.platform_admins(user_id,notes)
select '5d96891b-f63d-4d7b-a5b9-d413f597e6ab'::uuid,'Initial platform administrator for the Sallou project owner'
where exists(select 1 from public.tenant_members where user_id='5d96891b-f63d-4d7b-a5b9-d413f597e6ab'::uuid and role='owner')
on conflict(user_id) do nothing;