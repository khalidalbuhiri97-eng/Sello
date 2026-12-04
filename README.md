# Sello SaaS

Bilingual Arabic/English multi-tenant WhatsApp AI sales and customer-support workspace.

## Stack
- React 19, Vite, TypeScript, Tailwind CSS
- Supabase Auth, Postgres, Row Level Security, Edge Functions
- Installable PWA web app (Android/iOS browser install)

## Setup
1. npm install
2. Copy .env.example to .env and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (publishable/anon key only).
3. npm run dev

## Security
OpenAI, Gemini, WhatsApp and Meta app secrets belong only in Supabase Edge Function secrets. Never put them in VITE_ variables or commit them. Tenant data is isolated by membership-based RLS.

## Current milestone
Email/password authentication, multi-tenant onboarding, tenant-scoped dashboard, leads/conversations/catalog views, Arabic/English RTL/LTR interface, PWA manifest and icon, subscription plans and usage database schema.

## Remaining integrations
WhatsApp webhook and send-message pipeline, AI orchestration and model selection, payment checkout/webhooks, native app packaging, push notifications, and end-to-end testing.
