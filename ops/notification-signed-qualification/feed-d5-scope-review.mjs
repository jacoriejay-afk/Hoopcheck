// Review-only; no network, CLI, live execution, credential discovery or automatic gate changes.
export function composeFeedD5ScopeReview(m,phase) {
  const req=(ok,msg='Feed/D5 fixture manifest held')=>{if(!ok)throw new Error(msg)};
  const exact=(o,k)=>req(o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join('|')===k.slice().sort().join('|'));
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const u=v=>{req(typeof v==='string'&&UUID.test(v));return `'${v}'::uuid`};
  const lit=v=>`'${String(v).replaceAll("'","''")}'`;
  const distinct=l=>req(new Set(l).size===l.length);
  const md=v=>{req(typeof v==='string'&&/^[0-9a-f]{32}$/.test(v));return lit(v)};
  const source='source', read='read', restoreSource='restore-source', restoreRead='restore-read';
  req([source,read,restoreSource,restoreRead].includes(phase));
  exact(m,['project','permit','expiresAt','actors','post','checks','notices','installedPolicyPin']);
  req(m.project==='oibsppyngtbfaitlxlvl');const permit=u(m.permit);
  req(typeof m.expiresAt==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d\d\dZ$/.test(m.expiresAt)&&new Date(m.expiresAt).toISOString()===m.expiresAt);
  const expires=lit(m.expiresAt)+'::timestamptz';
  req(Array.isArray(m.actors)&&m.actors.length===3);
  for(const a of m.actors){exact(a,['slot','owner','session']);req(['A','B','C'].includes(a.slot));u(a.owner);u(a.session)}
  distinct(m.actors.map(a=>a.slot));distinct(m.actors.map(a=>a.owner));distinct(m.actors.map(a=>a.session));
  const a=m.actors.find(x=>x.slot==='A'),b=m.actors.find(x=>x.slot==='B');
  const post=u(m.post);
  req(Array.isArray(m.checks)&&m.checks.length>=1&&m.checks.length<=2);m.checks.forEach(u);distinct(m.checks);
  req(Array.isArray(m.notices)&&m.notices.length<=8);
  const mapping={feed_post_check:'hoopfeed_check_alert_private.source',feed_post_comment:'hoopfeed_comment_alert_private.source',feed_post_reply:'hoopfeed_comment_alert_private.source'};
  for(const n of m.notices){exact(n,['id','owner','type','sourceId']);u(n.id);u(n.owner);u(n.sourceId);req(Object.hasOwn(mapping,n.type)&&[a.owner,b.owner].includes(n.owner));if(n.type==='feed_post_check')req(n.owner===b.owner&&m.checks.includes(n.sourceId));}
  distinct(m.notices.map(n=>n.id));distinct(m.notices.map(n=>n.sourceId));
  if(phase===read)req(["feed_post_check","feed_post_comment","feed_post_reply"].every(t=>m.notices.some(n=>n.type===t))&&m.installedPolicyPin===null
    // Read-phase direction matches the fixed two-phase receipt broker. A
    // historical restorative operation remains pinned by its actual catalog.
    &&m.notices.every(n=>n.owner===(n.type==='feed_post_reply'?a.owner:b.owner)));
  if(phase===source)req(m.notices.length===0&&m.installedPolicyPin===null);
  const restore=phase===restoreSource||phase===restoreRead;
  if(restore)md(m.installedPolicyPin);
  const lst=l=>l.map(u).join(',');
  const actors=m.actors.map(x=>`(${u(x.owner)},${u(x.session)},${lit(x.slot)})`).join(',');
  const pair=x=>`(auth.uid()=${u(x.owner)} AND auth.jwt()->>'session_id'=${lit(x.session)} AND auth.jwt()->>'aal'='aal2' AND clock_timestamp()<${expires})`;
  const checkFence=`(${pair(a)} AND user_id=${u(a.owner)} AND post_id=${post} AND id IN (${lst(m.checks)}))`;
  const noticeFence=`(${m.notices.map(n=>`(${pair(n.owner===a.owner?a:b)} AND user_id=${u(n.owner)} AND id=${u(n.id)} AND target_type='feed_post' AND target_id=${post} AND notification_type=${lit(n.type)})`).join(' OR ')||'false'})`;
  const oldLegacy="((target_type = 'conversation'::text) AND (notification_type = 'chat_message'::text))";
  const oldVisibility="((target_type <> 'conversation'::text) OR ((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT confirm_active_account_session() AS confirm_active_account_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied) AND (EXISTS ( SELECT\n   FROM (player_contact_messages m\n     JOIN player_contact_requests r ON ((r.id = m.request_id)))\n  WHERE ((m.id = notifications.id) AND (m.request_id = notifications.target_id) AND (m.sender_id <> notifications.user_id) AND (r.status = 'accepted'::text) AND ((notifications.user_id = r.requester_id) OR (notifications.user_id = r.player_id)))))))";
  const pin=(tab,excluded=[])=>`(SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename=${lit(tab)}${excluded.length?` AND policyname NOT IN (${excluded.map(lit).join(',')})`:''})`;
  const base={notifications:'81718dade82a51d3d4f7e740919444f9',feed_post_checks:'673c0a0dd7522519629d347840b96c95',feed_posts:'d26a0008b740c6d3d47f8191e0ea8927',feed_post_comments:'cea12a690d9ca4446fc2269e0b0ae3a6'};
  const ctable=phase===source||phase===restoreSource?'feed_post_checks':'notifications';
  const qtable=`public.${ctable}`;
  const receiptPins=[
    ['public.hoopfeed_check_alert_consent(boolean)','f6d66649cd7ec6d5f3691b581173ab9c',true,false],
    ['public.hoopfeed_comment_alert_consent(text,boolean)','6630556d7ab8e0d8adc144de7a4d055c',true,false],
    ['public.hoopfeed_begin_text_comment_moderation(uuid,uuid,text)','76fa637248d1b71e39d4318d6d2cd743',true,false],
    ['public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text)','23cef8c50a620e3a9a6c4702e22b2042',false,true],
    ['public.hoopfeed_publish_text_comment_receipt(uuid,text)','09799ff27a321eb4da9da2baffd66828',true,false]
  ].map(([s,h,x,y])=>`(${lit(s)},${lit(h)},${x},${y})`).join(',');
  const hooks=[
    ['hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)','5e5e95652899894f90993be5c987e951'],
    ['hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)','904b686cf73e03eb56515603165fcbbb'],
    ['hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)','4dbc2328a74a86791e488a25289e1e73'],
    ['hoopfeed_check_alert_private.subject_member(uuid)','11a27c7ed9b9daeb9fe3ba4795733b47'],
    ['hoopfeed_check_alert_private.subject_post(uuid,uuid)','053c10008a6c0e4004cd2d2850d5170c'],
    ['hoopfeed_check_alert_private.enqueue()','208494708bd94cc8317dd6e52660a3c7'],
    ['hoopfeed_comment_alert_private.enqueue()','bc6ed9842882b5651dec8bd34916444f'],
    ['hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text)','f2af0e0504528c03ffcbadcfac36a522'],
    ['hoopcheck_deletion_private.notification_activity_absent(uuid)','bd121903eab0562ddde5afee9c71781b'],
    ['hoopcheck_export_private.notification_activity_owned(uuid)','18734cea0b06a24bc13d1100ce1f7229'],
    ['hoopcheck_export_private.work_one()','241eef36437969b539c836596778cd41'],
    ['hoopcheck_export_private.work_one_comment_v9()','4313c5af8fb718f885cf642fb086b6d8']
  ].map(([s,h])=>`(${lit(s)},${lit(h)})`).join(',');
  const gate=enabled=>`NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS ${enabled})
 OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND comment_enabled IS ${enabled} AND reply_enabled IS ${enabled})
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS ${enabled})`;
  const aclBaseline=tab=>`NOT EXISTS(SELECT FROM pg_class WHERE oid='public.${tab}'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres}')
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.${tab}'::regclass AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL)`;
  const hardEntry=`current_user<>'postgres' OR current_database()<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR ${gate(phase===read?'TRUE':'FALSE')}
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_follow_alert_private.config WHERE singleton AND enabled IS FALSE)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND enabled IS FALSE)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)`;
  const signedEntry=`${expires}<=clock_timestamp() OR ${expires}>clock_timestamp()+interval '15 minutes'
 OR EXISTS(SELECT FROM (VALUES ${actors}) v(owner_id,session_id,slot) WHERE NOT EXISTS(
 SELECT FROM auth.users au JOIN auth.sessions ses ON ses.user_id=au.id AND ses.id=v.session_id JOIN public.profiles p ON p.id=au.id
 WHERE au.id=v.owner_id AND ses.aal::text='aal2' AND (ses.not_after IS NULL OR ses.not_after>clock_timestamp()) AND au.email_confirmed_at IS NOT NULL AND au.raw_app_meta_data->>'hc_notification_fixture_permit'=${permit}::text AND au.raw_app_meta_data->>'hc_notification_fixture_slot'=v.slot AND p.is_adult IS TRUE AND p.moderation_status='normal')
 OR EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=v.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v.owner_id))
 OR EXISTS(SELECT FROM auth.sessions ses WHERE (ses.not_after IS NULL OR ses.not_after>clock_timestamp()) AND NOT EXISTS(SELECT FROM (VALUES ${actors}) v(owner_id,session_id,slot) WHERE ses.user_id=v.owner_id AND ses.id=v.session_id))
 OR NOT hoopfeed_check_alert_private.subject_member(${u(a.owner)}) OR NOT hoopfeed_check_alert_private.subject_member(${u(b.owner)})
 OR NOT EXISTS(SELECT FROM public.feed_posts p WHERE p.id=${post} AND p.author_id=${u(b.owner)} AND p.post_kind='discussion' AND p.status='approved' AND p.video_url IS NULL AND p.shared_post_id IS NULL AND (p.expires_at IS NULL OR p.expires_at>now()))
 OR EXISTS(SELECT FROM (VALUES ${receiptPins}) v(s,h,a,r) WHERE to_regprocedure(v.s) IS NULL OR md5(pg_get_functiondef(to_regprocedure(v.s))) IS DISTINCT FROM v.h OR has_function_privilege('anon',to_regprocedure(v.s),'EXECUTE') OR has_function_privilege('authenticated',to_regprocedure(v.s),'EXECUTE') IS DISTINCT FROM v.a OR has_function_privilege('service_role',to_regprocedure(v.s),'EXECUTE') IS DISTINCT FROM v.r)
 OR EXISTS(SELECT FROM (VALUES ${hooks}) v(s,h) WHERE to_regprocedure(v.s) IS NULL OR md5(pg_get_functiondef(to_regprocedure(v.s))) IS DISTINCT FROM v.h)
 OR ${pin('feed_posts')} IS DISTINCT FROM '${base.feed_posts}' OR ${pin('feed_post_comments')} IS DISTINCT FROM '${base.feed_post_comments}'`;
  let entry=hardEntry, action='', postcheck='';
  if(!restore)entry+=` OR ${signedEntry} OR ${pin(ctable)} IS DISTINCT FROM '${base[ctable]}' OR ${aclBaseline(ctable)}`;
  const checkCols='id,post_id,user_id,created_at', insertCols='id,post_id,user_id', noticeCols='id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at';
  const exactGrants=(table,selectCols,insertCols,updateCols,del)=>`has_table_privilege('authenticated','public.${table}','SELECT') OR has_table_privilege('authenticated','public.${table}','INSERT') OR has_table_privilege('authenticated','public.${table}','UPDATE') OR has_table_privilege('authenticated','public.${table}','DELETE') IS DISTINCT FROM ${del} OR has_table_privilege('anon','public.${table}','SELECT')
 OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.${table}'::regclass AND a.attnum>0 AND NOT a.attisdropped AND (has_column_privilege('authenticated',a.attrelid,a.attnum,'SELECT') IS DISTINCT FROM (a.attname=ANY(string_to_array('${selectCols}',','))) OR has_column_privilege('authenticated',a.attrelid,a.attnum,'INSERT') IS DISTINCT FROM (a.attname=ANY(string_to_array('${insertCols}',','))) OR has_column_privilege('authenticated',a.attrelid,a.attnum,'UPDATE') IS DISTINCT FROM (a.attname=ANY(string_to_array('${updateCols}',',')))))`;
  if(phase===source) {
    entry+=` OR ${pin('notifications')} IS DISTINCT FROM '${base.notifications}'
 OR EXISTS(SELECT FROM public.feed_post_checks WHERE id IN (${lst(m.checks)}) OR (post_id=${post} AND user_id=${u(a.owner)}))
 OR EXISTS(SELECT FROM public.notifications)
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source) OR EXISTS(SELECT FROM hoopfeed_check_alert_private.consent)
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source) OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.consent)
 OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim)`;
    action=`CREATE POLICY feed_d5_check_scope ON public.feed_post_checks AS RESTRICTIVE FOR ALL TO authenticated USING (${checkFence}) WITH CHECK (${checkFence});
GRANT SELECT (${checkCols}), INSERT (${insertCols}) ON public.feed_post_checks TO authenticated;
GRANT DELETE ON public.feed_post_checks TO authenticated;`;
    postcheck=`${pin(ctable,['feed_d5_check_scope'])} IS DISTINCT FROM '${base[ctable]}' OR ${exactGrants(ctable,checkCols,insertCols,'',true)}`;
  } else if(phase===read) {
    const mapped=m.notices.map(n=>{
      const ischeck=n.type==='feed_post_check', kind=n.type==='feed_post_reply'?'reply':'comment', col=ischeck?'check_id':'comment_id';
      return `NOT EXISTS(SELECT FROM ${mapping[n.type]} s JOIN public.notifications x ON x.id=s.notice_id WHERE s.${col}=${u(n.sourceId)} AND s.notice_id=${u(n.id)} AND s.post_id=${post} AND s.recipient_id=${u(n.owner)} AND s.actor_id=${u(n.owner===a.owner?b.owner:a.owner)} ${ischeck?'':`AND s.kind=${lit(kind)}`} AND x.id=${u(n.id)} AND x.user_id=s.recipient_id AND x.target_type='feed_post' AND x.target_id=s.post_id AND x.notification_type=${lit(n.type)})`;
    }).join(' OR ');
    entry+=` OR ${pin('feed_post_checks',['feed_d5_check_scope'])} IS DISTINCT FROM '${base.feed_post_checks}' OR ${exactGrants('feed_post_checks',checkCols,insertCols,'',true)} OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_post_checks' AND policyname='feed_d5_check_scope' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name])
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE actor_id<>${u(a.owner)} OR recipient_id<>${u(b.owner)} OR post_id<>${post} OR check_id NOT IN (${lst(m.checks)}))
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source WHERE actor_id NOT IN (${u(a.owner)},${u(b.owner)}) OR recipient_id NOT IN (${u(a.owner)},${u(b.owner)}) OR post_id<>${post})
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.consent WHERE owner_id NOT IN (${u(a.owner)},${u(b.owner)}))
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.consent WHERE owner_id NOT IN (${u(a.owner)},${u(b.owner)}))
 OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim WHERE owner_id NOT IN (${u(a.owner)},${u(b.owner)}) OR post_id<>${post})
 OR EXISTS(SELECT FROM public.notifications WHERE id NOT IN (${lst(m.notices.map(n=>n.id))})) OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE notice_id NOT IN (${lst(m.notices.map(n=>n.id))})) OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source WHERE notice_id NOT IN (${lst(m.notices.map(n=>n.id))})) OR ${mapped}`;
    action=`CREATE POLICY feed_d5_notice_scope ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING (${noticeFence}) WITH CHECK (${noticeFence});
ALTER POLICY isolated_conversation_only ON public.notifications USING (${oldLegacy} OR ${noticeFence}) WITH CHECK (${oldLegacy} OR ${noticeFence});
ALTER POLICY hoopchat_notification_visibility ON public.notifications USING (target_type<>'conversation') WITH CHECK (target_type<>'conversation');
GRANT SELECT (${noticeCols}), UPDATE (read_at) ON public.notifications TO authenticated;`;
    postcheck=`(SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>12 OR ${pin('notifications',['hoopchat_notification_visibility','isolated_conversation_only','feed_d5_notice_scope'])} IS DISTINCT FROM '3fcc7a117b145032bdb3ca3a9b4f71b5' OR ${exactGrants(ctable,noticeCols,'','read_at',false)}`;
  } else {
    const name=phase===restoreSource?'feed_d5_check_scope':'feed_d5_notice_scope';
    entry+=` OR ${pin(ctable)} IS DISTINCT FROM ${md(m.installedPolicyPin)} OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename=${lit(ctable)} AND policyname=${lit(name)} AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name])`;
    if(phase===restoreSource){
      entry+=` OR ${exactGrants(ctable,checkCols,insertCols,'',true)}`;
      action=`REVOKE DELETE ON public.feed_post_checks FROM authenticated;
REVOKE SELECT (${checkCols}), INSERT (${insertCols}) ON public.feed_post_checks FROM authenticated;
DROP POLICY feed_d5_check_scope ON public.feed_post_checks;`;
    } else {
      entry+=` OR ${exactGrants(ctable,noticeCols,'','read_at',false)}`;
      action=`REVOKE SELECT (${noticeCols}), UPDATE (read_at) ON public.notifications FROM authenticated;
ALTER POLICY isolated_conversation_only ON public.notifications USING (${oldLegacy}) WITH CHECK (${oldLegacy});
ALTER POLICY hoopchat_notification_visibility ON public.notifications USING (${oldVisibility}) WITH CHECK (${oldVisibility});
DROP POLICY feed_d5_notice_scope ON public.notifications;`;
    }
    postcheck=`${pin(ctable)} IS DISTINCT FROM '${base[ctable]}' OR ${aclBaseline(ctable)}`;
  }
  return `-- REVIEW ONLY: ${phase}; isolated Test, no flags, Auth provisioning, provider, dispatch or persistence.
-- An independent protected operator must prove live writer exclusivity & restore original permissions.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='20s';
LOCK TABLE ${qtable},hoopfeed_check_alert_private.config,hoopfeed_comment_alert_private.config,hoopfeed_text_receipt_private.policy,hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
${restore?'':`LOCK TABLE auth.sessions,public.feed_posts,public.feed_post_comments IN SHARE MODE NOWAIT;`}
DO $entry$ BEGIN
 IF ${entry}
 THEN RAISE EXCEPTION 'Exact Feed/D5 scope preimage held'; END IF;
END $entry$;
${action}
DO $post$ BEGIN
 IF ${postcheck}
 THEN RAISE EXCEPTION 'Exact Feed/D5 scope postimage held'; END IF;
END $post$;
${restore?'':`SELECT ${pin(ctable)} AS reviewed_installed_policy_pin;`}
ROLLBACK;
`;
}
