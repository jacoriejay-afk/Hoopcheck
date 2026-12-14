import unittest
import datetime as dt
import json
import hashlib
import subprocess
import os
from pathlib import Path
from unittest.mock import patch
from prepare_pilot import prepare, validate, strict_object, verify_issuer_key
from prepare_partner_fixture import compile_fixture, validate_fixture
from run_pg_rehearsal import clean_env, fixture

NOW=dt.datetime(2026,12,9,tzinfo=dt.timezone.utc)
BASE={"organization":"Fixture test organization","authorization_reference":"Agreement TEST-123","authorized_until":"2026-12-31T23:59:59Z","fixture_source_reference":"Schedule TEST-42","game_id":"11111111-1111-4111-8111-111111111111","venue_id":"22222222-2222-4222-8222-222222222222","venue_name":"Test court","issuer_id":"33333333-3333-4333-8333-333333333333","issuer_authorization_reference":"Issuer TEST-77","issuer_public_key_fingerprint":"a"*64,"scheduled_at":"2026-12-10T18:00:00Z"}
class PilotTests(unittest.TestCase):
    def change(self, **kw): return dict(BASE,**kw)
    def bad(self,**kw):
        with self.assertRaises(ValueError): validate(self.change(**kw),NOW)
    def test_valid(self): self.assertEqual(validate(BASE,NOW),BASE)
    def test_missing_field(self):
        with self.assertRaises(ValueError): validate({k:v for k,v in BASE.items() if k!='organization'},NOW)
    def test_extra_field(self): self.bad(enable=True)
    def test_duplicate_json_field(self):
        with self.assertRaises(ValueError): json.loads('{"x":1,"x":2}',object_pairs_hook=strict_object)
    def test_placeholder(self): self.bad(authorization_reference='TODO')
    def test_invalid_uuid(self): self.bad(game_id='bad')
    def test_duplicate_uuid(self): self.bad(issuer_id=BASE['venue_id'])
    def test_expired_rights(self): self.bad(authorized_until='2026-12-10T19:00:00Z')
    def test_past_game(self): self.bad(scheduled_at='2026-12-08T18:00:00Z')
    def test_invalid_timestamp(self): self.bad(scheduled_at='2026-02-30T18:00:00Z')
    def test_invalid_fingerprint(self): self.bad(issuer_public_key_fingerprint='0'*64)
    def test_control_chars(self): self.bad(venue_name='Court\nA')
    def test_sql_guard_disabled_rollback(self):
        out=prepare(BASE,NOW)
        self.assertIn("current_database() <> 'hoopcheck_arena_pilot_rehearsal'",out)
        self.assertEqual(out.count(',false);'),2)
        self.assertTrue(out.endswith('ROLLBACK;\n'))
        self.assertNotIn('COMMIT;',out)
        self.assertIn("status='scheduled' AND scheduled_at=",out)
    def test_real_ed25519_public_key_fingerprint(self):
        private=subprocess.run(['openssl','genpkey','-algorithm','ED25519'],capture_output=True,check=True).stdout
        pem=subprocess.run(['openssl','pkey','-pubout'],input=private,capture_output=True,check=True).stdout
        der=subprocess.run(['openssl','pkey','-pubin','-outform','DER'],input=pem,capture_output=True,check=True).stdout
        digest=hashlib.sha256(der).hexdigest()
        verify_issuer_key(pem,digest)
        with self.assertRaises(ValueError): verify_issuer_key(pem,'0'*64)
        with self.assertRaises(ValueError): verify_issuer_key(private,digest)
    def test_invalid_public_key(self):
        with self.assertRaises(ValueError): verify_issuer_key(b'-----BEGIN PUBLIC KEY-----\nnot-a-key', 'a'*64)
    def test_sql_quote(self):
        out=prepare(self.change(venue_name="O'Brien Court"),NOW)
        self.assertIn("'O''Brien Court'",out)

FIXTURE={'pilot':BASE,'home_team_id':'44444444-4444-4444-8444-444444444444','away_team_id':'55555555-5555-4555-8555-555555555555','league_id':'66666666-6666-4666-8666-666666666666','partner_fixture_id':'2026-G42','partner_namespace':'club-pilot'}
class PartnerTests(unittest.TestCase):
    def bad(self,**kw):
        with self.assertRaises(ValueError):validate_fixture(dict(FIXTURE,**kw),NOW)
    def test_valid(self):self.assertEqual(validate_fixture(FIXTURE,NOW),FIXTURE)
    def test_duplicate_team(self):self.bad(away_team_id=FIXTURE['home_team_id'])
    def test_duplicate_canonical_identity(self):self.bad(league_id=BASE['game_id'])
    def test_wrong_id(self):self.bad(home_team_id='wrong')
    def test_extra_field(self):self.bad(status='live')
    def test_unapproved_namespace_placeholder(self):self.bad(partner_namespace='unknown')
    def test_injection_namespace(self):self.bad(partner_namespace="x');COMMIT;--")
    def test_injection_fixture_id(self):self.bad(partner_fixture_id='$partner_guard$')
    def test_expired(self):self.bad(pilot=dict(BASE,authorized_until='2026-12-10T18:00:00Z'))
    def test_database_guard_before_insert(self):
        sql=compile_fixture(FIXTURE,NOW);self.assertLess(sql.index('current_database()'),sql.index('INSERT INTO public.fan_live_games'));self.assertEqual(sql.count('BEGIN;'),1);self.assertTrue(sql.endswith('ROLLBACK;\n'));self.assertNotIn('COMMIT;',sql)
    def test_duplicate_guard_and_canonical_teams(self):
        sql=compile_fixture(FIXTURE,NOW);self.assertIn('LOCK TABLE public.fan_live_games IN SHARE ROW EXCLUSIVE MODE',sql);self.assertIn('Possible duplicate',sql);self.assertIn('f.opponent_team_id IS NULL',sql);self.assertIn('f.team_id=',sql);self.assertIn('h.league_id=l.id AND a.league_id=l.id',sql)
    def test_no_scores_or_active_issuer(self):
        sql=compile_fixture(FIXTURE,NOW);self.assertIn("'authorized-partner:club-pilot','2026-G42',NULL,NULL,NULL,NULL,NULL,NULL,NULL",sql);self.assertEqual(sql.count(',false);'),2);self.assertLess(sql.index('INSERT INTO public.fan_live_games'),sql.index('INSERT INTO public.native2_arena_game_venues'))
    def test_free_text_remains_outside_dollar_quote(self):
        sql=compile_fixture(dict(FIXTURE,pilot=dict(BASE,venue_name="O'Brien $pilot_guard$ Court")),NOW);self.assertIn("'O''Brien $pilot_guard$ Court'",sql);self.assertIn('VALUES (',sql)

class RunnerTests(unittest.TestCase):
    def test_remote_pg_configuration_removed(self):
        with patch.dict(os.environ,{'PGHOST':'remote.example','PGPASSWORD':'secret','PGSERVICE':'production','PGOPTIONS':'-c bad=1'},clear=True):
            env=clean_env(Path('/tmp/local-private'))
            self.assertEqual(env['PGHOST'],'/tmp/local-private');self.assertEqual(env['PGDATABASE'],'hoopcheck_arena_pilot_rehearsal');self.assertNotIn('PGPASSWORD',env);self.assertNotIn('PGSERVICE',env);self.assertNotIn('PGOPTIONS',env)
    def test_fresh_fixture_can_compile(self):
        f=fixture('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666')
        self.assertTrue(compile_fixture(f).endswith('ROLLBACK;\n'))
if __name__=='__main__': unittest.main()
