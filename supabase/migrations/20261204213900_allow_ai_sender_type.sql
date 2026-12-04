-- Extend the existing sender_type constraint without changing existing values.
-- This allows Telegram AI replies to be stored explicitly as sender_type='ai'.
alter table public.messages drop constraint if exists messages_sender_type_check;
alter table public.messages
  add constraint messages_sender_type_check
  check (sender_type = any (array['customer','agent','human','system','ai']::text[]));
