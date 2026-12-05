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
  return {id:record.id,revision:record.revision,purpose:record.intent.purpose,sourceEvent:record.intent.sourceEvent,sourceRevision:record.intent.sourceRevision,decision:record.decision,policyVersion:record.policyVersion,recordedAt:record.recordedAt,expiresAt:record.intent.expiresAt,channels:record.routes.map(r=>({id:r.id,channel:r.channel,state:r.state,attemptCount:r.attempts.length,nextAt:r.nextAt??null}))};
}
export async function composeNotifications(options) {
  requireThat([options?.pool?.connect,options?.clock?.now,options?.qualifyTime,options?.resolveCaller,options?.decide,options?.resolvePolicy].every(v=>typeof v==='function'),'NOT_DEPENDENCY_REQUIRED');
  const {pool,clock,qualifyTime,resolveCaller,decide,resolvePolicy,email,relayEvent}=options;
  const startup=await pool.connect();
  try {
    const check=await startup.query("SELECT current_user AS role, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolinherit, pg_has_role(current_user, 'nl_notifications_migration', 'MEMBER') AS migration_member FROM pg_roles WHERE rolname=current_user");
    const role=check.rows[0];
    requireThat(role?.role==='nl_notifications_runtime' && !role.rolsuper && !role.rolbypassrls && !role.rolcreaterole && !role.rolcreatedb && !role.migration_member,'NOT_DATABASE_ROLE');
    const version=await startup.query('SELECT version FROM notifications.schema_revision');
    requireThat(version.rows.length===1&&version.rows[0].version===1,'NOT_SCHEMA_INCOMPATIBLE');
    const rls=await startup.query("SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='notifications' AND relname IN ('definitions','notices','events')");
    requireThat(rls.rows.length===3&&rls.rows.every(r=>r.relrowsecurity&&r.relforcerowsecurity),'NOT_DATABASE_ISOLATION');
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
    return c;
  }
  async function tx(tenant, operation) {
    const db=await pool.connect();
    try {
      await db.query('BEGIN');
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
  const load=async(db,tenant,id)=>{
    requireThat(typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id),'NOT_INVALID');
    const result=await db.query('SELECT body FROM notifications.notices WHERE tenant=$1 AND id=$2 FOR UPDATE',[tenant,id]);
    requireThat(result.rows.length===1,'NOT_NOT_FOUND');
    return result.rows[0].body;
  };
  const getDef=async(db,tenant,purpose,version)=>{
    const result=await db.query('SELECT body FROM notifications.definitions WHERE tenant=$1 AND purpose=$2 AND version=$3',[tenant,purpose,version]);
    requireThat(result.rows.length===1,'NOT_DEFINITION_MISSING');
    return result.rows[0].body;
  };
  async function save(db,tenant,record,kind,instant,initial=false) {
    if (initial) await db.query('INSERT INTO notifications.notices(tenant,id,origin,dedup,fingerprint,revision,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[tenant,record.id,record.intent.origin,record.intent.dedup,digest(record.intent),record.revision,JSON.stringify(record)]);
    else {
      record.revision++;
      await db.query('UPDATE notifications.notices SET revision=$3,body=$4 WHERE tenant=$1 AND id=$2',[tenant,record.id,record.revision,JSON.stringify(record)]);
    }
    const id=randomUUID();
    const event={schemaVersion:1,id,tenantId:tenant,noticeId:record.id,revision:record.revision,kind,occurredAt:instant,purpose:record.intent.purpose,correlation:record.intent.correlation};
    await db.query('INSERT INTO notifications.events(tenant,id,notice_id,revision,body) VALUES($1,$2,$3,$4,$5)',[tenant,id,record.id,record.revision,JSON.stringify(event)]);
  }
  async function policy(tenant, input, def, phase, instant, target) {
    try {
      const result=await bounded(()=>resolvePolicy({tenantId:tenant,intent:structuredClone(input),definition:structuredClone(def),phase,now:instant,target}));
      return routePolicy(result,def,instant,input.expiresAt);
    } catch { return {decision:'hold',version:'unqualified',routes:[]}; }
  }
  function buildRoutes(result,instant) {
    return result.routes.map(route=>({...route,id:randomUUID(),state:route.channel==='email'&&!email?'unavailable':'ready',nextAt:route.notBefore,attempts:[],inbox:null,readAt:null,dismissedAt:null}));
  }
  async function registerDefinition(event,input) {
    const def=definition(input);
    const c=await caller(event,'notifications.definition.register',{purpose:def.purpose,version:def.version,origin:def.origin});
    return tx(c.tenantId,async db=>{
      const existing=await db.query('SELECT body FROM notifications.definitions WHERE tenant=$1 AND purpose=$2 AND version=$3',[c.tenantId,def.purpose,def.version]);
      if(existing.rows.length){requireThat(digest(existing.rows[0].body)===digest(def),'NOT_CONFLICT');return {purpose:def.purpose,version:def.version};}
      const capacity=await db.query('SELECT count(*)::int AS count FROM notifications.definitions WHERE tenant=$1',[c.tenantId]);
      requireThat(capacity.rows[0].count<1000,'NOT_CAPACITY');
      await db.query('INSERT INTO notifications.definitions(tenant,purpose,version,body) VALUES($1,$2,$3,$4)',[c.tenantId,def.purpose,def.version,JSON.stringify(def)]);
      return {purpose:def.purpose,version:def.version};
    });
  }
  async function submit(event,input) {
    const notice=intent(input);
    const c=await caller(event,'notifications.submit',{origin:notice.origin,purpose:notice.purpose,sourceResource:notice.sourceResource,sourceEvent:notice.sourceEvent,sourceRevision:notice.sourceRevision,audience:notice.audience});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const existing=await db.query("SELECT fingerprint,body FROM notifications.notices WHERE tenant=$1 AND origin=$2 AND (dedup=$3 OR (body->'intent'->>'sourceEvent'=$4 AND body->'intent'->>'sourceRevision'=$5 AND body->'intent'->>'purpose'=$6 AND body->'intent'->>'audience'=$7))",[c.tenantId,notice.origin,notice.dedup,notice.sourceEvent,notice.sourceRevision,notice.purpose,notice.audience]);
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
  async function resolveHeld(event,id,expectedRevision) {
    const c=await caller(event,'notifications.hold.resolve',{noticeId:id,expectedRevision});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      requireThat(record.revision===expectedRevision&&record.decision==='held','NOT_CONFLICT');
      const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
      const result=at(record.intent.expiresAt)<=at(instant)?{decision:'reject',version:'expired',routes:[]}:await policy(c.tenantId,record.intent,def,'intake',instant);
      record.decision=result.decision==='allow'?'accepted':result.decision==='hold'?'held':result.decision==='reject'?'rejected':'suppressed';
      record.policyVersion=result.version;record.routes=buildRoutes(result,instant);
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
      if(terminal.has(route.state)||route.state==='inbox-ready'||route.state==='delivery-unknown') return null;
      if(route.state==='attempting'){
        const attempt=route.attempts.at(-1);
        if(at(instant)<at(attempt.leaseUntil)) return null;
        attempt.outcome='delivery-unknown';route.state='delivery-unknown';
        await save(db,c.tenantId,record,'delivery-unknown',instant);return null;
      }
      if(at(instant)>=at(record.intent.expiresAt)){route.state='expired';await save(db,c.tenantId,record,'expired',instant);return null;}
      if(at(instant)<at(route.nextAt))return null;
      const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
      const result=await policy(c.tenantId,record.intent,def,'dispatch',instant,{recipient:route.recipient,channel:route.channel});
      const selected=result.routes.find(r=>r.recipient===route.recipient&&r.channel===route.channel);
      route.policyVersion=result.version;
      if(result.decision==='hold'){route.state='held';route.nextAt=new Date(at(instant)+60000).toISOString();await save(db,c.tenantId,record,'held',instant);return null;}
      if(!selected){route.state='suppressed';await save(db,c.tenantId,record,'suppressed',instant);return null;}
      if(at(selected.notBefore)>at(instant)){route.nextAt=selected.notBefore;await save(db,c.tenantId,record,'scheduled',instant);return null;}
      let message;
      try{message=render(def,record.intent,selected.locale);}catch{route.state='held';route.nextAt=new Date(at(instant)+60000).toISOString();await save(db,c.tenantId,record,'held',instant);return null;}
      if(route.channel==='in-app'){route.inbox=message;route.state='inbox-ready';await save(db,c.tenantId,record,'inbox-ready',instant);return null;}
      if(!email){route.state='unavailable';await save(db,c.tenantId,record,'unavailable',instant);return null;}
      const attempt={id:randomUUID(),startedAt:instant,leaseUntil:new Date(at(instant)+60000).toISOString(),outcome:'attempting'};
      route.attempts.push(attempt);route.state='attempting';
      await save(db,c.tenantId,record,'attempting',instant);
      return {attemptId:attempt.id,recipient:route.recipient,message,expiresAt:record.intent.expiresAt,purpose:record.intent.purpose};
    });
    if(!claim)return tx(c.tenantId,async db=>view(await load(db,c.tenantId,id)));
    let outcome='delivery-unknown';
    try{
      const fresh=await now();
      if(at(fresh)<at(claim.expiresAt)){
        const decision=await tx(c.tenantId,async db=>{
          const record=await load(db,c.tenantId,id);
          const def=await getDef(db,c.tenantId,record.intent.purpose,record.intent.definitionVersion);
          const p=await policy(c.tenantId,record.intent,def,'dispatch',fresh,{recipient:claim.recipient,channel:'email'});
          const selected=p.routes.find(r=>r.recipient===claim.recipient&&r.channel==='email'&&at(r.notBefore)<=at(fresh));
          return {decision:p.decision,selected,version:p.version,message:selected?render(def,record.intent,selected.locale):null};
        });
        if(decision.decision==='allow'&&decision.selected){
          const reply=await bounded(()=>email.send({tenantId:c.tenantId,noticeId:id,routeId,...claim,message:decision.message}),15000);
          if(['provider-accepted','delivered-evidence','failed','rejected','bounced','rate-limited','delivery-unknown'].includes(reply?.state)) outcome=reply.state;
        }else outcome=decision.decision==='hold'||decision.decision==='allow'?'held':'suppressed';
      }else outcome='expired';
    }catch{}
    const finished=await now();
    await tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      const route=record.routes.find(r=>r.id===routeId);
      const attempt=route?.attempts.at(-1);
      if(route?.state!=='attempting'||attempt?.id!==claim.attemptId)return;
      if(at(finished)>=at(attempt.leaseUntil))outcome='delivery-unknown';
      attempt.outcome=outcome;attempt.finishedAt=finished;
      if((outcome==='rate-limited'||outcome==='held')&&route.attempts.length<5&&at(finished)<at(record.intent.expiresAt)){
        route.state='held';route.nextAt=new Date(at(finished)+Math.min(3600000,60000*2**(route.attempts.length-1))).toISOString();
      } else route.state=outcome==='rate-limited'||outcome==='held'?'failed':outcome;
      await save(db,c.tenantId,record,route.state,finished);
    });
    return tx(c.tenantId,async db=>view(await load(db,c.tenantId,id)));
  }
  async function reconcile(event,id,routeId,expectedRevision) {
    const c=await caller(event,'notifications.reconcile',{noticeId:id,routeId,expectedRevision});
    requireThat(email?.reconcile,'NOT_CHANNEL_UNAVAILABLE');
    const claim=await tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);const route=record.routes.find(r=>r.id===routeId);
      requireThat(record.revision===expectedRevision&&route?.state==='delivery-unknown','NOT_CONFLICT');
      return {attemptId:route.attempts.at(-1).id};
    });
    let reply;
    try{reply=await bounded(()=>email.reconcile({tenantId:c.tenantId,noticeId:id,routeId,...claim}));}catch{return tx(c.tenantId,async db=>view(await load(db,c.tenantId,id)));}
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);const route=record.routes.find(r=>r.id===routeId);
      requireThat(record.revision===expectedRevision&&route?.state==='delivery-unknown','NOT_CONFLICT');
      if(['provider-accepted','delivered-evidence','failed','bounced','rejected'].includes(reply?.state))route.state=reply.state;
      else if(reply?.state==='not-sent'&&reply?.authoritative===true&&route.attempts.length<5&&at(instant)<at(record.intent.expiresAt)){route.state='ready';route.nextAt=instant;}
      else return view(record);
      route.attempts.at(-1).reconciled=reply.state;
      await save(db,c.tenantId,record,'reconciled',instant);return view(record);
    });
  }
  async function cancel(event,id,expectedRevision) {
    const c=await caller(event,'notifications.cancel',{noticeId:id,expectedRevision});
    const instant=await now();
    return tx(c.tenantId,async db=>{
      const record=await load(db,c.tenantId,id);
      requireThat(record.revision===expectedRevision,'NOT_CONFLICT');
      const pending=record.routes.filter(r=>['ready','held','unavailable'].includes(r.state));
      requireThat(pending.length||record.decision==='held','NOT_NOT_CANCELLABLE');
      for(const route of pending)route.state='cancelled';
      if(record.decision==='held')record.decision='cancelled';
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
        routeId:route.id,channel:route.channel,id:a.id,startedAt:a.startedAt,finishedAt:a.finishedAt??null,outcome:a.outcome,reconciled:a.reconciled??null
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
      return {observedAt:instant,noticeCounts:notices.rows,channelCounts:routes.rows,pendingEvents:pending.rows[0].count,providers:{inApp:'configured',email:email?'configured':'unavailable'},providerHealth:'not-observed'};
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
  return Object.freeze({due,history,metrics,findSource,registerDefinition,submit,status,resolveHeld,dispatch,reconcile,cancel,inbox,markInbox,relay});
}
