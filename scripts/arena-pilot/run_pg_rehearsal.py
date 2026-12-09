#!/usr/bin/env python3
"""Run generated partner SQL in a fresh local PostgreSQL cluster, never a hosted DB."""
import argparse, datetime as dt, hashlib, os, pathlib, shutil, subprocess, sys, tempfile, uuid
from prepare_partner_fixture import compile_fixture
from prepare_pilot import sql_literal

DB='hoopcheck_arena_pilot_rehearsal'
TOOLS=('initdb','pg_ctl','psql','createdb')
SCHEMA='''CREATE TABLE public.leagues(id uuid PRIMARY KEY,name text NOT NULL,country text,active boolean,basketball_type text);
CREATE TABLE public.teams(id uuid PRIMARY KEY,name text NOT NULL,league_id uuid REFERENCES public.leagues(id),active boolean,basketball_type text);
CREATE TABLE public.fan_live_games(id uuid PRIMARY KEY,team_id uuid NOT NULL REFERENCES public.teams(id),opponent_team_id uuid REFERENCES public.teams(id),opponent_name text NOT NULL,status text NOT NULL CHECK(status IN ('scheduled','live','final','cancelled','canceled','postponed','abandoned')),scheduled_at timestamptz,league_id uuid REFERENCES public.leagues(id),league_name text,country text,provider_source text,provider_game_id text,provider_league_id bigint,home_score integer,away_score integer,started_at timestamptz,ends_at timestamptz,period_label text,score_updated_at timestamptz,UNIQUE(provider_source,provider_game_id));
CREATE TABLE public.native2_arena_game_venues(game_id uuid PRIMARY KEY REFERENCES public.fan_live_games(id),venue_id uuid NOT NULL,venue_name text NOT NULL,source_reference text NOT NULL,enabled boolean NOT NULL DEFAULT false);
CREATE TABLE public.native2_arena_attestation_issuers(id uuid PRIMARY KEY,venue_id uuid NOT NULL,enabled boolean NOT NULL DEFAULT false);
'''

def find_tools():
    result={name:shutil.which(name) for name in TOOLS}
    pgconfig=shutil.which('pg_config')
    if pgconfig:
        bindir=subprocess.run([pgconfig,'--bindir'],capture_output=True,text=True,check=True).stdout.strip()
        for name in TOOLS:
            candidate=pathlib.Path(bindir)/name
            if not result[name] and candidate.is_file() and os.access(candidate,os.X_OK): result[name]=str(candidate)
    if not all(result.values()): raise RuntimeError('Missing local PostgreSQL executables: '+', '.join(k for k,v in result.items() if not v))
    return result

def clean_env(socket):
    env={k:v for k,v in os.environ.items() if not k.startswith('PG')}
    env.update(PGHOST=str(socket),PGPORT='5432',PGUSER='arena_rehearsal',PGDATABASE=DB,PGCONNECT_TIMEOUT='3')
    return env

def fixture(home,away,league):
    now=dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    fmt=lambda x:x.strftime('%Y-%m-%dT%H:%M:%SZ')
    return {'home_team_id':home,'away_team_id':away,'league_id':league,'partner_namespace':'local-rehearsal','partner_fixture_id':str(uuid.uuid4()),'pilot':{'organization':'Local test league','authorization_reference':'Local rehearsal test only','authorized_until':fmt(now+dt.timedelta(days=2)),'fixture_source_reference':'Local test schedule','game_id':str(uuid.uuid4()),'venue_id':str(uuid.uuid4()),'venue_name':'Local test court','issuer_id':str(uuid.uuid4()),'issuer_authorization_reference':'Local rehearsal test issuer','issuer_public_key_fingerprint':'a'*64,'scheduled_at':fmt(now+dt.timedelta(hours=8))}}

def run(args):
    tools=find_tools()
    if hasattr(os,'geteuid') and os.geteuid()==0: raise RuntimeError('Run as an unprivileged local OS user; initdb refuses root')
    schema=None
    if args.schema:
        if not args.sha256: raise RuntimeError('Provide the independently recorded SHA-256 for the sanitized SQL snapshot')
        schema=args.schema.read_bytes()
        if hashlib.sha256(schema).hexdigest()!=args.sha256.lower(): raise RuntimeError('Snapshot hash mismatch')
    with tempfile.TemporaryDirectory(prefix='hc-arena-') as td:
        root=pathlib.Path(td); sock=root/'socket'; sock.mkdir(mode=0o700); data=root/'db'
        env=clean_env(sock)
        def call(name,*argv,**kwargs):
            return subprocess.run([tools[name],*argv],env=env,check=True,text=True,capture_output=True,timeout=120,**kwargs)
        call('initdb','-D',str(data),'-U','arena_rehearsal','--auth-local=trust','--auth-host=reject','--no-locale')
        call('pg_ctl','-D',str(data),'-l',str(root/'server.log'),'-o',f"-c listen_addresses='' -c unix_socket_directories={sock}",'-w','start')
        try:
            call('createdb',DB)
            def sql(s, expect=None):
                try:
                    result=call('psql','-X','-w','-v','ON_ERROR_STOP=1','-At','-d',DB,'-f','-',input=s)
                except subprocess.CalledProcessError as e:
                    if expect and expect in e.stderr: return ''
                    raise RuntimeError('Local PostgreSQL check failed: '+e.stderr[-1600:]) from e
                if expect: raise RuntimeError('Expected rejection did not occur: '+expect)
                return result.stdout.strip()
            if schema is not None:
                sql(schema.decode('utf-8'))
                mode='SANITIZED SNAPSHOT (not automatically production-equivalent)'
            else:
                sql(SCHEMA)
                h,a,l=[str(uuid.uuid4()) for _ in range(3)]
                sql(f"INSERT INTO public.leagues VALUES ('{l}','Local League','Local',true,'men'); INSERT INTO public.teams VALUES ('{h}','Local Home','{l}',true,'men'),('{a}','Local Away','{l}',true,'men');")
                mode='SYNTHETIC SCHEMA'
            row=sql("SELECT h.id||'|'||a.id||'|'||l.id FROM public.teams h JOIN public.teams a ON a.league_id=h.league_id AND a.id<>h.id JOIN public.leagues l ON l.id=h.league_id WHERE h.active IS TRUE AND a.active IS TRUE AND l.active IS TRUE AND h.basketball_type=l.basketball_type AND a.basketball_type=l.basketball_type LIMIT 1;")
            if not row: raise RuntimeError('Snapshot requires two eligible canonical teams in one league')
            f=fixture(*row.split('|')); p=f['pilot']; gid=p['game_id']; iid=p['issuer_id']; h=f['home_team_id']; a=f['away_team_id']; tip=p['scheduled_at']
            script=compile_fixture(f)
            sql(script)
            count=sql(f"SELECT (SELECT count(*) FROM public.fan_live_games WHERE id='{gid}')+(SELECT count(*) FROM public.native2_arena_game_venues WHERE game_id='{gid}')+(SELECT count(*) FROM public.native2_arena_attestation_issuers WHERE id='{iid}');")
            if count!='0': raise RuntimeError('Rollback left pilot rows')
            print('PASS: generated partner enrollment SQL executes; all three staged rows roll back')
            sql(f"INSERT INTO public.fan_live_games(id,team_id,opponent_team_id,opponent_name,status,scheduled_at) VALUES (gen_random_uuid(),'{a}','{h}','Local duplicate','scheduled','{tip}');")
            sql(script,expect='Possible duplicate: reconcile existing fixture instead')
            print('PASS: reversed fixture duplicate rejected')
            wrong=dict(f,away_team_id=str(uuid.uuid4()))
            sql(compile_fixture(wrong),expect='Canonical teams/league not confirmed')
            print('PASS: unknown canonical team rejected')
            print('3/3 PostgreSQL checks passed; mode:',mode)
        finally:
            call('pg_ctl','-D',str(data),'-m','immediate','-w','stop')

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--schema',type=pathlib.Path,help='Independently reviewed, sanitized plain SQL snapshot with two canonical teams; never a raw private production dump');ap.add_argument('--sha256');args=ap.parse_args()
    try:run(args)
    except (OSError,RuntimeError,subprocess.SubprocessError,ValueError) as e:
        print('BLOCKED:',e,file=sys.stderr);return 2
    return 0
if __name__=='__main__':sys.exit(main())
