import test from 'node:test';
import assert from 'node:assert/strict';
import {messageQueueRelay,verifyNotificationClaim,loggingDiagnostic,qualifiedClock,notificationTasks} from '../src/adapters.js';
import {notificationsPresentation} from '../src/presentation.js';
const fact={schemaVersion:1,id:'event-1',tenantId:'tenant-1',noticeId:'notice-1',revision:2,kind:'accepted',occurredAt:'2026-12-05T12:00:00.000Z',purpose:'test',correlation:'correlation-1'};
const qualifyOccurrence=async f=>({quality:'qualified',instant:f.occurredAt,evidenceId:'clock-1'});
const classify=async()=>({allowed:true,classification:'technical'});
test('queue relay requires matching durable custody and acknowledgement',async()=>{
  let claim;
  const relay=messageQueueRelay({queue:{handoff:async(ctx,source)=>{
    assert.equal(ctx,'tenant-1');
    claim=await source.claim();
    const receipt={state:'accepted',eventId:fact.id,checkpoint:fact.id,transportId:'transport-1'};
    await source.acknowledge(claim,receipt);
    return receipt;
  }},contextFor:t=>t,qualifyOccurrence,classify});
  assert.deepEqual(await relay(fact),{custody:'accepted',eventId:fact.id});
  assert.equal(claim.event.correlationId,fact.id);
  assert.equal(await verifyNotificationClaim({committedEvent:async()=>fact},{},claim),true);
  claim.event.payload.revision=999;
  assert.equal(await verifyNotificationClaim({committedEvent:async()=>fact},{},claim),false);
});
test('unqualified occurrence cannot be handed off',async()=>{
  let calls=0;
  const relay=messageQueueRelay({queue:{handoff:async()=>{calls++}},contextFor:t=>t,qualifyOccurrence:async()=>null,classify});
  assert.equal((await relay(fact)).custody,'unknown');assert.equal(calls,0);
});
test('unacknowledged transport acceptance does not checkpoint',async()=>{
  const relay=messageQueueRelay({queue:{handoff:async()=>({state:'accepted',eventId:fact.id,checkpoint:fact.id,transportId:'transport-1'})},contextFor:t=>t,qualifyOccurrence,classify});
  assert.equal((await relay(fact)).custody,'unknown');
});
test('logging emits a bounded native diagnostic without sensitive data',async()=>{
  let sent;
  const diagnostic=loggingDiagnostic({logging:{submit:async(event,input)=>{sent={event,input}}},contextFor:t=>t});
  await diagnostic({tenantId:'tenant-1',code:'notifications.delivery.failed',occurrenceTime:fact.occurredAt,body:'private'});
  assert.deepEqual(sent,{event:'tenant-1',input:{version:1,code:'notifications.delivery.failed',severity:'error',occurrenceTime:fact.occurredAt}});
});
test('qualified clock never treats wrong occurrence as valid',async()=>{
  const q=qualifiedClock({clock:{now:()=>fact.occurredAt},assuranceFor:async()=>({instant:'wrong',evidenceId:'evidence',quality:'qualified'})});
  assert.equal(await q.qualifyTime(q.clock.now()),false);
});
test('presentation refuses missing authority and worker operations',async()=>{
  const service={inbox:async()=>({entries:[]}),dispatch:async()=>{throw Error('not exposed')}};
  assert.deepEqual(await notificationsPresentation(service,async()=>false)({}, {operation:'inbox'}),{ok:false,code:'NOT_DENIED'});
  assert.deepEqual(await notificationsPresentation(service,async()=>true)({}, {operation:'dispatch'}),{ok:false,code:'NOT_INVALID'});
  assert.deepEqual(await notificationsPresentation(service,async()=>true)({}, {operation:'inbox'}),{ok:true,data:{entries:[]}});
});
test('tasks dispatch only the bounded discovered routes',async()=>{
  const dispatched=[];
  const tasks=notificationTasks({due:async()=>({items:[{noticeId:'n',routeId:'r'}]}),dispatch:async(...args)=>dispatched.push(args)},async()=>'worker',{relay:false,audit:false});
  await tasks[0].run();assert.deepEqual(dispatched,[['worker','n','r']]);
});
