// The caller supplies actual published services and trusted source-owned context.
// Nothing imports another artefact's private source, storage or runtime package.
const token=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/.test(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const denied=()=>({allowed:false,reason:'unavailable'});
export function messageQueueRelay({queue,contextFor,qualifyOccurrence,classify}){
  if(typeof queue?.handoff!=='function'||typeof contextFor!=='function'||typeof qualifyOccurrence!=='function'||typeof classify!=='function')throw Error('NOT_ADAPTER_REQUIRED');
  return async fact=>{
    const unknown={custody:'unknown',eventId:fact.id};
    try{
      const time=await qualifyOccurrence(fact);
      const disclosure=await classify(fact);
      if(time?.quality!=='qualified'||time.instant!==fact.occurredAt||!token(time.evidenceId)||disclosure?.allowed!==true||!token(disclosure.classification))return unknown;
      const event={tenantId:fact.tenantId,producerId:'notifications',eventId:fact.id,eventType:'notifications.'+fact.kind,schemaVersion:1,resourceId:fact.noticeId,resourceRevision:String(fact.revision),correlationId:disclosure.correlationAllowed===true?fact.correlation:fact.id,occurredAt:time,classification:disclosure.classification,payload:{kind:fact.kind,noticeId:fact.noticeId,revision:fact.revision}};
      const claim={checkpoint:fact.id,commitmentEvidence:'notifications:'+fact.id,event};
      let acknowledged=false;
      const result=await queue.handoff(await contextFor(fact.tenantId),{
        claim:async()=>structuredClone(claim),
        acknowledge:async(candidate,receipt)=>{
          if(!same(candidate,claim)||receipt?.state!=='accepted'||receipt.eventId!==fact.id||receipt.checkpoint!==fact.id||!token(receipt.transportId))throw Error('NOT_CUSTODY_MISMATCH');
          acknowledged=true;
        }
      });
      return acknowledged&&result?.state==='accepted'&&result.eventId===fact.id&&result.checkpoint===fact.id
        ?{custody:'accepted',eventId:fact.id}:unknown;
    }catch{return unknown;}
  };
}
// For Message Queue's independently trusted intake authority. The caller must also
// check tenant, schema, producer and disclosure; this proves only exact source commitment.
export async function verifyNotificationClaim(service,workEvent,claim){
  try{
    const e=claim?.event;
    if(e?.producerId!=='notifications'||claim.checkpoint!==e.eventId||claim.commitmentEvidence!=='notifications:'+e.eventId)return false;
    const fact=await service.committedEvent(workEvent,e.eventId);
    return !!fact&&e.tenantId===fact.tenantId&&e.resourceId===fact.noticeId&&e.resourceRevision===String(fact.revision)&&e.eventType==='notifications.'+fact.kind&&e.schemaVersion===1&&e.occurredAt?.instant===fact.occurredAt&&same(e.payload,{kind:fact.kind,noticeId:fact.noticeId,revision:fact.revision});
  }catch{return false;}
}
export function loggingDiagnostic({logging,contextFor}){
  if(typeof logging?.submit!=='function'||typeof contextFor!=='function')throw Error('NOT_ADAPTER_REQUIRED');
  const codes=new Set(['notifications.delivery.delivery-unknown','notifications.delivery.failed','notifications.delivery.rate-limited']);
  return async diagnostic=>{
    if(!codes.has(diagnostic.code))return;
    return logging.submit(await contextFor(diagnostic.tenantId),{version:1,code:diagnostic.code,severity:diagnostic.code.endsWith('failed')?'error':'warn',occurrenceTime:diagnostic.occurrenceTime});
  };
}
export function qualifiedClock({clock,assuranceFor}){
  if(typeof clock?.now!=='function'||typeof assuranceFor!=='function')throw Error('NOT_ADAPTER_REQUIRED');
  return {clock:{now:()=>clock.now()},qualifyTime:async instant=>{
    try{const q=await assuranceFor(instant);return q?.quality==='qualified'&&q.instant===instant&&token(q.evidenceId);}catch{return false;}
  }};
}
// Authentication supplies the principal; Identity supplies current strong context;
// the host selects/validates the active tenant and describes authoritative resources.
// Authorisation itself evaluates session assurance, group ownership and permission.
export function iamPorts({getAuthenticatedPrincipal,directory,selectTenant,describeResource,authorise,permissionFor,subjectFromPrincipal}){
  if(![getAuthenticatedPrincipal,directory?.resolveActor,selectTenant,describeResource,authorise,permissionFor,subjectFromPrincipal].every(f=>typeof f==='function'))throw Error('NOT_ADAPTER_REQUIRED');
  return {
    async resolveCaller(event){
      const principal=await getAuthenticatedPrincipal(event);
      if(!principal||principal.standing!=='allowed'||!token(principal.principalId))return null;
      const actor=await directory.resolveActor(principal.principalId,{consistency:'strong'});
      if(!actor)return null;
      const tenant=await selectTenant({event,principal,actor});
      if(tenant?.eligible!==true||!token(tenant.tenantId))return null;
      const subject=await subjectFromPrincipal(principal);
      if(!subject)return null;
      return {tenantId:tenant.tenantId,subjectId:principal.principalId,assurance:principal.assurance,subject};
    },
    async decide(caller,action,request){
      try{
        if(!caller.subject||request.tenantId!==caller.tenantId)return denied();
        const scope=await describeResource({caller,action,request});
        const permission=await permissionFor(action);
        if(scope?.tenantId!==caller.tenantId||!scope.resource?.owningGroupId||!permission)return denied();
        const decision=await authorise({subject:caller.subject,permission,resource:scope.resource,requestTenantId:caller.tenantId});
        return decision?.allowed===true?{allowed:true,reason:'qualified'}:denied();
      }catch{return denied();}
    }
  };
}
// Configuration supplies qualified organisation values only. Profile owns personal
// preferences; never read another subject's own-profile API or raw contact record.
export function configurationReader({getConfiguration,authoriseRead,keys,project}){
  if(![getConfiguration,authoriseRead,project].every(f=>typeof f==='function')||!Array.isArray(keys)||keys.length<1||keys.length>30||!keys.every(k=>typeof k==='string'))throw Error('NOT_ADAPTER_REQUIRED');
  return async request=>{
    try{
      if(await authoriseRead(request)!==true)return null;
      const result=await getConfiguration({tenantId:request.tenantId,keys:[...keys],visibility:'server'});
      if(!result?.values||!result?.revisions)return null;
      // The projector is a declared source-policy mapping, not a default allow.
      return await project(result);
    }catch{return null;}
  };
}
// Structural ADR-0012 tasks. Scheduler owns execution; service owns due/recovery rules.
export function notificationTasks(service,workEvent,{limit=25,relay=true,audit=true}={}){
  if(!Number.isSafeInteger(limit)||limit<1||limit>100||typeof workEvent!=='function')throw Error('NOT_INVALID');
  const tasks=[{name:'notifications.dispatch',every:'1m',run:async()=>{
    const event=await workEvent('dispatch');const work=await service.due(event,limit);
    for(const item of work.items)await service.dispatch(event,item.noticeId,item.routeId);
  }}];
  if(relay)tasks.push({name:'notifications.relay',every:'1m',run:async()=>service.relay(await workEvent('relay'),limit)});
  if(audit)tasks.push({name:'notifications.audit',every:'1m',run:async()=>service.auditRelay(await workEvent('audit'),limit)});
  return tasks;
}
