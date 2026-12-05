import type {Caller,EventRecord,Notifications,Options} from './index.js'
export type QualifiedTime={instant:string;evidenceId:string;quality:'qualified'}
export interface QueueClaim {checkpoint:string;commitmentEvidence:string;event:{tenantId:string;producerId:string;eventId:string;eventType:string;schemaVersion:number;resourceId:string;resourceRevision:string;correlationId:string;occurredAt:QualifiedTime;classification:string;payload:unknown}}
export interface QueueAccepted {state:'accepted';eventId:string;transportId:string;checkpoint:string}
export function messageQueueRelay<C>(options:{queue:{handoff(context:C,source:{claim():Promise<QueueClaim|null>;acknowledge(claim:QueueClaim,receipt:QueueAccepted):Promise<void>}):Promise<QueueAccepted|{state:string}>};contextFor(tenantId:string):C|Promise<C>;qualifyOccurrence(fact:EventRecord):Promise<QualifiedTime|null>;classify(fact:EventRecord):Promise<{allowed:boolean;classification:string;correlationAllowed?:boolean}>}):NonNullable<Options<C>['relayEvent']>
export function verifyNotificationClaim<E>(service:Notifications<E>,workEvent:E,claim:QueueClaim):Promise<boolean>
export function loggingDiagnostic<C>(options:{logging:{submit(event:C,input:{version:1;code:string;severity:'error'|'warn';occurrenceTime:string}):Promise<unknown>};contextFor(tenantId:string):C|Promise<C>}):NonNullable<Options<C>['diagnostic']>
export function qualifiedClock(options:{clock:{now():string};assuranceFor(instant:string):Promise<QualifiedTime|null>}):{clock:{now():string};qualifyTime(instant:string):Promise<boolean>}
export function iamPorts<E,P extends {principalId:string;standing:string;assurance:unknown},A,S,R extends {owningGroupId:string},K extends string>(options:{getAuthenticatedPrincipal(event:E):Promise<P|null>;directory:{resolveActor(id:string,options:{consistency:'strong'}):Promise<A|null>};selectTenant(input:{event:E;principal:P;actor:A}):Promise<{eligible:boolean;tenantId:string}|null>;subjectFromPrincipal(principal:P):S|Promise<S>;describeResource(input:{caller:Caller;action:string;request:Record<string,unknown>}):Promise<{tenantId:string;resource:R}|null>;permissionFor(action:string):K|Promise<K>;authorise(input:{subject:S;permission:K;resource:R;requestTenantId:string}):Promise<{allowed:boolean}>}):{resolveCaller(event:E):Promise<(Caller&{subject:S})|null>;decide(caller:Caller,action:string,resource:Record<string,unknown>):Promise<{allowed:boolean;reason:string}>}
export function configurationReader<C,R>(options:{getConfiguration(input:{tenantId:string;keys:string[];visibility:'server'}):Promise<C>;authoriseRead(request:{tenantId:string}):Promise<boolean>;keys:string[];project(result:C):Promise<R>|R}):(request:{tenantId:string})=>Promise<R|null>
export function notificationTasks<E>(service:Notifications<E>,workEvent:(action:string)=>E|Promise<E>,options?:{limit?:number;relay?:boolean;audit?:boolean}):{name:string;every:string;run():Promise<unknown>}[]

import type {Channel,Policy,PolicyRequest} from './index.js'
export interface RoutingFacts {
 version:string;
 source:{qualified:true;current:boolean;originAllowed:boolean};
 legal:{qualified:true;channels:Channel[];requiredChannels:Channel[];preferenceOverrideAllowed?:boolean;quietHoursOverrideAllowed?:boolean};
 privacy:{qualified:true;preferenceOverrideAllowed?:boolean};
 organisation:{qualified:true;channels:Channel[];preferenceOverrideAllowed?:boolean};
 recipients:{recipient:string;eligible:boolean;locale:string;emailVerified?:boolean;disclosureChannels:Channel[];privacy:{qualified:true;channels:Channel[];preferenceOverrideAllowed?:boolean};preferences:{qualified:true;channels:Channel[];nextAllowedAt:Partial<Record<Channel,string>>}}[];
}
export function notificationPolicy(options:{factsFor(request:PolicyRequest):Promise<RoutingFacts|null>}):(request:PolicyRequest)=>Promise<Policy>
