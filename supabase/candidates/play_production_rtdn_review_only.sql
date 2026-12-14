-- Review-only production notice queue. No default activation or scheduler.
begin;
create table public.play_production_notification_config (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into public.play_production_notification_config(singleton) values(true);
create table public.play_production_notifications (
 id bigint generated always as identity primary key,
 subscription text not null check(length(subscription) <= 390),
 message_id text not null check(message_id ~ '^[0-9]{1,64}$' or (subscription='internal/freshness' and message_id ~ '^[0-9a-f]{64}:[0-9]{8}$')),
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 received_at timestamptz not null default clock_timestamp(),
 ready_at timestamptz not null default clock_timestamp(),
 lease_id uuid,
 attempts smallint not null default 0,
 finished_at timestamptz,
 unique(subscription,message_id)
);
create index play_prod_notice_ready on public.play_production_notifications(ready_at,id) where finished_at is null;
alter table public.play_production_notification_config enable row level security;
alter table public.play_production_notifications enable row level security;
revoke all on public.play_production_notification_config,public.play_production_notifications from public,anon,authenticated,service_role;

create function public.play_production_rtdn_enabled() returns boolean
language sql volatile security definer set search_path='' as $$
 select public.play_production_billing_enabled() and exists
 (select from public.play_production_notification_config where singleton and enabled)
$$;
create function public.play_enqueue_production_notice(p_subscription text,p_message text,p_fingerprint text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
 if not public.play_production_rtdn_enabled() or p_subscription is null or
   p_subscription !~ '^projects/[a-z][a-z0-9-]{4,62}/subscriptions/[A-Za-z][A-Za-z0-9._~-]{2,254}$'
   or p_message is null or p_message !~ '^[0-9]{1,64}$' or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then return false; end if;
 insert into public.play_production_notifications(subscription,message_id,fingerprint)
 values(p_subscription,p_message,p_fingerprint) on conflict(subscription,message_id) do nothing;
 return exists(select from public.play_production_notifications
    where subscription=p_subscription and message_id=p_message and fingerprint=p_fingerprint);
end $$;

create function public.play_lease_production_notice()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare n public.play_production_notifications;
 c public.play_purchase_claims;
begin
 if not public.play_production_rtdn_enabled() then return null; end if;
 -- Only one bounded maintenance statement per invocation.
 delete from public.play_production_notifications where id in
 (select id from public.play_production_notifications where received_at < clock_timestamp()-interval '14 days' limit 100);
 -- Scheduled worker invocations also refresh existing coverage before the
 -- membership source's 36-hour freshness deadline; monthly notices alone
 -- cannot keep otherwise-valid subscribers entitled.
 insert into public.play_production_notifications(subscription,message_id,fingerprint)
 select 'internal/freshness',m.fingerprint||':'||pg_catalog.to_char((clock_timestamp() at time zone 'UTC')::date,'YYYYMMDD'),m.fingerprint
 from public.play_memberships m
 where m.current_period_end>clock_timestamp() and m.verified_at<clock_timestamp()-interval '20 hours'
  and not exists(select from public.play_production_notifications q where q.fingerprint=m.fingerprint and q.finished_at is null)
  and not exists(select from public.play_production_notifications q where q.subscription='internal/freshness'
     and q.message_id=m.fingerprint||':'||pg_catalog.to_char((clock_timestamp() at time zone 'UTC')::date,'YYYYMMDD'))
  and not exists(select from public.account_deletion_requests d where d.user_id=m.user_id and d.status in ('pending','processing','failed'))
 order by m.verified_at,m.fingerprint limit 25
 on conflict(subscription,message_id) do nothing;
 select * into n from public.play_production_notifications
   where finished_at is null and ready_at<=clock_timestamp() and received_at >= clock_timestamp()-interval '14 days'
   order by ready_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 if n.attempts>=12 then
   update public.play_production_notifications set finished_at=clock_timestamp(),lease_id=null where id=n.id;
   return null;
 end if;
 update public.play_production_notifications set lease_id=gen_random_uuid(),attempts=n.attempts+1,ready_at=clock_timestamp()+interval '3 minutes'
 where id=n.id returning * into n;
 select * into c from public.play_purchase_claims where environment='production' and package_name='online.hoopcheck.app' and fingerprint=n.fingerprint;
 if not found then
   -- A legitimate notice can race the original owner-verified purchase; no new claim is made.
   update public.play_production_notifications set lease_id=null,ready_at=clock_timestamp()+interval '15 minutes' where id=n.id;
   return null;
 end if;
 if not exists(select from public.profiles where id=c.owner_id and coalesce(moderation_status,'') not in ('suspended','banned','removed'))
  or exists(select from public.account_deletion_requests where user_id=c.owner_id and status in ('pending','processing','failed'))
  or exists(select from public.play_token_supersessions where environment='production' and package_name='online.hoopcheck.app'
       and previous_fingerprint=n.fingerprint) then
  update public.play_production_notifications set finished_at=clock_timestamp(),lease_id=null where id=n.id;
  return null;
 end if;
 return jsonb_build_object('id',n.id,'lease',n.lease_id,'fingerprint',n.fingerprint,'owner',c.owner_id,
  'accountId',c.account_id,'productId',c.product_id,'basePlanId',c.base_plan_id,
  'credentialVersion',c.credential_version,'credentialEnvelope',c.credential_envelope);
end $$;

create function public.play_finish_production_notice(p_id bigint,p_lease uuid,p_owner uuid,p_fingerprint text,
 p_product text,p_plan text,p_state text,p_period timestamptz,p_auto boolean)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare n public.play_production_notifications;
 c public.play_purchase_claims;
 m public.play_memberships;
begin
 if not public.play_production_rtdn_enabled() then return false; end if;
 select * into n from public.play_production_notifications where id=p_id and lease_id=p_lease
  and fingerprint=p_fingerprint and finished_at is null and ready_at>clock_timestamp() for update;
 if not found then return false; end if;
 if p_state is null then
   update public.play_production_notifications set lease_id=null,ready_at=clock_timestamp()+interval '15 minutes' where id=n.id;
   return true;
 end if;
 if p_state not in ('entitled','inactive') or p_period is null then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hoopcheck-play-production-fulfill:'||p_fingerprint,0));
 select * into c from public.play_purchase_claims where environment='production' and package_name='online.hoopcheck.app'
   and fingerprint=p_fingerprint and owner_id=p_owner and product_id=p_product and base_plan_id=p_plan;
 if not found then return false; end if;
 select * into m from public.play_memberships where fingerprint=p_fingerprint and user_id=p_owner and product_id=p_product for update;
 -- A notice can refresh/shorten only an earlier confirmed source; it cannot
 -- create ownership, fulfill an unacknowledged purchase, or revive a superseded token.
 if not found then return false; end if;
 if not exists(select from public.profiles where id=p_owner and coalesce(moderation_status,'') not in ('suspended','banned','removed'))
  or exists(select from public.account_deletion_requests where user_id=p_owner and status in ('pending','processing','failed'))
  or exists(select from public.play_token_supersessions where environment='production' and package_name='online.hoopcheck.app'
       and previous_fingerprint=p_fingerprint and successor_fingerprint is not null) then
   update public.play_production_notifications set finished_at=clock_timestamp(),lease_id=null where id=n.id;
   return true;
 end if;
 -- Another newer purchase/user sync or lease updated the row during the
 -- provider read. Re-verify; never overwrite with potentially stale evidence.
 if m.updated_at >= n.ready_at-interval '3 minutes' then return false; end if;
 update public.play_memberships set
  current_period_end=case when p_state='entitled' then p_period else least(p_period,clock_timestamp()) end,
  cancel_at_period_end=coalesce(not p_auto,cancel_at_period_end),
  verified_at=clock_timestamp(),updated_at=clock_timestamp()
 where id=m.id;
 update public.play_production_notifications set finished_at=clock_timestamp(),lease_id=null where id=n.id;
 return true;
end $$;
revoke all on function public.play_production_rtdn_enabled(),
 public.play_enqueue_production_notice(text,text,text),public.play_lease_production_notice(),
 public.play_finish_production_notice(bigint,uuid,uuid,text,text,text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.play_production_rtdn_enabled(),
 public.play_enqueue_production_notice(text,text,text),public.play_lease_production_notice(),
 public.play_finish_production_notice(bigint,uuid,uuid,text,text,text,text,timestamptz,boolean) to service_role;
commit;
