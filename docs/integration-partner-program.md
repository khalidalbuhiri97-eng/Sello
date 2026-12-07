# Sello Integration Partner Program

This guide is the technical onboarding contract for accounting, ERP, POS and inventory software vendors integrating with Sello. It describes the target protocol and security requirements; it does not imply that OAuth endpoints or a public API gateway are already deployed.

## Partnership workflow

1. Register the vendor and each product in the Sello Platform Admin partner center.
2. Exchange API documentation, sandbox access, supported versions, rate limits, webhook capabilities and a technical contact.
3. Agree on the minimum read-only scopes required by the customer use case.
4. Implement and test the vendor adapter against a sandbox tenant.
5. Complete security, authorization, tenant-isolation and data-minimization tests.
6. Approve the product and expose it in the Sello integration directory.
7. Each customer activates the connection and explicitly consents to the requested scopes.

## What the vendor supplies

- API base URL and versioned API documentation.
- Sandbox environment and non-production credentials.
- Supported authentication flow and token lifetime/rotation rules.
- Read endpoints and schemas for products, SKU, stock availability, price lists and branches.
- Pagination, filtering, rate limits, idempotency and error semantics.
- Webhook event catalog, signature verification scheme and retry behavior.
- Data residency, retention and incident contact details.

Never send production credentials by email or store secrets in partner notes or exchange checklist items.

## What Sello supplies

- Sello partner/application identity and integration documentation.
- OAuth redirect and webhook URLs after the Sello Connect service is provisioned.
- A partner-specific client identifier and a secret delivered through an approved secret channel.
- Sandbox test tenant and test scenarios.
- SDK/examples and a compatibility checklist.
- Support contact and change-notification process.

Client secrets are not displayed again after provisioning. Rotate and revoke them through the secure credential-management service, not through notes or ordinary partner metadata.

## Target customer activation flow

1. A company manager selects **Connect to Sello** in the accounting system or in the Sello Integration Center.
2. The vendor redirects the user to Sello's authorization screen with a short-lived, single-use state value and PKCE challenge.
3. Sello authenticates the user, verifies that they control the intended Sello tenant, and shows the vendor name and exact requested scopes.
4. The company manager approves or rejects the connection.
5. Sello exchanges the authorization code server-side and stores vendor tokens in a private secret store.
6. The integration is bound to exactly one tenant and one vendor installation. The vendor cannot choose or override the tenant identifier.
7. Sello tests the connection and enables the integration only after a successful scoped health check.

OAuth endpoints and the public Connect API must be implemented and penetration-tested before vendors are instructed to use production URLs.

## Initial read-only scopes

| Scope | Purpose |
|---|---|
| `catalog:read` | Read product names, SKUs and descriptions |
| `inventory:read` | Read available stock and branch availability |
| `prices:read` | Read authorized price lists |
| `branches:read` | Read branch identifiers and names |

Do not request accounting ledger, payroll, profit, bank, customer PII or invoice scopes for a stock/price assistant. Add those only through a separate business case, explicit consent and a new security review.

## Canonical adapter contract

Each vendor adapter must normalize responses into a stable Sello model:

- Product: external ID, SKU, name, unit, active state.
- Inventory: product ID, branch ID, available quantity, reserved quantity, as-of timestamp.
- Price: product ID, price list ID, currency, amount, effective period.
- Branch: external ID, name, timezone and active state.

Every read must be scoped to the authorized company and branch. Preserve source timestamps and return a clear “unknown/not synchronized” state instead of guessing.

## Security acceptance checklist

- Tenant binding is derived from the approved Sello connection, never from a caller-supplied tenant ID alone.
- Tokens are stored server-side in a private schema/secret store and never returned to the browser or AI prompt.
- Use least-privilege, read-only scopes by default.
- Verify webhook signatures, timestamp tolerance and replay protection.
- Enforce TLS, request timeouts, rate limits and bounded payload sizes.
- Redact credentials and personal data from logs.
- Support token revocation, disconnect and credential rotation.
- Test cross-tenant access denial, expired tokens, revoked consent and vendor outages.
- AI can only query normalized fields allowed by the tenant's consent; it cannot execute arbitrary SQL or vendor API calls.

## Certification tests

1. OAuth state/PKCE and redirect validation.
2. Correct tenant binding and cross-tenant isolation.
3. Product and stock read accuracy against sandbox source records.
4. Price currency and price-list handling.
5. Pagination and rate-limit backoff.
6. Webhook signature and replay rejection.
7. Revocation and token rotation.
8. Audit trail and secret redaction.
9. Failure behavior: stale data is identified and no fabricated quantity or price is returned.

## Partner commercial options

Sello may offer founding-partner status, a partner directory listing, joint marketing, qualified referrals and optional revenue sharing. Any referral fee or revenue share must be separately agreed in writing; no fee is implied by technical approval.
