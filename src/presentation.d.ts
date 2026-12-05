import type {Notifications} from './index.js'
export type PresentationOperation='inbox'|'queue'|'metrics'|'definitions'|'history'|'read'|'dismiss'|'register'|'cancel'|'resolve'|'reconcile'|'recover'|'hold'|'release'
export interface PresentationRequest {operation:PresentationOperation;input?:Record<string,unknown>}
export function notificationsPresentation<E>(service:Notifications<E>,verifyRequest:(event:E,operation:PresentationOperation)=>boolean|Promise<boolean>):(event:E,request:PresentationRequest)=>Promise<{ok:true;data:unknown}|{ok:false;code:string}>
