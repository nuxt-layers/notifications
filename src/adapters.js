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

// Notifications-owned routing. The source facts provider is a composition of
// qualified domain/IAM/Profile/Privacy/Legal/Configuration reads, not a routing engine.
export function notificationPolicy({factsFor}){
  if(typeof factsFor!=='function')throw Error('NOT_ADAPTER_REQUIRED');
  const supported=new Set(['in-app','email']);
  const validChannels=v=>Array.isArray(v)&&v.every(c=>supported.has(c))&&new Set(v).size===v.length;
  const instant=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v));
  return async request=>{
    const hold={decision:'hold',version:'unqualified'};
    try{
      const f=await factsFor(request);
      if(!token(f?.version)||f.source?.qualified!==true||f.legal?.qualified!==true||f.privacy?.qualified!==true||f.organisation?.qualified!==true)return hold;
      if(f.source.current!==true)return {decision:'hold',version:f.version};
      if(f.source.originAllowed!==true)return {decision:'reject',version:f.version};
      if(!validChannels(f.legal.channels)||!validChannels(f.legal.requiredChannels)||!validChannels(f.organisation.channels)||!Array.isArray(f.recipients)||f.recipients.length>100||!instant(request.now))return hold;
      const seen=new Set(),routes=[];
      for(const person of f.recipients){
        if(!token(person.recipient)||seen.has(person.recipient)||typeof person.eligible!=='boolean'||person.privacy?.qualified!==true||!validChannels(person.privacy.channels)||!validChannels(person.disclosureChannels))return hold;
        seen.add(person.recipient);
        if(!person.eligible||(request.target&&person.recipient!==request.target.recipient))continue;
        if(person.preferences?.qualified!==true||!validChannels(person.preferences.channels)||typeof person.locale!=='string'||!Object.hasOwn(request.definition.templates,person.locale))return hold;
        const eligible=[];
        for(const channel of request.definition.channels){
          if(request.target&&channel!==request.target.channel)continue;
          if(!f.legal.channels.includes(channel)||!person.privacy.channels.includes(channel)||!person.disclosureChannels.includes(channel)||!f.organisation.channels.includes(channel))continue;
          if(channel==='email'&&person.emailVerified!==true)continue;
          // A view of existing in-app content still requires current eligible disclosure;
          // quiet hours and personal delivery preference are not an access grant.
          if(request.phase==='view'){
            if(channel!=='in-app')continue;
            eligible.push({recipient:person.recipient,channel,locale:person.locale,notBefore:request.now,eligible:true,disclosureAllowed:true});
            continue;
          }
          const preference=person.preferences.channels.includes(channel);
          const override=request.definition.mandatory===true&&f.legal.preferenceOverrideAllowed===true&&f.privacy.preferenceOverrideAllowed===true&&f.organisation.preferenceOverrideAllowed===true&&person.privacy.preferenceOverrideAllowed===true;
          if(!preference&&!override)continue;
          const quiet=person.preferences.nextAllowedAt?.[channel];
          if(!instant(quiet))return hold;
          const overrideQuiet=Date.parse(quiet)>Date.parse(request.now)&&override&&f.legal.quietHoursOverrideAllowed===true;
          const notBefore=overrideQuiet||Date.parse(quiet)<=Date.parse(request.now)?request.now:quiet;
          if(Date.parse(notBefore)>=Date.parse(request.intent.expiresAt))continue;
          eligible.push({recipient:person.recipient,channel,locale:person.locale,notBefore,eligible:true,disclosureAllowed:true,...(!preference||overrideQuiet?{preferenceOverride:true,overrideQualified:true}:{})});
        }
        // Missing required statutory route is unknown, not suppression or a completed notice.
        if(request.phase!=='view'&&f.legal.requiredChannels.some(c=>(!request.target||request.target.channel===c)&&!eligible.some(r=>r.channel===c)))return {decision:'hold',version:f.version};
        routes.push(...eligible);
        if(routes.length>100)return hold;
      }
      if(request.phase!=='view'&&f.legal.requiredChannels.length&&!routes.length)return {decision:'hold',version:f.version};
      return routes.length?{decision:'allow',version:f.version,legalQualified:true,privacyQualified:true,sourceCurrent:true,routes}:{decision:'suppress',version:f.version};
    }catch{return hold;}
  };
}
