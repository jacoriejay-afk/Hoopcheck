-- Actual helper predicates from the rollback-only Story provider-cycle candidate.
-- Pure synthetic read-only cases; no app tables, functions, identities or provider traffic.
WITH windows(name,p_anchor_month,p_cycle_start,p_cycle_end,p_verified_at,p_verified_until,p_now,expected) AS (VALUES
('valid','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,true),
('no_cycle_start','2026-12-01'::date,NULL::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('no_cycle_end','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,NULL::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('no_verified_at','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,NULL::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('no_expiry','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,NULL::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('no_anchor',NULL::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('future_evidence','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:20:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('expired','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T00:05:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('exact_runtime_margin','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T00:25:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('beyond_24h','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-29T00:01:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('evidence_before_cycle','2026-12-01'::date,'2026-12-28T00:05:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('expiry_crosses_cycle','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-28T00:50:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('cycle_boundary_margin','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-28T00:25:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T00:25:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('cycle_too_long','2026-12-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2027-01-09T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('calendar_rollover','2026-12-01'::date,'2026-12-30T00:00:00Z'::timestamptz,'2027-01-30T00:00:00Z'::timestamptz,'2026-12-31T23:30:00Z'::timestamptz,'2027-01-01T00:30:00Z'::timestamptz,'2026-12-31T23:50:00Z'::timestamptz,false),
('wrong_anchor','2026-11-01'::date,'2026-11-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-28T00:00:00Z'::timestamptz,'2026-12-28T01:00:00Z'::timestamptz,'2026-12-28T00:10:00Z'::timestamptz,false),
('valid_after_provider_rollover','2026-12-01'::date,'2026-12-30T00:00:00Z'::timestamptz,'2027-01-30T00:00:00Z'::timestamptz,'2026-12-30T00:00:00Z'::timestamptz,'2026-12-30T01:00:00Z'::timestamptz,'2026-12-30T00:10:00Z'::timestamptz,true)
), caps(name,p_used,p_egress,p_output_used,p_output,p_egress_cap,p_output_cap,expected) AS (VALUES
('fits',0::numeric,52428800::numeric,0::numeric,0::numeric,52428800::numeric,53477376::numeric,true),
('prior_cycle_reservation_blocks',52428800::numeric,52428800::numeric,0::numeric,0::numeric,52428800::numeric,53477376::numeric,false),
('inclusive_exact',52428800::numeric,105906176::numeric,0::numeric,53477376::numeric,158334976::numeric,53477376::numeric,true),
('egress_one_byte_over',52428801::numeric,105906176::numeric,0::numeric,53477376::numeric,158334976::numeric,53477376::numeric,false),
('output_held',0::numeric,105906176::numeric,53477376::numeric,53477376::numeric,158334976::numeric,53477376::numeric,false),
('null_budget',0::numeric,52428800::numeric,0::numeric,0::numeric,NULL::numeric,53477376::numeric,false),
('negative_used',-1::numeric,52428800::numeric,0::numeric,0::numeric,52428800::numeric,53477376::numeric,false),
('zero_egress',0::numeric,0::numeric,0::numeric,0::numeric,52428800::numeric,53477376::numeric,false),
('no_storage_cap',0::numeric,52428800::numeric,0::numeric,0::numeric,52428800::numeric,0::numeric,false)
), checked AS (
 SELECT name,expected,coalesce(
 p_anchor_month=(date_trunc('month',p_now AT TIME ZONE 'UTC'))::date
 AND (date_trunc('month',(p_now+interval '15 minutes') AT TIME ZONE 'UTC'))::date=p_anchor_month
 AND p_cycle_start<=p_verified_at AND p_verified_at<=p_now
 AND p_cycle_end>p_cycle_start AND p_cycle_end<=p_cycle_start+interval '840 hours'
 AND p_verified_until>p_verified_at AND p_verified_until<=p_verified_at+interval '24 hours'
 AND p_verified_until<=p_cycle_end AND p_now+interval '15 minutes'<p_verified_until
 AND p_now+interval '15 minutes'<p_cycle_end,false) AS actual FROM windows
 UNION ALL SELECT name,expected,coalesce(p_used>=0 AND p_egress>0 AND p_output_used>=0 AND p_output>=0
 AND p_egress_cap>0 AND p_output_cap>0
 AND p_used+p_egress<=p_egress_cap AND p_output_used+p_output<=p_output_cap,false) AS actual FROM caps
) SELECT count(*) AS total,count(*) FILTER (WHERE actual IS NOT DISTINCT FROM expected) AS passed,
 coalesce(jsonb_agg(name ORDER BY name) FILTER (WHERE actual IS DISTINCT FROM expected),'[]'::jsonb) AS failures FROM checked;
