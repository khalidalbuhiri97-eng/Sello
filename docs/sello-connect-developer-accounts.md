# Sello Connect — Developer Accounts

## Access model
- Developer accounts are private identities. There is no public developer sign-up page or self-service registration.
- Only the Sello platform super-admin can invite a developer, by email, from the platform administration area.
- The invite is sent through Supabase Auth Admin `inviteUserByEmail`; the user must complete email verification before sign-in is accepted by the developer portal.
- The invite function checks the caller's authenticated identity and `current_user_is_platform_admin()` before using the service-role client.
- Developer role is written to Auth `app_metadata` (never user-editable `user_metadata` for authorization).

## Data separation
- `integration_developer_accounts` stores developer identity, partner/system association, invitation state, and narrow developer permissions.
- The table has RLS enabled and direct access revoked from `anon` and `authenticated`. Access is server-side only.
- Developer accounts do not inherit tenant membership and do not gain access to tenant messages, customers, sales, profit, accounting records, or tenant credentials.
- Partner operational/API documentation is distinct from tenant-specific integration credentials.

## Invite endpoint
Edge Function: `developer-portal-admin` (JWT required).
Developer portal route: `/developer-portal` (invite-only; no public sign-up).

Actions:
- `{ "action": "developer_me" }` — returns only the signed-in developer account, partner and assigned system API metadata after email verification and super-admin activation.
- `{ "action": "list" }`
- `{ "action": "invite", "partner_id": "...", "provider_system_id": "...", "full_name": "...", "email": "...", "job_title": "...", "permissions": ["read_docs","read_api_contracts","run_sandbox_tests"] }`
- `{ "action": "set_status", "developer_id": "...", "status": "active|suspended|revoked" }`

Invitations redirect to the requesting app origin at `/developer-portal`. Optional secret: `DEVELOPER_INVITE_REDIRECT_URL` overrides that destination. The destination must be included in the Supabase Auth redirect URL allow-list.

## Important rollout note
The backend invitation and private account registry are the security foundation. The developer-only portal route and its login gate must be connected in the frontend before inviting external developers in production. Do not expose API secrets or tenant data in this portal.
