# Gupshup WhatsApp integration

Sello supports Meta Cloud API and Gupshup through the shared WhatsApp channel and message pipeline.

## Configure a tenant

1. Open **قنوات شركتك → WhatsApp → Gupshup API**.
2. Enter the Gupshup app name, optional app ID, international sender phone, API key, optional CAT token and a webhook secret.
3. Save. The API key and webhook secret are stored in `private.tenant_channel_credentials`; they are never returned by tenant reads.
4. Copy the generated callback URL shown by Sello and add it to the Gupshup app's webhook/callback configuration.
5. Send a test WhatsApp message to the registered business number. The first authenticated event marks the channel connected.

The callback URL contains a `secret` query parameter. Keep it private. If it is rotated, update the saved channel configuration and the Gupshup callback URL together.

## Edge Functions

- `tenant-gupshup-config`: authenticated owner/admin configuration endpoint.
- `whatsapp-webhook`: receives Meta signed webhooks and Gupshup callback events.
- `send-manual-reply` and `sello-send-whatsapp`: provider-aware text sending.
- `send-gupshup-template`: sends an approved template recorded in `public.whatsapp_templates`.

## Template registration

Create/approve the template in Gupshup first, then insert its provider ID in `public.whatsapp_templates` for the matching `tenant_channels.id`. Only rows with `status = 'approved'` can be sent by the template Edge Function.

## Security

- API keys and webhook secrets stay in the private credentials schema.
- The Gupshup lookup RPC is executable by `service_role` only.
- The Meta webhook lookup excludes channels whose provider is Gupshup.
- Tenant template rows are protected by RLS and `private.is_tenant_member(tenant_id)`.

## Limitations before live cutover

The Gupshup connection cannot be live-tested until each tenant supplies a valid Gupshup API key, registered app name, sender number and callback configuration. Free-form messages are restricted to the 24-hour customer-service window. Outside that window, send an approved template.
