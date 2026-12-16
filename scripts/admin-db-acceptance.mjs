import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const url = process.env.HOOPCHECK_ADMIN_ACCEPTANCE_URL;
if (process.env.HOOPCHECK_ADMIN_ACCEPTANCE_DISPOSABLE !== 'YES' || !url) throw Error('Explicit disposable local restore required');
const parsed = new URL(url);
if (!['postgres:','postgresql:'].includes(parsed.protocol) ||
    !['localhost','127.0.0.1','[::1]'].includes(parsed.hostname) ||
    !/^\/hoopcheck_acceptance(?:_[a-z0-9_]+)?$/.test(parsed.pathname) ||
    parsed.search || parsed.hash) throw Error('Only a named local hoopcheck_acceptance database is permitted');
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
const names = ['alert_preferences','announcement_controls','runtime_controls','push_delivery'];
const candidates = names.map(n => {
 const s=read('supabase/candidates/admin_'+n+'_review_only.sql');
 if ((s.match(/^BEGIN;\s*$/gm)||[]).length!==1 || (s.match(/^ROLLBACK;\s*$/gm)||[]).length!==1) throw Error('Unexpected transaction envelope: '+n);
 return s.replace(/^BEGIN;\s*$/m,'').replace(/^ROLLBACK;\s*$/m,'');
});
const sql=['BEGIN;','SET LOCAL lock_timeout = \'4s\';','SET LOCAL statement_timeout = \'30s\';',
read('scripts/admin-db-acceptance/preflight.sql'),...candidates,read('scripts/admin-db-acceptance/verify.sql'),'ROLLBACK;'].join('\n');
// Do not inherit libpq connection-routing options from the invoking shell.
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('PG')));
env.PGCONNECT_TIMEOUT='5';
const result=spawnSync('psql',['-X','--no-password','--dbname='+url,'-v','ON_ERROR_STOP=1','-f','-'],{input:sql,encoding:'utf8',maxBuffer:4*1024*1024,env,timeout:120000});
if(result.error)throw result.error;
if(result.status!==0){process.stderr.write(result.stderr||'Database rehearsal failed');process.exit(1);}
if(!/^ROLLBACK\s*$/m.test(result.stdout)||!result.stdout.includes('ADMIN_DB_ACCEPTANCE_OK'))throw Error('Rollback or acceptance marker unconfirmed');
console.log('Admin database acceptance: assertions passed and transaction rolled back.');
