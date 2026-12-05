# Sello — Unified WhatsApp Hub and Brevo

## Architecture

- Existing tenant/channel tables remain in place. The migration is additive.
- A single Meta Cloud API number can receive messages for all stores.
- A store link uses `https://wa.me/<HUB_NUMBER>?text=start_<store_code>`.
- The webhook maps the first message to `tenants.store_code`, stores the tenant context on a conversation, and resumes later messages using the normalized `conversations.customer_phone`.
- Hub conversations have `tenant_channel_id = NULL`; dedicated Meta channels continue using their existing channel row. The lookup is deliberately separated so the two WhatsApp paths do not merge.
- AI knowledge retrieval remains tenant-scoped through the existing `search_tenant_knowledge` RPC. Quota reservations continue using `check_and_consume_quota` and `finalize_quota_usage`.
- Employee replies use the same `send-manual-reply` function and work for both dedicated Meta channels and Hub conversations.
- Telegram continues using the existing central bot and `workspace-...` deep links.

## Supabase Edge Function secrets

Set these in Supabase Dashboard → Project Settings → Edge Functions → Secrets:

| Secret | Purpose |
|---|---|
| `WHATSAPP_HUB_PHONE_NUMBER_ID` | Meta Phone Number ID of the one shared Hub number |
| `WHATSAPP_HUB_ACCESS_TOKEN` | Meta Cloud API access token for that number |
| `WHATSAPP_HUB_VERIFY_TOKEN` | Secret used by Meta webhook GET verification |
| `WHATSAPP_HUB_DISPLAY_NUMBER` | Public phone number in international format, digits with country code |
| `META_APP_SECRET` | Meta app secret used to validate `X-Hub-Signature-256` |
| `GEMINI_API_KEY` | Google AI Studio API key |
| `GEMINI_MODEL` | Preferred model; set to `gemini-2.5-flash` |

The AI engine checks which Flash models the configured API key can actually call. It prefers `gemini-2.5-flash` when the key advertises it, then falls back to `gemini-3.5-flash-lite` or another discovered Flash model. This avoids hard failures for keys that return 404 for a model they cannot access.

The existing secrets for Telegram and dedicated Meta channels remain unchanged.

## Meta webhook

Configure the shared Hub number's WhatsApp app webhook to:

`https://gwqlloozuibjlzgmzabb.supabase.co/functions/v1/whatsapp-webhook`

Subscribe to the `messages` field. The webhook validates the Meta signature with `META_APP_SECRET`, uses the Hub Phone Number ID to select the unified route, and keeps per-tenant Meta channels on the existing lookup path.

For a tenant with store code `store_ab12cd`, the link is:

`https://wa.me/<WHATSAPP_HUB_DISPLAY_NUMBER>?text=start_store_ab12cd`

The customer can also send `متجر_ab12cd`. The store code can be changed by the tenant owner/admin in the Channels screen.

## Brevo email

### Outbound

The email channel's existing private credential field `smtp_or_api_key` stores the Brevo API key. Outbound messages use:

- `POST https://api.brevo.com/v3/smtp/email`
- `api-key: <BREVO_API_KEY>`
- sender address from the tenant's configured `email_address`.

### Inbound parsing

1. In Brevo, verify a receiving subdomain that differs from the sending domain, e.g. `reply.example.com`.
2. Configure the MX records Brevo provides (the current inbound parsing guide lists `inbound1.sendinblue.com` and `inbound2.sendinblue.com`).
3. Create a webhook of type `inbound`, event `inboundEmailProcessed`, and point it to:

   `https://gwqlloozuibjlzgmzabb.supabase.co/functions/v1/email-webhook`

4. Protect the webhook using Basic Auth. Set its password to `BREVO_INBOUND_WEBHOOK_SECRET` (global) or the matching channel's `email_webhook_secret`. The webhook also accepts `x-sello-email-secret` for controlled testing.
5. Ensure each inbound recipient address maps to a configured tenant email channel.

Brevo sends parsed mail in an `items` array. The handler reads `From`, `To`, `MessageId`, `Subject`, and `ExtractedMarkdownMessage`, deduplicates the message, saves it, and invokes the same tenant-isolated AI engine.

## Store logo and greeting

The tenant UI uploads logos to the existing `tenant-logos` Storage bucket. The new `logo_url` column is synchronized with the existing `brand_logo_url` so older identity screens keep working. The Hub sends the logo and welcome caption together as one WhatsApp image message when a valid HTTPS logo exists; otherwise it sends a text greeting.

## Quota accounting

`tenant_quotas.monthly_quota`, `used_count`, and `reset_at` are generated read-only aliases of the established `ai_messages_limit`, `ai_messages_used`, and `period_end`. This preserves the existing atomic reservation/finalization flow and prevents the UI from maintaining a second, inconsistent counter.

Both inbound AI replies and dashboard AI reply suggestions reserve one unit before calling Gemini and finalize it only after a successful generation. Provider or model failures release the reservation.

## Existing dashboard modules

The existing Sello app already includes the inbox/conversation workspace, catalog manager, training/knowledge base, and invoice review/export screens. This change adds the Hub and store identity controls to the existing Channels screen rather than creating duplicate modules.
