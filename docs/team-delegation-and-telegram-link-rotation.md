## Team delegation and Telegram link rotation

- The Telegram channel remains a tenant-specific deep link on the single central Sello bot.
- Rotating the link changes only its `telegram_start_key` and generated `telegram_deep_link`. Previously routed customer chats remain mapped to their existing tenant/channel; the old start key no longer opens a new route.
- Tenant owners, admins, and managers can rotate their company's link.
- Staff invitations are performed server-side by the `tenant-member-admin` Edge Function. The function verifies the caller's Supabase Auth JWT and tenant membership before using the service-role client.
- A database reservation function serializes seat reservations per tenant and enforces `subscription_plans.max_members` using the current `tenant_subscriptions.plan_code`. Existing members and in-flight reservations both consume seats.
- Tenant managers can invite non-privileged roles only; tenant owner/admin and platform-admin roles cannot be granted through this flow.
- Removing a staff membership removes access to that tenant only. It does not delete the person's Supabase Auth account or memberships in other tenants.
- The migration and function are committed to GitHub only. Apply the migration and deploy the Edge Function separately before using these controls in a live environment.
