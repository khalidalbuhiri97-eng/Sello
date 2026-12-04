insert into public.tenant_channels(tenant_id,platform,display_name,phone_number_id,connection_status,is_active)
select w.tenant_id,'whatsapp',coalesce(w.verified_name,w.display_phone_number,'WhatsApp'),w.whatsapp_phone_id,
 case when w.is_active then 'pending' else 'disconnected' end,w.is_active
from public.whatsapp_channels w
on conflict(tenant_id,platform) do update set
 phone_number_id=coalesce(public.tenant_channels.phone_number_id,excluded.phone_number_id),
 display_name=case when public.tenant_channels.display_name='' then excluded.display_name else public.tenant_channels.display_name end,
 updated_at=now();
insert into private.tenant_channel_credentials(channel_id,tenant_id,access_token)
select c.id,c.tenant_id,old.whatsapp_access_token
from public.tenant_channels c
join public.whatsapp_channels w on w.tenant_id=c.tenant_id and w.whatsapp_phone_id=c.phone_number_id
join private.whatsapp_credentials old on old.channel_id=w.id and old.tenant_id=w.tenant_id
where c.platform='whatsapp'
on conflict(channel_id) do update set access_token=coalesce(private.tenant_channel_credentials.access_token,excluded.access_token),updated_at=now();