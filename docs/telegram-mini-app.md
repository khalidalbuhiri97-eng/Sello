# Telegram Mini App chat

Sello adds an in-Telegram Mini App as an additional customer surface. It does not replace the central bot, the existing Telegram webhook, the tenant channel deep links, or the traditional text conversation.

## Customer flow

1. The customer opens the company's existing central-bot deep link (?start=<telegram_start_key>).
2. The central bot welcome message includes the Mini App launch button when SALLOU_MINI_APP_URL (or the existing SALLOU_APP_URL) points to the deployed Sello frontend.
3. The button opens /telegram-mini?key=<telegram_start_key> inside Telegram.
4. The Mini App sends Telegram's signed initData to the telegram-mini-app Edge Function. The function verifies the HMAC using the central bot token stored in the private credentials table, rejects stale signatures, and resolves the company from the opaque channel key.
5. Messages are stored in the existing leads, conversations, and messages tables under the resolved tenant and Telegram user ID. The existing shared AI responder sends replies through the same central bot. Employee replies in the existing Sello inbox are visible in the Mini App through short polling.

## Security and tenant isolation

- The browser never receives the central bot token or Supabase service-role key.
- The Edge Function verifies Telegram WebApp initData on every request; it does not trust a tenant ID supplied by the browser.
- The company is resolved server-side using the channel's existing telegram_start_key.
- Tenant and channel IDs are applied to every conversation/message query.
- No public table access or RLS weakening is added; the Mini App uses the server-side Edge Function.
- The Edge Function is deployed with JWT gateway verification disabled only because it validates Telegram's signed initData itself.

## Required deployment configuration

- Deploy the Sello frontend with the new /telegram-mini route.
- Set Supabase Edge Function secret SALLOU_MINI_APP_URL to the HTTPS origin of that deployed frontend (the function also accepts the existing SALLOU_APP_URL as a fallback).
- Configure the central Telegram bot token in the Sello platform admin panel.
- Deploy telegram-mini-app and the updated telegram-webhook Edge Function.
- Existing company deep links remain unchanged.

The frontend is intentionally not deployed to Vercel by this change. Until the frontend route is deployed and the HTTPS URL secret is configured, the traditional Telegram bot conversation continues to work as before.