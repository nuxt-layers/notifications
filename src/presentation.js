// Optional protected server dispatcher. The host owns HTTP parsing, size limits,
// origin/CSRF, authenticated context, rate limits and no-store responses.
const text=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const revision=v=>Number.isSafeInteger(v)&&v>0;
export function notificationsPresentation(service,verifyRequest){
  if(typeof verifyRequest!=='function')throw Error('NOT_DEPENDENCY_REQUIRED');
  return async (event,request)=>{
    try{
      if(!request||await verifyRequest(event,request.operation)!==true)return {ok:false,code:'NOT_DENIED'};
      const p=request.input??{};
      switch(request.operation){
        case 'inbox':return {ok:true,data:await service.inbox(event)};
        case 'queue':return {ok:true,data:await service.queue(event)};
        case 'metrics':return {ok:true,data:await service.metrics(event)};
        case 'definitions':return {ok:true,data:await service.definitions(event)};
        case 'history':if(text(p.id))return {ok:true,data:await service.history(event,p.id)};break;
        case 'read':case 'dismiss':
          if(text(p.id)&&text(p.routeId)&&revision(p.revision))return {ok:true,data:await service.markInbox(event,p.id,p.routeId,p.revision,request.operation)};
          break;
        case 'register':return {ok:true,data:await service.registerDefinition(event,p.definition)};
        case 'cancel':case 'resolve':
          if(text(p.id)&&revision(p.revision)&&text(p.reasonCode))return {ok:true,data:await (request.operation==='cancel'?service.cancel:service.resolveHeld)(event,p.id,p.revision,p.reasonCode)};
          break;
        case 'reconcile':case 'recover':
          if(text(p.id)&&text(p.routeId)&&revision(p.revision)&&text(p.reasonCode))return {ok:true,data:await (request.operation==='reconcile'?service.reconcile:service.recoverChannel)(event,p.id,p.routeId,p.revision,p.reasonCode)};
          break;
        case 'hold':case 'release':
          if(text(p.id)&&revision(p.revision)&&text(p.reasonCode))return {ok:true,data:await service.retention(event,p.id,p.revision,request.operation,p.reasonCode)};
          break;
      }
      return {ok:false,code:'NOT_INVALID'};
    }catch(error){
      const code=typeof error?.code==='string'&&/^NOT_[A-Z_]+$/.test(error.code)?error.code:'NOT_UNAVAILABLE';
      return {ok:false,code};
    }
  };
}
