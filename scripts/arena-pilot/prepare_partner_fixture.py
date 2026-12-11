#!/usr/bin/env python3
"""Compile a verified partner schedule into a rollback-only, isolated pilot rehearsal."""
import argparse
import datetime as dt
import json
import re
import sys
import uuid
from pathlib import Path
from prepare_pilot import validate, strict_object, sql_literal, verify_issuer_key, prepare, fail

FIELDS = {"pilot", "home_team_id", "away_team_id", "league_id", "partner_fixture_id", "partner_namespace"}

def validate_fixture(data, now=None):
    if not isinstance(data, dict) or set(data) != FIELDS:
        fail('Expected exact partner fixture fields')
    pilot = validate(data['pilot'], now)
    for k in ('home_team_id','away_team_id','league_id'):
        try:
            u=uuid.UUID(data[k])
            if str(u)!=data[k] or not u.int: fail('Invalid '+k)
        except (TypeError,AttributeError,ValueError): fail('Invalid '+k)
    if len({data['home_team_id'],data['away_team_id'],data['league_id'],pilot['game_id'],pilot['venue_id'],pilot['issuer_id']})!=6:
        fail('Canonical identities must be distinct')
    for k, pattern in [('partner_namespace',r'[a-z0-9][a-z0-9-]{0,47}'),('partner_fixture_id',r'[A-Za-z0-9][A-Za-z0-9._:-]{0,95}')]:
        if not isinstance(data[k],str) or not re.fullmatch(pattern,data[k]) or data[k].lower() in ('example','todo','unknown','placeholder','synthetic'):
            fail('Invalid '+k)
    return {**data,'pilot':pilot}

def compile_fixture(data, now=None):
    d=validate_fixture(data,now); p=d['pilot']
    g,h,a,l=(sql_literal(x)+'::uuid' for x in [p['game_id'],d['home_team_id'],d['away_team_id'],d['league_id']])
    tip=sql_literal(p['scheduled_at'])+'::timestamptz'; expiry=sql_literal(p['authorized_until'])+'::timestamptz'
    source=sql_literal('authorized-partner:'+d['partner_namespace']); ext=sql_literal(d['partner_fixture_id'])
    # All dynamic values in the DO body are UUIDs, UTC timestamps or restricted ASCII IDs.
    # Free text appears only in the existing enrollment INSERT, outside its dollar-quoted DO body.
    base=prepare(p,now)
    assert base.startswith('-- REVIEW ONLY') and base.endswith('ROLLBACK;\n')
    start=base.index('DO $pilot_guard$')
    guard=f'''DO $partner_guard$
BEGIN
 IF current_database() <> 'hoopcheck_arena_pilot_rehearsal' THEN
  RAISE EXCEPTION 'Disposable rehearsal database required'; END IF;
 IF clock_timestamp() >= {tip} OR {expiry} < {tip}+interval '4 hours' THEN
  RAISE EXCEPTION 'Fixture or authorization expired'; END IF;
 -- Serialize pilot insertion and duplicate examination on the disposable copy.
 LOCK TABLE public.fan_live_games IN SHARE ROW EXCLUSIVE MODE;
 IF NOT EXISTS (SELECT 1 FROM public.teams h JOIN public.teams a ON a.id={a}
 JOIN public.leagues l ON l.id={l} WHERE h.id={h} AND h.active IS TRUE AND a.active IS TRUE
 AND l.active IS TRUE AND h.league_id=l.id AND a.league_id=l.id
 AND h.basketball_type=l.basketball_type AND a.basketball_type=l.basketball_type
 FOR SHARE OF h,a,l) THEN RAISE EXCEPTION 'Canonical teams/league not confirmed'; END IF;
 IF EXISTS (SELECT 1 FROM public.fan_live_games f WHERE f.id={g}
 OR (f.provider_source={source} AND f.provider_game_id={ext})
 OR (((f.team_id={h} AND f.opponent_team_id={a}) OR (f.team_id={a} AND f.opponent_team_id={h}))
 AND (f.scheduled_at IS NULL OR abs(extract(epoch FROM (f.scheduled_at-{tip})))<=86400))
 OR (f.opponent_team_id IS NULL AND f.team_id IN ({h},{a}) AND (f.scheduled_at IS NULL OR abs(extract(epoch FROM (f.scheduled_at-{tip})))<=86400))) THEN
  RAISE EXCEPTION 'Possible duplicate: reconcile existing fixture instead'; END IF;
END $partner_guard$;
INSERT INTO public.fan_live_games(id,team_id,opponent_team_id,opponent_name,status,scheduled_at,league_id,league_name,country,provider_source,provider_game_id,provider_league_id,home_score,away_score,started_at,ends_at,period_label,score_updated_at)
SELECT {g},h.id,a.id,a.name,'scheduled',{tip},l.id,l.name,l.country,{source},{ext},NULL,NULL,NULL,NULL,NULL,NULL,NULL
FROM public.teams h CROSS JOIN public.teams a CROSS JOIN public.leagues l
WHERE h.id={h} AND a.id={a} AND l.id={l};
'''
    return base[:start]+guard+base[start:]

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('manifest',type=Path);p.add_argument('--issuer-public-key',required=True,type=Path);args=p.parse_args()
    try:
        with args.manifest.open('rb') as f: raw=f.read(32769)
        if len(raw)>32768: fail('Manifest too large')
        data=validate_fixture(json.loads(raw,object_pairs_hook=strict_object))
        with args.issuer_public_key.open('rb') as f: key=f.read(4097)
        verify_issuer_key(key,data['pilot']['issuer_public_key_fingerprint'])
        print(compile_fixture(data),end='')
    except (OSError,ValueError) as exc:
        print('Blocked: '+str(exc),file=sys.stderr);return 2
    return 0
if __name__=='__main__': sys.exit(main())
