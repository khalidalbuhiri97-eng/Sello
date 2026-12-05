# Tenant Bot Persona and Central Telegram

## What changed

- Tenant-specific bot display name, agent name, role, brand voice, theme color, welcome message, logo and welcome-card background.
- The central Telegram bot resolves both the existing telegram_start_key and the additional tenant alias telegram_store_code.
- Existing deep links remain valid. The new alias supports:
  - https://t.me/CoS00bot?start=nomow_acc
  - https://t.me/CoS00bot?start=workspace-nomow_acc
- A company start sends a photo card when a public image URL exists, otherwise a text greeting, with catalog, quote and direct-contact inline actions.
- Callback payloads are bound to the originating tenant. Old buttons from a different company cannot read the current tenant's catalog.
- Telegram context is limited to the latest eight messages of the same tenant conversation. WhatsApp and email retain their existing context window.
- The shared AI agent includes the tenant's refined persona while keeping catalog/document grounding and anti-hallucination rules.
- Existing atomic quota reservation/finalization RPCs are reused; successful Gemini replies are finalized as usage, failed calls release the reservation.
- WhatsApp remains on the existing Meta Cloud API path. Its inbox now uses WhatsApp-style chat background and outgoing/incoming bubble colors.

## Supabase functions

- telegram-webhook: deployed with JWT verification disabled as required for Telegram webhooks; it validates Telegram's configured webhook secret.
- refine-bot-persona: deployed with JWT verification enabled. It also verifies the caller's user session and requires tenant owner/admin membership before calling Gemini 2.5 Flash.
- Telegram webhook registration now includes callback_query so inline actions work. The webhook also refreshes this allowed-update list when a company opens its /start link.

## Secrets and configuration

Required server-side secrets:
- GEMINI_API_KEY: Google Gemini API key used by the shared agent and persona refinement.
- SUPABASE_URL: Supabase project URL.
- SUPABASE_SERVICE_ROLE_KEY: server-only service role key; never expose it in browser code.

Telegram credential note:
- This project already stores the central bot token and webhook secret in the private central Telegram credentials table and retrieves them through a restricted server RPC. Therefore TELEGRAM_BOT_TOKEN is not required as a duplicate Edge Function secret in this architecture. Continue managing the central token through the platform admin setup; do not put it in frontend environment variables.

## Storage

The existing tenant-logos bucket is reused for company logos and Telegram welcome-card backgrounds. Uploaded assets are stored under a tenant-scoped path.

## Company demo data

The existing tenant record for شركة نمو was updated in place to شركة نمو للأنظمة المحاسبية. Its existing store_code and prior Telegram deep link were preserved. The additional alias is nomow_acc. Four catalog entries and one training/policy document were seeded idempotently.

## Safe schema approach

The migration only adds nullable/defaulted columns and indexes. It does not rename or delete existing tables or columns, change existing column types, or remove existing Telegram/WhatsApp routes. Because the existing store_code has a format constraint requiring store_..., telegram_store_code is used as a separate Telegram-only alias rather than changing that constraint.
