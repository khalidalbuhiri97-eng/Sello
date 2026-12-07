# Sello Integration Partner – Developer Onboarding

## Purpose

Sello connects a company's customer-service assistant to its authorized business systems. The integration is tenant-scoped: a company owner explicitly connects their own accounting/ERP workspace and approves the data scopes requested.

## Target first release

Start with read-only operations. Do not enable write operations, invoice creation, stock adjustments, payment operations, or accounting mutations in the initial release.

Initial read scopes (only when supported and approved):
- Product and item catalog
- Public selling prices and price lists
- Stock availability and quantity summaries
- Branch/location identifiers and availability
- Item metadata needed to answer customer questions

Never expose another tenant's records. Never treat a partner API key as a tenant authorization grant.

## Information requested from the provider

1. Official API documentation (OpenAPI/Swagger preferred).
2. API version and base URL for production and sandbox.
3. Sandbox credentials and synthetic test data.
4. Authentication model (OAuth 2.0 preferred; otherwise scoped API key or short-lived bearer token).
5. Read-only scopes/endpoints for products, prices, inventory and branches.
6. Rate limits, pagination, filtering, error formats and versioning policy.
7. Webhook event catalogue, signature verification and retry policy.
8. Technical contact and incident escalation channel.
9. Data retention, residency and security documentation.

Do not send production credentials by email or add secrets to the partner checklist.

## Information Sello provides

- Partner registration and a non-secret partner identifier.
- Sello integration architecture and API contract.
- Sandbox environment and synthetic tenant.
- OAuth/Connect-to-Sello authorization flow once provisioned.
- Webhook event and signature documentation.
- SDK and language-specific examples once the partner adapter is finalized.
- Certification checklist and joint launch assets.

Credentials, client secrets and signing keys must be issued through a secure secret-management workflow, rotated, scoped and revocable. They must not be stored in ordinary partner notes or displayed in the admin UI.

## Connection lifecycle

1. Partner is registered and technical contacts are verified.
2. API docs and sandbox are received.
3. Sello reviews scopes, authentication, tenancy boundaries and rate limits.
4. Adapter is implemented against sandbox using synthetic data.
5. Security and functional tests are completed.
6. Partner system is approved and listed in the Sello partner directory.
7. A tenant owner selects the provider, authenticates with the provider, and approves explicit scopes.
8. Sello stores tenant-specific connection credentials in a protected server-side store and exposes only approved read operations to its AI context.

## Certification tests

- Tenant A cannot read Tenant B data, even if identifiers are guessed.
- Missing or expired authorization fails closed.
- Only explicitly approved read scopes are accessible.
- Customer-facing assistant cannot access internal accounting, profit, margin, payroll or private finance endpoints.
- API secrets never appear in logs, browser responses, prompts or admin partner cards.
- Rate limits, pagination, retries and webhook signatures are handled safely.
- Disconnecting a tenant revokes credentials and stops synchronization.

## Commercial partnership proposal

Sello can provide co-marketing, partner directory placement, qualified customer referrals and a ready-made AI customer-service channel. Referral fees or revenue sharing are optional and agreed separately in writing. The initial pilot can be free for founding integration partners.
