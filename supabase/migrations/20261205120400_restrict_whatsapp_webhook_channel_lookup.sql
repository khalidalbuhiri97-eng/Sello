REVOKE ALL ON FUNCTION public.lookup_channel_for_webhook(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_channel_for_webhook(text,text) TO service_role;