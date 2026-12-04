-- Keep the designated Sello owner as the only primary platform administrator.
revoke all on function private.has_platform_permission(uuid,text) from public, anon, authenticated;
delete from private.platform_admins a using auth.users u
where u.id=a.user_id and lower(u.email) <> lower('khalidalbuhiri08@gmail.com');
