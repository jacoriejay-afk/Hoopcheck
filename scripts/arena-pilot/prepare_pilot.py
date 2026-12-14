#!/usr/bin/env python3
"""Offline review-only enrollment generator; never connects to a database."""
import argparse
import datetime as dt
import json
import hashlib
import subprocess
import re
import sys
import uuid
from pathlib import Path

UTC = dt.timezone.utc
FIELDS = {"organization", "authorization_reference", "authorized_until", "fixture_source_reference", "game_id", "venue_id", "venue_name", "issuer_id", "issuer_authorization_reference", "issuer_public_key_fingerprint", "scheduled_at"}

def fail(message):
    raise ValueError(message)

def strict_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            fail(f"Duplicate field: {key}")
        result[key] = value
    return result

def time_value(value, key):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", value):
        fail(f"{key} must be a UTC timestamp YYYY-MM-DDTHH:MM:SSZ")
    try:
        return dt.datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
    except ValueError:
        fail(f"Invalid {key}")

def validate(data, now=None):
    now = now or dt.datetime.now(UTC)
    if not isinstance(data, dict) or set(data) != FIELDS:
        fail("Manifest must contain exactly the documented fields")
    for key, length in {"organization":160,"authorization_reference":300,"fixture_source_reference":300,"venue_name":160,"issuer_authorization_reference":300}.items():
        value = data[key]
        if not isinstance(value,str) or not value or value != value.strip() or len(value)>length or any(ord(c)<32 or ord(c)==127 for c in value):
            fail(f"Invalid {key}")
        if re.search(r"\b(?:placeholder|todo|example|synthetic|unknown|replace\s+me)\b",value,re.I):
            fail(f"Unresolved placeholder in {key}")
    for key in ("game_id", "venue_id", "issuer_id"):
        try:
            value=uuid.UUID(data[key])
            if str(value)!=data[key] or value.int==0:
                fail(f"Invalid {key}")
        except (ValueError, AttributeError, TypeError):
            fail(f"Invalid {key}")
    if len({data[k] for k in ("game_id","venue_id","issuer_id")}) != 3:
        fail("Game, venue and issuer identities must be distinct")
    if not isinstance(data["issuer_public_key_fingerprint"],str) or not re.fullmatch(r"[0-9a-f]{64}",data["issuer_public_key_fingerprint"]) or data["issuer_public_key_fingerprint"]=="0"*64:
        fail("Issuer key fingerprint must be a nonzero lowercase SHA-256 digest of the approved Ed25519 public key's DER SPKI bytes")
    tipoff=time_value(data["scheduled_at"],"scheduled_at")
    expiry=time_value(data["authorized_until"],"authorized_until")
    if tipoff < now or tipoff > now+dt.timedelta(days=90):
        fail("Pilot game must be upcoming within 90 days")
    if expiry < tipoff+dt.timedelta(hours=4):
        fail("Authorization must cover the full pilot game window")
    return dict(data)

def verify_issuer_key(public_key, expected_fingerprint):
    if not isinstance(public_key,bytes) or len(public_key)>4096 or not public_key.startswith(b"-----BEGIN PUBLIC KEY-----"):
        fail("Approved issuer must provide a PEM public key, never a private key")
    try:
        result=subprocess.run(["openssl","pkey","-pubin","-outform","DER"],input=public_key,capture_output=True,timeout=5,check=True)
    except (OSError,subprocess.SubprocessError):
        fail("Unable to parse issuer public key with OpenSSL")
    der=result.stdout
    if len(der)!=44 or not der.startswith(bytes.fromhex("302a300506032b6570032100")):
        fail("Issuer public key must be Ed25519 SPKI")
    if hashlib.sha256(der).hexdigest()!=expected_fingerprint:
        fail("Issuer public key fingerprint mismatch")

def sql_literal(value):
    return "'" + value.replace("'", "''") + "'"

def prepare(data, now=None):
    d=validate(data,now)
    g,v,i=(sql_literal(d[k])+"::uuid" for k in ("game_id","venue_id","issuer_id"))
    name,ref=map(sql_literal,(d["venue_name"],d["fixture_source_reference"]))
    tip=sql_literal(d["scheduled_at"])+"::timestamptz"
    expiry=sql_literal(d["authorized_until"])+"::timestamptz"
    # Fixed transaction guard; never updates an existing mapping, never enables a row.
    return f"""-- REVIEW ONLY. Run on a disposable production-schema copy, not hosted production.
-- Authorization references and fingerprint require independent human verification.
-- This package neither proves rights nor authenticates an issuer's public key.
BEGIN;
SET LOCAL standard_conforming_strings = on;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
DO $pilot_guard$
BEGIN
 IF current_database() <> 'hoopcheck_arena_pilot_rehearsal' THEN
   RAISE EXCEPTION 'Disposable rehearsal database required';
 END IF;
 IF clock_timestamp() >= {tip} OR {expiry} < {tip} + interval '4 hours' THEN
   RAISE EXCEPTION 'Fixture or authorization expired';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.fan_live_games WHERE id={g} AND status='scheduled' AND scheduled_at={tip} FOR SHARE) THEN
   RAISE EXCEPTION 'Exact canonical scheduled fixture not found';
 END IF;
 IF EXISTS (SELECT 1 FROM public.native2_arena_game_venues WHERE game_id={g}) OR
    EXISTS (SELECT 1 FROM public.native2_arena_attestation_issuers WHERE id={i}) THEN
   RAISE EXCEPTION 'Existing mapping or issuer: independent reconciliation required';
 END IF;
END $pilot_guard$;
INSERT INTO public.native2_arena_game_venues(game_id,venue_id,venue_name,source_reference,enabled)
VALUES ({g},{v},{name},{ref},false);
INSERT INTO public.native2_arena_attestation_issuers(id,venue_id,enabled)
VALUES ({i},{v},false);
DO $pilot_guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.native2_arena_game_venues WHERE game_id={g} AND venue_id={v} AND enabled IS FALSE)
 OR NOT EXISTS(SELECT 1 FROM public.native2_arena_attestation_issuers WHERE id={i} AND venue_id={v} AND enabled IS FALSE) THEN
   RAISE EXCEPTION 'Disabled staging verification failed';
 END IF;
END $pilot_guard$;
ROLLBACK;
"""

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest',type=Path)
    parser.add_argument('--issuer-public-key',required=True,type=Path,help='Independently approved Ed25519 public PEM')
    args=parser.parse_args()
    try:
        with args.manifest.open('rb') as f:
            raw=f.read(16385)
        if len(raw)>16384: fail('Manifest exceeds 16 KiB')
        data=json.loads(raw,object_pairs_hook=strict_object)
        validated=validate(data)
        with args.issuer_public_key.open('rb') as f:
            public_key=f.read(4097)
        verify_issuer_key(public_key,validated['issuer_public_key_fingerprint'])
        print(prepare(validated),end='')
    except (OSError,ValueError) as e:
        print(f'Blocked: {e}',file=sys.stderr)
        return 2
    return 0

if __name__=='__main__':
    sys.exit(main())
