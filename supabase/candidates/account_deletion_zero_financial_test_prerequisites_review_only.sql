-- TEST ONLY / REVIEW ONLY / ROLLBACK ONLY. Exact five absent financial
-- catalog prerequisites for the ordinary-account delta. Production metadata
-- read 2026-12-29; no row contents, provider requests, RPC writers, backfills,
-- scheduler, production, activation or qualification. Independently approve
-- the exact isolated Test lane and revalidate pins before any installation.
-- Source: 20261019123000_atomic_stripe_webhook_claims.sql (table only);
-- 20261115195000_ambassador_refund_audit.sql (table/index only);
-- play_production_rtdn_review_only.sql (two table/index/dark singleton only);
-- subscription_events exact production column/constraint/RLS metadata.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path='';
DO $pre$
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN('subscription_events','stripe_webhook_event_claims','ambassador_refund_audit','play_production_notification_config','play_production_notifications')) <> 0
 OR to_regclass('public.ambassador_commissions') IS NULL
 OR to_regprocedure('hoopcheck_deletion_private.active_caller_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR to_regprocedure('public.is_current_user_admin_or_moderator()') IS NULL
 OR (SELECT md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||udt_schema||':'||udt_name||':'||is_nullable,E'\n' ORDER BY table_schema,table_name,ordinal_position)) FROM information_schema.columns WHERE table_schema='hoopcheck_billing' OR (table_schema='public' AND table_name ~ '^(subscriptions$|subscription_events$|stripe_|apple_memberships$|play_(account|purchase|fulfillment|membership|token|production_notif)|ambassador_)')) IS DISTINCT FROM 'ff9be20cdce89f5e245509ca58e8905e'
 THEN RAISE EXCEPTION 'Exact Test catalog prerequisite preflight held'; END IF;
END $pre$;
CREATE TABLE public.subscription_events (
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 stripe_event_id text NOT NULL,
 event_type text NOT NULL,
 payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT subscription_events_pkey PRIMARY KEY(id),
 CONSTRAINT subscription_events_stripe_event_id_key UNIQUE(stripe_event_id)
);
CREATE TABLE public.stripe_webhook_event_claims (
 stripe_event_id text PRIMARY KEY,
 event_type text NOT NULL,
 status text NOT NULL DEFAULT 'processing' CHECK(status IN('processing','processed','failed')),
 lease_expires_at timestamptz,
 claim_token uuid,
 last_error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stripe_webhook_event_claims_status_lease_idx ON public.stripe_webhook_event_claims(status,lease_expires_at);
CREATE TABLE public.ambassador_refund_audit (
 stripe_refund_id text PRIMARY KEY,
 stripe_charge_id text NOT NULL,
 commission_id uuid NOT NULL REFERENCES public.ambassador_commissions(id) ON DELETE RESTRICT,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 currency text NOT NULL CHECK(char_length(currency)=3),
 refund_status text NOT NULL,
 stripe_created_at timestamptz NOT NULL,
 observed_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT ambassador_refund_audit_refund_id_format CHECK(stripe_refund_id LIKE 're_%'),
 CONSTRAINT ambassador_refund_audit_charge_id_format CHECK(stripe_charge_id LIKE 'ch_%')
);
CREATE INDEX ambassador_refund_audit_commission_idx ON public.ambassador_refund_audit(commission_id,stripe_created_at);
CREATE TABLE public.play_production_notification_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO public.play_production_notification_config(singleton) VALUES(true);
CREATE TABLE public.play_production_notifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 subscription text NOT NULL CHECK(length(subscription)<=390),
 message_id text NOT NULL CHECK(message_id ~ '^[0-9]{1,64}$' OR (subscription='internal/freshness' AND message_id ~ '^[0-9a-f]{64}:[0-9]{8}$')),
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ready_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_id uuid,
 attempts smallint NOT NULL DEFAULT 0,
 finished_at timestamptz,
 UNIQUE(subscription,message_id)
);
CREATE INDEX play_prod_notice_ready ON public.play_production_notifications(ready_at,id) WHERE finished_at IS NULL;
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_webhook_event_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ambassador_refund_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_production_notification_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.play_production_notifications ENABLE ROW LEVEL SECURITY;

-- Shape and RLS match the actual production tables, except intentionally
-- narrower Test direct ACL. The zero census runs under the postgres-owned
-- private service RPC; no writer/client table access is needed here.
REVOKE ALL ON public.subscription_events,public.stripe_webhook_event_claims,public.ambassador_refund_audit,public.play_production_notification_config,public.play_production_notifications FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON SEQUENCE public.play_production_notifications_id_seq FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY hoopcheck_deletion_freeze ON public.subscription_events AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT hoopcheck_deletion_private.active_caller_session())) WITH CHECK ((SELECT hoopcheck_deletion_private.active_caller_session()));
CREATE POLICY hoopcheck_opted_in_mfa ON public.subscription_events AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));
CREATE POLICY subscription_events_admin_read ON public.subscription_events AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_current_user_admin_or_moderator());
CREATE POLICY hoopcheck_deletion_freeze ON public.stripe_webhook_event_claims AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT hoopcheck_deletion_private.active_caller_session())) WITH CHECK ((SELECT hoopcheck_deletion_private.active_caller_session()));
CREATE POLICY hoopcheck_opted_in_mfa ON public.stripe_webhook_event_claims AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));
CREATE POLICY hoopcheck_deletion_freeze ON public.ambassador_refund_audit AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT hoopcheck_deletion_private.active_caller_session())) WITH CHECK ((SELECT hoopcheck_deletion_private.active_caller_session()));
CREATE POLICY hoopcheck_opted_in_mfa ON public.ambassador_refund_audit AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));

DO $post$
DECLARE cols text; edges text;
BEGIN
 SELECT md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||udt_schema||':'||udt_name||':'||is_nullable,E'\n' ORDER BY table_schema,table_name,ordinal_position)) INTO cols
 FROM information_schema.columns WHERE table_schema='hoopcheck_billing' OR (table_schema='public' AND table_name ~ '^(subscriptions$|subscription_events$|stripe_|apple_memberships$|play_(account|purchase|fulfillment|membership|token|production_notif)|ambassador_)');
 WITH e AS (
 SELECT sn.nspname||'.'||s.relname||':'||c.conname||':'||tn.nspname||'.'||t.relname||':'||c.conkey::text||':'||c.confkey::text||':'||c.confdeltype::text||':'||c.convalidated::text||':'||c.condeferrable::text v
 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class s ON s.oid=c.conrelid JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace JOIN pg_catalog.pg_class t ON t.oid=c.confrelid JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
 WHERE c.contype='f' AND c.confrelid IN ('auth.users'::regclass,'public.profiles'::regclass) AND (sn.nspname='hoopcheck_billing' OR s.relname~'^(subscriptions|stripe_|apple_|play_|ambassador_)'))
 SELECT md5(string_agg(v,E'\n' ORDER BY v)) INTO edges FROM e;
 IF cols IS DISTINCT FROM '7e9dc10ee3292e611e2673459c9008af' OR edges IS DISTINCT FROM 'd1061b3827c5a5f1800f2f96779ed9fb'
 OR EXISTS(SELECT FROM public.subscription_events) OR EXISTS(SELECT FROM public.stripe_webhook_event_claims)
 OR EXISTS(SELECT FROM public.ambassador_refund_audit) OR EXISTS(SELECT FROM public.play_production_notifications)
 OR NOT EXISTS(SELECT FROM public.play_production_notification_config WHERE singleton AND NOT enabled)
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN('subscription_events','stripe_webhook_event_claims','ambassador_refund_audit','play_production_notification_config','play_production_notifications') AND c.relrowsecurity AND c.relowner='postgres'::regrole AND c.relacl::text='{postgres=arwdDxtm/postgres}')<>5
 THEN RAISE EXCEPTION 'Exact Test prerequisite postcondition held'; END IF;
END $post$;
ROLLBACK;
