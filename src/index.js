import { createHash, randomUUID } from 'node:crypto';

const channels = new Set(['in-app', 'email']);
const terminal = new Set(['provider-accepted','delivered-evidence','failed','suppressed','expired','cancelled','bounced','rejected','unavailable']);
const code = (name) => Object.assign(new Error(name), { code: name });
const requireThat = (condition, name = 'NOT_INVALID') => { if (!condition) throw code(name); };
const token = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/.test(value);
const text = (value, max) => typeof value === 'string' && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const plain = (value,max) => text(value,max) && !/[<>]/.test(value) && !/(?:https?:\/\/|www\.|javascript:|data:)/i.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype,null].includes(Object.getPrototypeOf(value));
const unique = a => new Set(a).size === a.length;
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
const at = value => Date.parse(value);
const canonical = value => Array.isArray(value) ? '['+value.map(canonical).join(',')+']' : object(value) ? '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}' : JSON.stringify(value);
const digest = value => createHash('sha256').update(canonical(value)).digest('hex');
const hashIdentity = (...parts) => createHash('sha256').update(parts.join('|')).digest('hex');
const dedupHash = i => hashIdentity(i.origin,i.dedup);
const sourceHash = i => hashIdentity(i.origin,i.sourceEvent,i.sourceRevision,i.purpose,i.audience);
const privileged = new Set(['notifications.definition.register','notifications.hold.resolve','notifications.cancel','notifications.reconcile','notifications.history','notifications.metrics','notifications.source.query','notifications.queue','notifications.definitions.query','notifications.retention','notifications.channel.recover','notifications.definition.retire','notifications.audit.retire','notifications.recipient.erase','notifications.recipient.query']);
const auditResource = resource=>Object.fromEntries(Object.entries(resource).filter(([k,v])=>['noticeId','routeId','purpose','version','origin','sourceEvent','expectedRevision','operation','reasonCode','batchDigest','count','recipientDigest'].includes(k)&&(token(v)||Number.isSafeInteger(v))));
const evidenceStates = new Set(['provider-accepted','delivered-evidence','failed','rejected','bounced']);
const evidence = reply => reply&&evidenceStates.has(reply.state)&&token(reply.evidenceId)&&token(reply.providerRevision);
const delay = n=>Math.min(3600000,60000*2**Math.min(6,Math.max(0,n-1)));

const bounded = (p, ms = 5000) => {
  let timer;
  return Promise.race([Promise.resolve().then(p), new Promise((_,reject)=>{timer=setTimeout(()=>reject(code('NOT_DEPENDENCY_UNAVAILABLE')),ms);})]).finally(()=>clearTimeout(timer));
};
function definition(input) {
  requireThat(object(input) && token(input.purpose) && token(input.version) && token(input.origin) && token(input.classification));
  requireThat(typeof input.mandatory === 'boolean' && Array.isArray(input.channels) && input.channels.length > 0 && input.channels.every(c=>channels.has(c)) && unique(input.channels));
  requireThat(Array.isArray(input.fields) && input.fields.length <= 20 && input.fields.every(token) && unique(input.fields));
  requireThat(object(input.templates) && Object.keys(input.templates).length > 0 && Object.keys(input.templates).length <= 20);
  const templates = Object.fromEntries(Object.entries(input.templates).map(([locale,template])=>{
    let validLocale=false;try{validLocale=locale.length<=35&&Intl.getCanonicalLocales(locale).length===1;}catch{}
    requireThat(validLocale,'NOT_INVALID_TEMPLATE');
    requireThat(object(template) && plain(template.title,200) && plain(template.body,4000));
    for (const value of [template.title,template.body]) {
      const remaining=value.replace(/\{\{([a-zA-Z0-9_.:@-]+)\}\}/g,(_,field)=>{requireThat(input.fields.includes(field),'NOT_INVALID_TEMPLATE');return '';});
      requireThat(!/[{}]/.test(remaining),'NOT_INVALID_TEMPLATE');
    }
    return [locale,{title:template.title,body:template.body}];
  }));
  return {purpose:input.purpose,version:input.version,origin:input.origin,classification:input.classification,mandatory:input.mandatory,channels:[...input.channels],fields:[...input.fields],templates};
}
function intent(input) {
  requireThat(object(input));
  for (const field of ['origin','purpose','definitionVersion','sourceEvent','sourceResource','sourceRevision','audience','dedup','correlation']) requireThat(token(input[field]));
  requireThat(iso(input.expiresAt) && object(input.data) && Object.keys(input.data).length <= 20);
  const data = Object.fromEntries(Object.entries(input.data).map(([key,value])=>{requireThat(token(key)&&plain(value,500));return [key,value];}));
  return {origin:input.origin,purpose:input.purpose,definitionVersion:input.definitionVersion,sourceEvent:input.sourceEvent,sourceResource:input.sourceResource,sourceRevision:input.sourceRevision,audience:input.audience,dedup:input.dedup,correlation:input.correlation,expiresAt:input.expiresAt,data};
}
function render(def, input, locale) {
  const template = Object.hasOwn(def.templates, locale) ? def.templates[locale] : null;
  requireThat(template, 'NOT_LOCALE_UNAVAILABLE');
  const substitute = value => value.replace(/\{\{([a-zA-Z0-9_.:@-]+)\}\}/g,(_,key)=>input.data[key]);
  const result={title:substitute(template.title),body:substitute(template.body)};
  requireThat(plain(result.title,1000)&&plain(result.body,8000),'NOT_INVALID_TEMPLATE');
  return result;
}
function routePolicy(value, def, now, expiry) {
  requireThat(object(value) && ['allow','hold','suppress','reject'].includes(value.decision) && token(value.version),'NOT_POLICY_UNKNOWN');
  if (value.decision !== 'allow') return {decision:value.decision,version:value.version,routes:[]};
  requireThat(value.legalQualified === true && value.privacyQualified === true && value.sourceCurrent === true && Array.isArray(value.routes) && value.routes.length <= 100,'NOT_POLICY_UNKNOWN');
  const routes=value.routes.map(route=>{
    requireThat(object(route)&&token(route.recipient)&&def.channels.includes(route.channel)&&route.eligible===true&&route.disclosureAllowed===true&&typeof route.locale==='string'&&route.locale.length<=35,'NOT_POLICY_UNKNOWN');
    requireThat(!route.preferenceOverride || (def.mandatory && route.overrideQualified===true),'NOT_POLICY_UNKNOWN');
    requireThat(iso(route.notBefore)&&at(route.notBefore)<at(expiry),'NOT_POLICY_UNKNOWN');
    return {recipient:route.recipient,channel:route.channel,locale:route.locale,notBefore:at(route.notBefore)>at(now)?route.notBefore:now};
  });
  requireThat(unique(routes.map(r=>r.recipient+'\0'+r.channel)),'NOT_POLICY_UNKNOWN');
  return {decision:routes.length?'allow':'suppress',version:value.version,routes};
}
function view(record) {
  return {id:record.id,revision:record.revision,purpose:record.intent.purpose,sourceEvent:record.intent.sourceEvent??null,sourceRevision:record.intent.sourceRevision??null,decision:record.decision,retention:record.retention??{hold:false,erased:false},policyVersion:record.policyVersion,recordedAt:record.recordedAt,expiresAt:record.intent.expiresAt,channels:record.routes.map(r=>({id:r.id,channel:r.channel,state:r.state,attemptCount:r.attempts.length,nextAt:r.nextAt??null}))};
}
export async function composeNotifications(options) {
  requireThat([options?.pool?.connect,options?.clock?.now,options?.qualifyTime,options?.resolveCaller,options?.decide,options?.resolvePolicy].every(v=>typeof v==='function'),'NOT_DEPENDENCY_REQUIRED');
  const {pool,clock,qualifyTime,resolveCaller,decide,resolvePolicy,email,relayEvent,auditPolicy,appendAudit,retentionPolicy,auditRetentionPolicy,definitionRetentionPolicy,recipientRetentionPolicy,diagnostic}=options;
  const startup=await pool.connect();
  try {
    const check=await startup.query("SELECT current_user AS role, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolinherit, pg_has_role(current_user, 'nl_notifications_migration', 'MEMBER') AS migration_member FROM pg_roles WHERE rolname=current_user");
    const role=check.rows[0];
    requireThat(role?.role==='nl_notifications_runtime' && !role.rolsuper && !role.rolbypassrls && !role.rolcreaterole && !role.rolcreatedb && !role.migration_member,'NOT_DATABASE_ROLE');
    const version=await startup.query('SELECT version FROM notifications.schema_revision');
    requireThat(version.rows.length===1&&version.rows[0].version===3,'NOT_SCHEMA_INCOMPATIBLE');
    const rls=await startup.query("SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='notifications' AND relname IN ('definitions','notices','events','audit_evidence')");
    requireThat(rls.rows.length===4&&rls.rows.every(r=>r.relrowsecurity&&r.relforcerowsecurity),'NOT_DATABASE_ISOLATION');
  } finally {startup.release();}
  const now=async()=>{
    try{const value=clock.now();
      requireThat(iso(value)&&await bounded(()=>qualifyTime(value))===true,'NOT_TIME_UNQUALIFIED');
      return value;
    }catch{throw code('NOT_TIME_UNQUALIFIED');}
  };
  async function caller(event, action, resource, expectedTenant) {
    let c;try{c=await bounded(()=>resolveCaller(event));}catch{throw code('NOT_DENIED');}
    requireThat(c&&token(c.tenantId)&&token(c.subjectId)&&c.assurance!=null&&(!expectedTenant||c.tenantId===expectedTenant),'NOT_DENIED');
    let decision;try{decision=await bounded(()=>decide(c,action,{...resource,tenantId:c.tenantId}));}catch{throw code('NOT_DENIED');}
    requireThat(decision?.allowed===true,'NOT_DENIED');
    if(!privileged.has(action))return c;
    requireThat(typeof auditPolicy==='function','NOT_AUDIT_REQUIRED');
    let p;try{p=await bounded(()=>auditPolicy({caller:c,action,resource:auditResource(resource)}));}catch{throw code('NOT_AUDIT_REQUIRED');}
    requireThat(p?.qualified===true&&token(p.version)&&['prior','deferred'].includes(p.mode),'NOT_AUDIT_REQUIRED');
    const instant=await now();
    const context={...c,audit:{requestId:randomUUID(),action,resource:auditResource(resource),policyVersion:p.version,mode:p.mode}};
    // Authorised attempt, never a statement that the command completed.
    const fact=await tx(c.tenantId,db=>auditFact(db,context,'authorised-intent',instant));
    if(p.mode==='prior')requireThat(await deliverAudit(c.tenantId,fact),'NOT_AUDIT_REQUIRED');
    return context;
  }
  async function tx(tenant, operation) {
    let db;try{db=await pool.connect();}catch{throw code('NOT_STORAGE_UNKNOWN');}
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL statement_timeout = '10s'");
      await db.query("SET LOCAL lock_timeout = '5s'");
      await db.query("SELECT set_config('notifications.tenant',$1,true)",[tenant]);
      await db.query("SELECT pg_advisory_xact_lock(hashtext('notifications-v1'),hashtext($1))",[tenant]);
      const result=await operation(db);
      await db.query('COMMIT');
      return result;
    } catch(error) {
      await db.query('ROLLBACK').catch(()=>{});
      if (typeof error?.code==='string'&&error.code.startsWith('NOT_')) throw error;
      throw code('NOT_STORAGE_UNKNOWN');
    } finally {db.release();}
  }
  async function auditFact(db,c,phase,instant){
    requireThat(c.audit,'NOT_AUDIT_REQUIRED');
    const count=await db.query('SELECT count(*)::int AS count FROM notifications.audit_evidence WHERE tenant=$1',[c.tenantId]);
    requireThat(count.rows[0].count<(c.audit.action==='notifications.audit.retire'?20100:20000),'NOT_AUDIT_CAPACITY');
    const fact={schemaVersion:1,id:randomUUID(),tenantId:c.tenantId,actor:c.subjectId,...c.audit,phase,occurredAt:instant};
    await db.query('INSERT INTO notifications.audit_evidence(tenant,id,body) VALUES($1,$2,$3)',[c.tenantId,fact.id,JSON.stringify(fact)]);
    return fact;
  }
  async function deliverAudit(tenant,fact){
    if(typeof appendAudit!=='function')return false;
    let reply;try{reply=await bounded(()=>appendAudit(fact));}catch{return false;}
    if(reply?.custody!=='accepted'||reply.evidenceId!==fact.id||!token(reply.receiptId))return false;
    await tx(tenant,db=>db.query('UPDATE notifications.audit_evidence SET receipt=$3 WHERE tenant=$1 AND id=$2 AND receipt IS NULL',[tenant,fact.id,reply.receiptId]));
    return true;
  }
  async function auditRelay(event,limit=25){
    requireThat(Number.isInteger(limit)&&limit>0&&limit<=100&&typeof appendAudit==='function','NOT_AUDIT_REQUIRED');
    const c=await caller(event,'notifications.audit.relay',{});
    const pending=await tx(c.tenantId,async db=>(await db.query("SELECT body FROM notifications.audit_evidence WHERE tenant=$1 AND receipt IS NULL ORDER BY body->>'occurredAt',id LIMIT $2",[c.tenantId,limit])).rows);
    let checkpointed=0;
    for(const row of pending)if(await deliverAudit(c.tenantId,row.body))checkpointed++;
    return {observed:pending.length,checkpointed};
  }
  const load=async(db,tenant,id)=>{
    requireThat(typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id),'NOT_INVALID');
    const result=await db.query('SELECT body FROM notifications.notices WHERE tenant=$1 AND id=$2 FOR UPDATE',[tenant,id]);
    requireThat(result.rows.length===1,'NOT_NOT_FOUND');
    return result.rows[0].body;
  };
  const getDef=async(db,tenant,purpose,version)=>{
    const result=await db.query('SELECT body FROM notifications.definitions WHERE tenant=$1 AND purpose=$2 AND version=$3',[tenant,purpose,version]);
    requireThat(result.rows.length===1,'NOT_DEFINITION_MISSING');
    requireThat(result.rows[0].body.retired!==true,'NOT_DEFINITION_RETIRED');
    return result.rows[0].body;
  };
  async function save(db,tenant,record,kind,instant,initial=false) {
    if (initial) await db.query('INSERT INTO notifications.notices(tenant,id,origin,dedup,fingerprint,revision,body,source_identity) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[tenant,record.id,record.intent.origin,dedupHash(record.intent),digest(record.intent),record.revision,JSON.stringify(record),sourceHash(record.intent)]);
    else {
      record.revision++;
      await db.query('UPDATE notifications.notices SET revision=$3,body=$4 WHERE tenant=$1 AND id=$2',[tenant,record.id,record.revision,JSON.stringify(record)]);
    }
    const id=randomUUID();
    const event={schemaVersion:1,id,tenantId:tenant,noticeId:record.id,revision:record.revision,kind,occurredAt:instant,purpose:record.intent.purpose,correlation:record.intent.correlation??id};
    const backlog=await db.query('SELECT count(*)::int AS count FROM notifications.events WHERE tenant=$1 AND NOT checkpointed',[tenant]);
    requireThat(backlog.rows[0].count<50000,'NOT_OUTBOX_CAPACITY');
    await db.query('INSERT INTO notifications.events(tenant,id,notice_id,revision,body) VALUES($1,$2,$3,$4,$5)',[tenant,id,record.id,record.revision,JSON.stringify(event)]);
  }
  async function policy(tenant, input, def, phase, instant, target) {
    try {
      const result=await bounded(()=>resolvePolicy({tenantId:tenant,intent:structuredClone(input),definition:structuredClone(def),phase,now:instant,target}));
      return routePolicy(result,def,instant,input.expiresAt);
    } catch { return {decision:'hold',version:'unqualified',routes:[]}; }
  }
  function buildRoutes(result,instant) {
    return result.routes.map(route=>({...route,id:randomUUID(),state:route.channel==='email'&&!email?'unavailable':'ready',nextAt:route.notBefore,attempts:[],holds:0,inbox:null,readAt:null,dismissedAt:null}));
  }
  async function registerDefinition(event,input) {
    const def=definition(input);
    const c=await caller(event,'notifications.definition.register',{purpose:def.purpose,version:def.version,origin:def.origin});
    return tx(c.tenantId,async db=>{
      const existing=await db.query('SELECT body FROM notifications.definitions WHERE tenant=$1 AND purpose=$2 AND version=$3',[c.tenantId,def.purpose,def.version]);
      if(existing.rows.length){requireThat(existing.rows[0].body.retired!==true,'NOT_DEFINITION_RETIRED');requireThat(digest(existing.rows[0].body)===digest(def),'NOT_CONFLICT');return {purpose:def.purpose,version:def.version};}
      const capacity=await db.query('SELECT count(*)::int AS count FROM notifications.definitions WHERE tenant=$1',[c.tenantId]);
      requireThat(capacity.rows[0].count<1000,'NOT_CAPACITY');
      await db.query('INSERT INTO notifications.definitions(tenant,purpose,version,body) VALUES($1,$2,$3,$4)',[c.tenantId,def.purpose,def.version,JSON.stringify(def)]);
      await auditFact(db,c,'committed',await now());
      return {purpose:def.purpose,version:def.version};
    });
  }
  async function submit(event,input) {
    const notice=intent(input);
    const c=await caller(event,'notifications.submit',{origin:notice.origin,purpose:notice.purpose,sourceResource:notice.sourceResource,sourceEvent:notice.sourceEvent,sourceRevision:notice.sourceRevision,audience:notice.audience});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const existing=await db.query('SELECT fingerprint,body FROM notifications.notices WHERE tenant=$1 AND origin=$2 AND (dedup=$3 OR source_identity=$4)',[c.tenantId,notice.origin,dedupHash(notice),sourceHash(notice)]);
      if(existing.rows.length){requireThat(existing.rows.length===1&&existing.rows[0].fingerprint===digest(notice),'NOT_CONFLICT');return view(existing.rows[0].body);}
      const rate=await db.query("SELECT count(*)::int AS count FROM notifications.notices WHERE tenant=$1 AND (body->>'recordedAt')::timestamptz >= $2::timestamptz - interval '1 minute'",[c.tenantId,instant]);
      requireThat(rate.rows[0].count<120,'NOT_RATE_LIMITED');
      const count=await db.query('SELECT count(*)::int AS count FROM notifications.notices WHERE tenant=$1',[c.tenantId]);
      requireThat(count.rows[0].count<10000,'NOT_CAPACITY');
      const def=await getDef(db,c.tenantId,notice.purpose,notice.definitionVersion);
      requireThat(def.origin===notice.origin&&unique(Object.keys(notice.data))&&Object.keys(notice.data).length===def.fields.length&&def.fields.every(k=>Object.hasOwn(notice.data,k)),'NOT_INVALID');
      const result=at(notice.expiresAt)<=at(instant)?{decision:'reject',version:'expired',routes:[]}:await policy(c.tenantId,notice,def,'intake',instant);
      const record={id:randomUUID(),revision:1,intent:notice,decision:result.decision==='allow'?'accepted':result.decision==='hold'?'held':result.decision==='reject'?'rejected':'suppressed',policyVersion:result.version,recordedAt:instant,routes:buildRoutes(result,instant)};
      await save(db,c.tenantId,record,record.decision,instant,true);
      return view(record);
    });
  }
  async function status(event,id) {
    const c=await caller(event,'notifications.status',{noticeId:id});
    return tx(c.tenantId,async db=>view(await load(db,c.tenantId,id)));
  }
  async function resolveHeld(event,id,expectedRevision,reasonCode) {
    requireThat(token(reasonCode),'NOT_INVALID_REASON');
    const c=await caller(event,'notifications.hold.resolve',{noticeId:id,expectedRevision,reasonCode});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      requireThat(record.revision===expectedRevision&&record.decision==='held','NOT_CONFLICT');
      const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
      const result=at(record.intent.expiresAt)<=at(instant)?{decision:'reject',version:'expired',routes:[]}:await policy(c.tenantId,record.intent,def,'intake',instant);
      record.decision=result.decision==='allow'?'accepted':result.decision==='hold'?'held':result.decision==='reject'?'rejected':'suppressed';
      record.policyVersion=result.version;record.routes=buildRoutes(result,instant);
      await auditFact(db,c,'committed',instant);
      await save(db,c.tenantId,record,record.decision,instant);
      return view(record);
    });
  }
  async function dispatch(event,id,routeId) {
    const c=await caller(event,'notifications.dispatch',{noticeId:id,routeId});
    const instant=await now();
    const claim=await tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      const route=record.routes.find(r=>r.id===routeId);
      requireThat(route,'NOT_NOT_FOUND');
      if(record.retention?.erased||terminal.has(route.state)||route.state==='inbox-ready'||route.state==='delivery-unknown') return null;
      if(route.state==='attempting'){
        const attempt=route.attempts.at(-1);
        if(at(instant)<at(attempt.leaseUntil)) return null;
        attempt.outcome='delivery-unknown';attempt.finishedAt=instant;route.state='delivery-unknown';
        await save(db,c.tenantId,record,'delivery-unknown',instant);return null;
      }
      if(at(instant)>=at(record.intent.expiresAt)){route.state='expired';await save(db,c.tenantId,record,'expired',instant);return null;}
      if(route.state==='held'&&route.nextAt===null)return null;
      if(at(instant)<at(route.nextAt))return null;
      const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
      const result=await policy(c.tenantId,record.intent,def,'dispatch',instant,{recipient:route.recipient,channel:route.channel});
      const selected=result.routes.find(r=>r.recipient===route.recipient&&r.channel===route.channel);
      route.policyVersion=result.version;
      if(result.decision==='hold'){route.holds=(route.holds??0)+1;route.state='held';route.nextAt=route.holds>=8?null:new Date(at(instant)+delay(route.holds)).toISOString();await save(db,c.tenantId,record,route.state,instant);return null;}
      if(!selected){route.state='suppressed';await save(db,c.tenantId,record,'suppressed',instant);return null;}
      if(at(selected.notBefore)>at(instant)){route.nextAt=selected.notBefore;await save(db,c.tenantId,record,'scheduled',instant);return null;}
      let message;
      try{message=render(def,record.intent,selected.locale);}catch{route.holds=(route.holds??0)+1;route.state='held';route.nextAt=route.holds>=8?null:new Date(at(instant)+delay(route.holds)).toISOString();await save(db,c.tenantId,record,route.state,instant);return null;}
      if(route.channel==='in-app'){route.inbox=message;route.state='inbox-ready';await save(db,c.tenantId,record,'inbox-ready',instant);return null;}
      if(!email){route.state='unavailable';await save(db,c.tenantId,record,'unavailable',instant);return null;}
      if(route.attempts.length>=5){route.state='failed';await save(db,c.tenantId,record,'failed',instant);return null;}
      const throttle=await db.query(`SELECT count(*) FILTER (WHERE a->>'outcome'='attempting')::int AS inflight,
        count(*) FILTER (WHERE a->>'outcome' IN ('delivery-unknown','rate-limited','failed'))::int AS failures,
        count(*)::int AS recent FROM notifications.notices n
        CROSS JOIN LATERAL jsonb_array_elements(n.body->'routes') r
        CROSS JOIN LATERAL jsonb_array_elements(r->'attempts') a
        WHERE n.tenant=$1 AND r->>'channel'='email' AND (a->>'startedAt')::timestamptz >= $2::timestamptz - interval '1 minute'`,[c.tenantId,instant]);
      const t=throttle.rows[0];
      if(t.inflight>=5||t.failures>=10||t.recent>=60){route.nextAt=new Date(at(instant)+60000).toISOString();await save(db,c.tenantId,record,'backpressure',instant);return null;}
      const attempt={id:randomUUID(),startedAt:instant,leaseUntil:new Date(at(instant)+60000).toISOString(),outcome:'attempting'};
      route.attempts.push(attempt);route.state='attempting';
      await save(db,c.tenantId,record,'attempting',instant);
      return {attemptId:attempt.id,recipient:route.recipient,message,expiresAt:record.intent.expiresAt,purpose:record.intent.purpose,leaseUntil:attempt.leaseUntil};
    });
    if(!claim)return tx(c.tenantId,async db=>view(await load(db,c.tenantId,id)));
    let outcome='delivery-unknown', providerEvidence=null;
    try{
      const fresh=await now();
      if(at(fresh)<at(claim.expiresAt)&&at(fresh)+15000<at(claim.leaseUntil)){
        const decision=await tx(c.tenantId,async db=>{
          const record=await load(db,c.tenantId,id);
          const current=record.routes.find(r=>r.id===routeId);
          if(current?.state!=='attempting'||current.attempts.at(-1)?.id!==claim.attemptId||record.retention?.erased)return {decision:'hold'};
          const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
          const p=await policy(c.tenantId,record.intent,def,'dispatch',fresh,{recipient:claim.recipient,channel:'email'});
          const selected=p.routes.find(r=>r.recipient===claim.recipient&&r.channel==='email'&&at(r.notBefore)<=at(fresh));
          return {decision:p.decision,selected,version:p.version,message:selected?render(def,record.intent,selected.locale):null};
        });
        if(decision.decision==='allow'&&decision.selected){
          const beforeSend=await now();
          if(at(beforeSend)>=at(claim.expiresAt)||at(beforeSend)+15000>=at(claim.leaseUntil))throw code('NOT_ATTEMPT_EXPIRED');
          const reply=await bounded(()=>email.send({tenantId:c.tenantId,noticeId:id,routeId,...claim,message:decision.message,signal:AbortSignal.timeout(14000)}),15000);
          if(evidence(reply)){outcome=reply.state;providerEvidence={evidenceId:reply.evidenceId,providerRevision:reply.providerRevision};}
          else if(reply?.state==='rate-limited'&&reply.authoritative===true&&token(reply.evidenceId)&&token(reply.providerRevision)){outcome='rate-limited';providerEvidence={evidenceId:reply.evidenceId,providerRevision:reply.providerRevision};}
        }else outcome=decision.decision==='hold'||decision.decision==='allow'?'held':'suppressed';
      }else outcome=at(fresh)>=at(claim.expiresAt)?'expired':'delivery-unknown';
    }catch{}
    const finished=await now();
    await tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      const route=record.routes.find(r=>r.id===routeId);
      const attempt=route?.attempts.at(-1);
      if(route?.state!=='attempting'||attempt?.id!==claim.attemptId)return;
      if(at(finished)>=at(attempt.leaseUntil))outcome='delivery-unknown';
      attempt.outcome=outcome;attempt.finishedAt=finished;if(providerEvidence)attempt.evidence=providerEvidence;
      if((outcome==='rate-limited'||outcome==='held')&&route.attempts.length<5&&at(finished)<at(record.intent.expiresAt)){
        route.state='held';route.nextAt=new Date(at(finished)+Math.min(3600000,60000*2**(route.attempts.length-1))).toISOString();
      } else route.state=outcome==='rate-limited'||outcome==='held'?'failed':outcome;
      await save(db,c.tenantId,record,route.state,finished);
    });
    if(['delivery-unknown','failed','rate-limited'].includes(outcome)&&typeof diagnostic==='function'){try{await bounded(()=>diagnostic({tenantId:c.tenantId,code:'notifications.delivery.'+outcome,occurrenceTime:finished}));}catch{}}
    return tx(c.tenantId,async db=>view(await load(db,c.tenantId,id)));
  }
  async function reconcile(event,id,routeId,expectedRevision,reasonCode) {
    requireThat(token(reasonCode),'NOT_INVALID_REASON');
    const c=await caller(event,'notifications.reconcile',{noticeId:id,routeId,expectedRevision,reasonCode});
    requireThat(email?.reconcile,'NOT_CHANNEL_UNAVAILABLE');
    const claim=await tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);const route=record.routes.find(r=>r.id===routeId);
      requireThat(record.revision===expectedRevision&&!record.retention?.erased&&['delivery-unknown','provider-accepted'].includes(route?.state),'NOT_CONFLICT');
      return {attemptId:route.attempts.at(-1).id};
    });
    let reply;
    try{reply=await bounded(()=>email.reconcile({tenantId:c.tenantId,noticeId:id,routeId,...claim}));}catch{return tx(c.tenantId,async db=>view(await load(db,c.tenantId,id)));}
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);const route=record.routes.find(r=>r.id===routeId);
      requireThat(record.revision===expectedRevision&&!record.retention?.erased&&['delivery-unknown','provider-accepted'].includes(route?.state),'NOT_CONFLICT');
      if(evidence(reply)&&(route.state==='delivery-unknown'||['delivered-evidence','bounced'].includes(reply.state))){route.state=reply.state;route.attempts.at(-1).reconciliationEvidence={evidenceId:reply.evidenceId,providerRevision:reply.providerRevision};}
      else if(route.state==='delivery-unknown'&&reply?.state==='not-sent'&&reply?.authoritative===true&&token(reply.evidenceId)&&token(reply.providerRevision)&&route.attempts.length<5&&at(instant)<at(record.intent.expiresAt)){route.state='ready';route.nextAt=instant;route.attempts.at(-1).reconciliationEvidence={evidenceId:reply.evidenceId,providerRevision:reply.providerRevision};}
      else return view(record);
      route.attempts.at(-1).reconciled=reply.state;
      await auditFact(db,c,'committed',instant);
      await save(db,c.tenantId,record,'reconciled',instant);return view(record);
    });
  }
  async function cancel(event,id,expectedRevision,reasonCode) {
    requireThat(token(reasonCode),'NOT_INVALID_REASON');
    const c=await caller(event,'notifications.cancel',{noticeId:id,expectedRevision,reasonCode});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      requireThat(record.revision===expectedRevision,'NOT_CONFLICT');
      const pending=record.routes.filter(r=>['ready','held','unavailable'].includes(r.state));
      requireThat(pending.length||record.decision==='held','NOT_NOT_CANCELLABLE');
      for(const route of pending)route.state='cancelled';
      if(record.decision==='held')record.decision='cancelled';
      await auditFact(db,c,'committed',instant);
      await save(db,c.tenantId,record,'cancelled',instant);return view(record);
    });
  }
  async function inbox(event,limit=50) {
    requireThat(Number.isInteger(limit)&&limit>0&&limit<=100);
    const c=await caller(event,'notifications.inbox.read',{});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const result=await db.query("SELECT body FROM notifications.notices WHERE tenant=$1 AND (body->'intent'->>'expiresAt')::timestamptz > $4::timestamptz AND EXISTS(SELECT 1 FROM jsonb_array_elements(body->'routes') AS r WHERE r->>'recipient'=$2 AND r->>'state'='inbox-ready' AND r->>'dismissedAt' IS NULL) ORDER BY body->>'recordedAt' DESC LIMIT $3",[c.tenantId,c.subjectId,limit,instant]);
      const entries=[];
      for(const {body:record} of result.rows){
        if(at(instant)>=at(record.intent.expiresAt))continue;
        const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
        for(const route of record.routes.filter(r=>r.recipient===c.subjectId&&r.state==='inbox-ready'&&!r.dismissedAt)){
          const p=await policy(c.tenantId,record.intent,def,'view',instant,{recipient:c.subjectId,channel:'in-app'});
          if(p.decision==='allow'&&p.routes.some(r=>r.recipient===c.subjectId&&r.channel==='in-app')){
            let content;try{content=render(def,record.intent,p.routes.find(r=>r.recipient===c.subjectId&&r.channel==='in-app').locale);}catch{continue;}
            entries.push({noticeId:record.id,routeId:route.id,revision:record.revision,purpose:record.intent.purpose,...content,readAt:route.readAt,recordedAt:record.recordedAt});
          }
        }
      }
      return {observedAt:instant,entries:entries.slice(0,limit)};
    });
  }
  async function markInbox(event,id,routeId,expectedRevision,action) {
    requireThat(['read','dismiss'].includes(action));
    const c=await caller(event,'notifications.inbox.'+action,{noticeId:id,routeId,expectedRevision});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);const route=record.routes.find(r=>r.id===routeId&&r.recipient===c.subjectId&&r.state==='inbox-ready');
      requireThat(route&&at(instant)<at(record.intent.expiresAt),'NOT_NOT_FOUND');
      const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
      const p=await policy(c.tenantId,record.intent,def,'view',instant,{recipient:c.subjectId,channel:'in-app'});
      requireThat(p.decision==='allow'&&p.routes.some(r=>r.recipient===c.subjectId&&r.channel==='in-app'),'NOT_DENIED');
      const key=action==='read'?'readAt':'dismissedAt';
      if(route[key])return {revision:record.revision,at:route[key]};
      requireThat(record.revision===expectedRevision,'NOT_CONFLICT');
      route[key]=instant;await save(db,c.tenantId,record,'inbox-'+action,instant);return {revision:record.revision,at:instant};
    });
  }
  async function relay(event,limit=25) {
    requireThat(Number.isInteger(limit)&&limit>0&&limit<=100&&typeof relayEvent==='function','NOT_RELAY_UNAVAILABLE');
    const c=await caller(event,'notifications.relay',{});
    const pending=await tx(c.tenantId,async db=>(await db.query('SELECT id,body FROM notifications.events WHERE tenant=$1 AND NOT checkpointed ORDER BY revision,id LIMIT $2',[c.tenantId,limit])).rows);
    let checkpointed=0;
    for(const row of pending){
      let receipt;
      try{receipt=await bounded(()=>relayEvent(row.body));}catch{continue;}
      if(receipt?.custody!=='accepted'||receipt.eventId!==row.id)continue;
      await tx(c.tenantId,db=>db.query('UPDATE notifications.events SET checkpointed=true WHERE tenant=$1 AND id=$2',[c.tenantId,row.id]));checkpointed++;
    }
    return {observed:pending.length,checkpointed};
  }
  async function due(event,limit=25) {
    requireThat(Number.isInteger(limit)&&limit>0&&limit<=100);
    const c=await caller(event,'notifications.work.list',{});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const result=await db.query(`SELECT n.id AS "noticeId", r->>'id' AS "routeId", r->>'state' AS state
        FROM notifications.notices n CROSS JOIN LATERAL jsonb_array_elements(n.body->'routes') r
        WHERE n.tenant=$1 AND (
          (r->>'state' IN ('ready','held') AND ((r->>'nextAt')::timestamptz <= $2::timestamptz OR (n.body->'intent'->>'expiresAt')::timestamptz <= $2::timestamptz))
          OR (r->>'state'='attempting' AND (r->'attempts'->-1->>'leaseUntil')::timestamptz <= $2::timestamptz))
        ORDER BY (r->>'nextAt')::timestamptz, n.id, r->>'id' LIMIT $3`,[c.tenantId,instant,limit]);
      return {observedAt:instant,items:result.rows};
    });
  }
  async function history(event,id) {
    const c=await caller(event,'notifications.history',{noticeId:id});
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      return { ...view(record), attempts:record.routes.flatMap(route=>route.attempts.map(a=>({
        routeId:route.id,channel:route.channel,id:a.id,startedAt:a.startedAt,finishedAt:a.finishedAt??null,outcome:a.outcome,reconciled:a.reconciled??null,evidence:a.evidence??null,reconciliationEvidence:a.reconciliationEvidence??null
      }))) };
    });
  }
  async function metrics(event) {
    const c=await caller(event,'notifications.metrics',{});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const notices=await db.query("SELECT body->>'decision' AS state, count(*)::int AS count FROM notifications.notices WHERE tenant=$1 GROUP BY 1",[c.tenantId]);
      const routes=await db.query("SELECT r->>'channel' AS channel,r->>'state' AS state,count(*)::int AS count FROM notifications.notices n CROSS JOIN LATERAL jsonb_array_elements(n.body->'routes') r WHERE n.tenant=$1 GROUP BY 1,2",[c.tenantId]);
      const pending=await db.query('SELECT count(*)::int AS count FROM notifications.events WHERE tenant=$1 AND NOT checkpointed',[c.tenantId]);
      const audit=await db.query('SELECT count(*)::int AS count FROM notifications.audit_evidence WHERE tenant=$1 AND receipt IS NULL',[c.tenantId]);
      return {observedAt:instant,noticeCounts:notices.rows,channelCounts:routes.rows,pendingEvents:pending.rows[0].count,pendingAudit:audit.rows[0].count,providers:{inApp:'configured',email:email?'configured':'unavailable'},providerHealth:'not-observed'};
    });
  }
  async function findSource(event,origin,sourceEvent,limit=25) {
    requireThat(token(origin)&&token(sourceEvent)&&Number.isInteger(limit)&&limit>0&&limit<=100);
    const c=await caller(event,'notifications.source.query',{origin,sourceEvent});
    return tx(c.tenantId,async db=>{
      const result=await db.query("SELECT body FROM notifications.notices WHERE tenant=$1 AND origin=$2 AND body->'intent'->>'sourceEvent'=$3 ORDER BY body->>'recordedAt' DESC,id LIMIT $4",[c.tenantId,origin,sourceEvent,limit]);
      return result.rows.map(row=>view(row.body));
    });
  }
  async function queue(event,limit=50){
    requireThat(Number.isInteger(limit)&&limit>0&&limit<=100);
    const c=await caller(event,'notifications.queue',{});
    return tx(c.tenantId,async db=>{
      const rows=await db.query("SELECT body FROM notifications.notices WHERE tenant=$1 AND (body->>'decision'='held' OR EXISTS(SELECT 1 FROM jsonb_array_elements(body->'routes') r WHERE r->>'state' IN ('held','failed','delivery-unknown','unavailable','expired','provider-accepted'))) ORDER BY body->>'recordedAt' DESC,id LIMIT $2",[c.tenantId,limit]);
      return rows.rows.map(r=>view(r.body));
    });
  }
  async function definitions(event,limit=50){
    requireThat(Number.isInteger(limit)&&limit>0&&limit<=100);
    const c=await caller(event,'notifications.definitions.query',{});
    return tx(c.tenantId,async db=>(await db.query("SELECT body FROM notifications.definitions WHERE tenant=$1 ORDER BY purpose,version LIMIT $2",[c.tenantId,limit])).rows.map(({body:d})=>({purpose:d.purpose,version:d.version,origin:d.origin,classification:d.classification,mandatory:d.mandatory,retired:d.retired===true,channels:d.channels,locales:Object.keys(d.templates??{})})));
  }
  async function recoverChannel(event,id,routeId,expectedRevision,reasonCode){
    requireThat(token(reasonCode),'NOT_INVALID_REASON');
    const c=await caller(event,'notifications.channel.recover',{noticeId:id,routeId,expectedRevision,reasonCode});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id),route=record.routes.find(r=>r.id===routeId);
      requireThat(record.revision===expectedRevision&&!record.retention?.erased&&route&&((route.state==='unavailable'&&route.attempts.length===0&&email)||(route.state==='held'&&route.nextAt===null&&route.attempts.length<5))&&at(instant)<at(record.intent.expiresAt),'NOT_CONFLICT');
      route.state='ready';route.nextAt=instant;route.holds=0;
      await auditFact(db,c,'committed',instant);await save(db,c.tenantId,record,'channel-recovered',instant);return view(record);
    });
  }
  async function retention(event,id,expectedRevision,operation,reasonCode){
    requireThat(['hold','release','erase','purge'].includes(operation));
    requireThat(token(reasonCode),'NOT_INVALID_REASON');
    const c=await caller(event,'notifications.retention',{noticeId:id,expectedRevision,operation,reasonCode});
    const instant=await now();
    requireThat(typeof retentionPolicy==='function','NOT_RETENTION_POLICY');
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      requireThat(record.revision===expectedRevision,'NOT_CONFLICT');
      let p;try{p=await bounded(()=>retentionPolicy({tenantId:c.tenantId,actor:c.subjectId,noticeId:id,operation,now:instant,notice:view(record),context:{audience:record.intent.audience??null,sourceResource:record.intent.sourceResource??null,recipientRefs:[...new Set(record.routes.map(r=>r.recipient))]}}));}catch{throw code('NOT_RETENTION_POLICY');}
      requireThat(p?.qualified===true&&p.allowed===true&&token(p.version),'NOT_RETENTION_POLICY');
      const state=record.retention??{hold:false,erased:false};
      if(operation==='hold'||operation==='release'){
        requireThat(state.hold!==(operation==='hold'),'NOT_CONFLICT');
        requireThat(operation==='hold'||p.noLegalHold===true,'NOT_LEGAL_HOLD');
        record.retention={...state,hold:operation==='hold',policyVersion:p.version,changedAt:instant};
        await auditFact(db,c,'committed',instant);await save(db,c.tenantId,record,'retention-'+operation,instant);return view(record);
      }
      requireThat(!state.hold&&p.noLegalHold===true,'NOT_LEGAL_HOLD');
      requireThat(p.allNoticeDataAuthorised===true,'NOT_RETENTION_POLICY');
      requireThat(record.decision!=='held'&&!record.routes.some(r=>['ready','held','attempting','delivery-unknown','unavailable'].includes(r.state)),'NOT_RETENTION_ACTIVE');
      const pending=await db.query('SELECT count(*)::int AS count FROM notifications.events WHERE tenant=$1 AND notice_id=$2 AND NOT checkpointed',[c.tenantId,id]);
      requireThat(pending.rows[0].count===0,'NOT_RETENTION_PENDING');
      if(operation==='erase'){
        requireThat(!state.erased&&p.allowDedupTombstone===true,'NOT_RETENTION_POLICY');
        await db.query('DELETE FROM notifications.events WHERE tenant=$1 AND notice_id=$2 AND checkpointed',[c.tenantId,id]);
        // Retain only approved pseudonymous dedup hashes and minimal lifecycle metadata; never raw content or recipient identity.
        record.intent={purpose:record.intent.purpose,expiresAt:record.intent.expiresAt};
        record.routes=[];
        record.retention={hold:false,erased:true,policyVersion:p.version,changedAt:instant};
        record.decision='erased';
        await auditFact(db,c,'committed',instant);
        await save(db,c.tenantId,record,'erased',instant);return view(record);
      }
      requireThat(state.erased&&p.replayHorizonClosed===true&&p.allowTombstoneRemoval===true,'NOT_RETENTION_POLICY');
      // Final deletion requires independent prior Audit acceptance of the authorised intent.
      requireThat(c.audit.mode==='prior','NOT_AUDIT_REQUIRED');
      await db.query('DELETE FROM notifications.events WHERE tenant=$1 AND notice_id=$2 AND checkpointed',[c.tenantId,id]);
      await db.query('DELETE FROM notifications.notices WHERE tenant=$1 AND id=$2',[c.tenantId,id]);
      await auditFact(db,c,'committed',instant);
      return {id,purged:true};
    });
  }
  // Privacy/rights coordinators must have an explicit recipient-scoped permission.
  // This projection exposes notice references only, never another recipient or copy.
  async function recipientNoticeRefs(event,recipient,limit=50){
    requireThat(token(recipient)&&Number.isInteger(limit)&&limit>0&&limit<=100);
    const c=await caller(event,'notifications.recipient.query',{recipient,recipientDigest:hashIdentity(recipient)});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const rows=await db.query("SELECT id,revision,body->>'recordedAt' AS \"recordedAt\",body->>'decision' AS decision,body->'retention'->>'hold' AS hold FROM notifications.notices n WHERE tenant=$1 AND EXISTS (SELECT 1 FROM jsonb_array_elements(n.body->'routes') r WHERE r->>'recipient'=$2) ORDER BY body->>'recordedAt',id LIMIT $3",[c.tenantId,recipient,limit+1]);
      return {observedAt:instant,items:rows.rows.slice(0,limit).map(row=>({...row,hold:row.hold==='true'})),more:rows.rows.length>limit};
    });
  }
  async function eraseRecipient(event,id,recipient,expectedRevision,reasonCode){
    requireThat(token(recipient)&&token(reasonCode)&&Number.isSafeInteger(expectedRevision)&&expectedRevision>0);
    const c=await caller(event,'notifications.recipient.erase',{noticeId:id,recipient,recipientDigest:hashIdentity(recipient),expectedRevision,reasonCode});
    requireThat(c.audit.mode==='prior'&&typeof recipientRetentionPolicy==='function','NOT_RETENTION_POLICY');
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      requireThat(record.revision===expectedRevision&&!record.retention?.erased,'NOT_CONFLICT');
      requireThat(!record.retention?.hold,'NOT_LEGAL_HOLD');
      const selected=record.routes.filter(r=>r.recipient===recipient);
      const others=record.routes.filter(r=>r.recipient!==recipient);
      requireThat(selected.length>0,'NOT_NOT_FOUND');
      requireThat(others.length>0,'NOT_WHOLE_NOTICE_ERASURE_REQUIRED');
      // Do not discard pending or indeterminate provider evidence.
      requireThat(!selected.some(r=>['ready','held','attempting','delivery-unknown','unavailable'].includes(r.state)),'NOT_RETENTION_ACTIVE');
      const pending=await db.query('SELECT count(*)::int AS count FROM notifications.events WHERE tenant=$1 AND notice_id=$2 AND NOT checkpointed',[c.tenantId,id]);
      requireThat(pending.rows[0].count===0,'NOT_RETENTION_PENDING');
      const p=await bounded(()=>recipientRetentionPolicy({
        tenantId:c.tenantId,actor:c.subjectId,noticeId:id,recipient,now:instant,
        audience:record.intent.audience,sourceResource:record.intent.sourceResource,
        selectedChannels:selected.map(r=>({channel:r.channel,state:r.state})),remainingRecipientCount:new Set(others.map(r=>r.recipient)).size
      }));
      requireThat(p?.qualified===true&&p.allowed===true&&p.noLegalHold===true&&token(p.version),'NOT_RETENTION_POLICY');
      requireThat(p.sharedPayloadSafe===true&&p.sharedAudienceSafe===true&&p.sharedEvidenceSafe===true&&p.allowDedupIdentityRetention===true,'NOT_WHOLE_NOTICE_ERASURE_REQUIRED');
      // The immutable source identity survives only by express policy. No new
      // recipient identifier is retained; the original route cannot be re-created by replay.
      record.routes=others;
      record.retention={...(record.retention??{hold:false,erased:false}),policyVersion:p.version,changedAt:instant};
      await auditFact(db,c,'committed',instant);
      await save(db,c.tenantId,record,'recipient-erased',instant);
      return {id,revision:record.revision,erased:true};
    });
  }
  async function retireDefinition(event,purpose,version,reasonCode){
    requireThat(token(purpose)&&token(version)&&token(reasonCode));
    const c=await caller(event,'notifications.definition.retire',{purpose,version,reasonCode});
    requireThat(c.audit.mode==='prior'&&typeof definitionRetentionPolicy==='function','NOT_RETENTION_POLICY');
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const row=await db.query('SELECT body FROM notifications.definitions WHERE tenant=$1 AND purpose=$2 AND version=$3 FOR UPDATE',[c.tenantId,purpose,version]);
      requireThat(row.rows.length===1,'NOT_DEFINITION_MISSING');
      const def=row.rows[0].body;
      if(def.retired===true)return {purpose,version,retired:true};
      const references=await db.query("SELECT count(*)::int AS count FROM notifications.notices WHERE tenant=$1 AND body->'intent'->>'purpose'=$2 AND body->'intent'->>'definitionVersion'=$3",[c.tenantId,purpose,version]);
      requireThat(references.rows[0].count===0,'NOT_RETENTION_ACTIVE');
      const p=await bounded(()=>definitionRetentionPolicy({tenantId:c.tenantId,actor:c.subjectId,purpose,version,now:instant}));
      requireThat(p?.qualified===true&&p.allowed===true&&p.noLegalHold===true&&token(p.version),'NOT_RETENTION_POLICY');
      const retired={purpose,version,origin:def.origin,classification:def.classification,mandatory:def.mandatory,channels:[],fields:[],templates:{},retired:true,retiredAt:instant,retentionPolicyVersion:p.version};
      await db.query('UPDATE notifications.definitions SET body=$4 WHERE tenant=$1 AND purpose=$2 AND version=$3',[c.tenantId,purpose,version,JSON.stringify(retired)]);
      await auditFact(db,c,'committed',instant);
      return {purpose,version,retired:true};
    });
  }
  async function retireAuditEvidence(event,ids,reasonCode){
    requireThat(Array.isArray(ids)&&ids.length>0&&ids.length<=100&&unique(ids)&&ids.every(id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))&&token(reasonCode));
    const ordered=[...ids].sort();
    const c=await caller(event,'notifications.audit.retire',{ids:ordered,batchDigest:digest(ordered),count:ordered.length,reasonCode});
    requireThat(c.audit.mode==='prior'&&typeof auditRetentionPolicy==='function','NOT_RETENTION_POLICY');
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const rows=await db.query('SELECT id,body,receipt FROM notifications.audit_evidence WHERE tenant=$1 AND id=ANY($2::uuid[]) FOR UPDATE',[c.tenantId,ordered]);
      requireThat(rows.rows.length===ordered.length&&rows.rows.every(row=>token(row.receipt)&&row.body.requestId!==c.audit.requestId),'NOT_RETENTION_PENDING');
      const p=await bounded(()=>auditRetentionPolicy({tenantId:c.tenantId,actor:c.subjectId,now:instant,records:rows.rows.map(row=>({id:row.id,receiptId:row.receipt,occurredAt:row.body.occurredAt,action:row.body.action,phase:row.body.phase}))}));
      requireThat(p?.qualified===true&&p.allowed===true&&p.noLegalHold===true&&token(p.version),'NOT_RETENTION_POLICY');
      await db.query('DELETE FROM notifications.audit_evidence WHERE tenant=$1 AND id=ANY($2::uuid[]) AND receipt IS NOT NULL',[c.tenantId,ordered]);
      await auditFact(db,c,'committed',instant);
      return {retired:ordered.length,batchDigest:digest(ordered)};
    });
  }
  async function committedEvent(event,id){
    const c=await caller(event,'notifications.outbox.verify',{eventId:id});
    return tx(c.tenantId,async db=>{
      const row=await db.query('SELECT body FROM notifications.events WHERE tenant=$1 AND id=$2',[c.tenantId,id]);
      return row.rows[0]?.body??null;
    });
  }
  return Object.freeze({due,history,metrics,findSource,registerDefinition,submit,status,resolveHeld,dispatch,reconcile,cancel,inbox,markInbox,relay,auditRelay,queue,definitions,recoverChannel,retention,committedEvent,retireDefinition,retireAuditEvidence,recipientNoticeRefs,eraseRecipient});
}
