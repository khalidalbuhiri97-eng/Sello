# Central Telegram Bot Architecture

## Product decision

Sello uses exactly one centrally managed Telegram bot for all tenant companies. Companies do not create separate bots and do not need Telegram Business.

The Telegram sender identity remains the central Sello bot. Telegram does not allow a bot to change its account name or avatar per private chat. Company identity is represented by:
- The tenant display name in Sello.
- A company-specific welcome message.
- An optional company logo sent as a photo when the customer starts from that company's link.
- AI replies written in the company's configured voice and based on that tenant's own catalog and knowledge.

## Customer journey

1. A tenant owner/admin opens **قنوات التواصل → Telegram**.
2. They save the company's display name, optional public logo URL, and welcome message.
3. Sello generates an opaque `telegram_start_key` for that tenant channel and persists the complete `telegram_deep_link` in the same `tenant_channels` row.
4. The company shares the stored deep link: `https://t.me/<central_bot_username>?start=<telegram_start_key>`. If the central bot is configured later, a database trigger fills the link automatically when its username is synchronized.
5. Telegram sends `/start <key>` to the one central bot.
6. The webhook resolves the key to a tenant channel and stores the chat-to-tenant route in the private schema.
7. Later messages from that Telegram private chat are saved under the resolved tenant, and the tenant AI or human agent replies through the same central bot.

## Platform administrator setup

1. Open **مدير المنصة → بوت Telegram المركزي**.
2. Paste the Bot Token created with BotFather.
3. Enter a Telegram webhook secret token (16–256 characters; letters, digits, underscore and hyphen only).
4. Select **حفظ وربط البوت المركزي**. Sello calls Telegram `getMe` and `setWebhook` and stores the bot username/id.
5. Tenant channels inherit the central bot username automatically.

The Bot Token is stored only in `private.central_telegram_bot_credentials`; it is never returned to the browser. The webhook secret is also stored in that private table. The per-chat tenant routing map is stored in `private.telegram_chat_routes`. Both tables have RLS enabled and no grants for public, anon, or authenticated roles.

## Tenant isolation

- Every deep-link key identifies one tenant channel.
- Each route stores `tenant_id` and `channel_id`.
- Leads, conversations, messages, AI knowledge lookups, and usage quotas remain tenant-scoped.
- Private Telegram groups are ignored; the integration accepts private chats only.
- Staff replies use the same central bot token and the existing tenant membership authorization.
- The legacy per-tenant Telegram token columns are retained for compatibility but are not used by the new central-bot flow.

## Important Telegram limitation

A single Telegram bot has one private chat thread per Telegram user. If a customer opens a different company's link in that same bot, the active tenant context for that chat switches to the newly selected company. Earlier conversations remain stored separately under their tenant IDs, but two company contexts cannot be active simultaneously inside one Telegram private chat.

## Operational state at implementation

- Database migrations: applied to the Sello Supabase project.
- Edge Functions: `telegram-webhook`, `send-manual-reply`, and `admin-meta-otp` updated and deployed.
- Existing Telegram channel rows: 2 rows have deep-link keys. Tenant owners/admins must save their company Telegram settings to activate each channel.
- Central Bot Token: not yet configured. Configure it in the platform admin panel after the frontend deployment.
- Vercel frontend deployment: blocked by the team's Vercel API deployment quota (the API returned `api-deployments-free-per-day`, retry after 24 hours or resolve the plan limit). The code is merged to `main`; the latest production deployment still points to the earlier commit until Vercel can build the new main revision.
