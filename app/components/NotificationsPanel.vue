<script setup>
import { ref, computed, watch, onMounted } from 'vue'
const props=defineProps({
  request:{type:Function,required:true},
  operator:{type:Boolean,default:false},
  presentation:{type:Boolean,default:true},
  scopeKey:{type:String,required:true},
  messages:{type:Object,default:()=>({})},
  formatInstant:{type:Function,default:value=>value},
  preferencesHref:{type:String,default:''}
})
const defaults={title:'Notifications',inbox:'My notifications',queue:'Delivery queue',definitions:'Definitions and rules',metrics:'Overview',refresh:'Refresh',loading:'Loading…',error:'Operation unavailable. Refresh or ask an administrator.',empty:'No authorised records.',read:'Mark read',dismiss:'Dismiss',detail:'Details',close:'Close details',resolve:'Resolve hold',cancel:'Cancel pending',reconcile:'Reconcile delivery',recover:'Restore channel',hold:'Place legal hold',release:'Release legal hold',confirm:'Confirm action',back:'Back',reason:'Reason code',success:'Operation completed.',notice:'Notice',purpose:'Purpose',state:'State',channel:'Channel',attempts:'Attempts',version:'Version',origin:'Source',policy:'Policy version',recorded:'Recorded',next:'Next eligible time',provider:'Provider',audit:'Pending Audit evidence',events:'Pending lifecycle events',preferences:'Manage preferences',register:'Register definition',definitionJson:'Approved definition JSON',submit:'Register approved version',details:'Notice details',received:'Received',unread:'Unread',readState:'Read',notObserved:'Provider health not observed',explain:'Provider acceptance does not establish human receipt.',retention:'Retention',review:'Review and confirm',permission:'Controls require independent server authorisation.'}
const t=(k)=>props.messages[k]??defaults[k]??k
const view=ref('inbox'), data=ref(null), detail=ref(null), busy=ref(false), error=ref(''), announcement=ref(''), pending=ref(null), reason=ref(''), definitionJson=ref('')
let generation=0
const tabs=computed(()=>props.operator?['inbox','queue','definitions','metrics']:['inbox'])
const safePreferences=computed(()=>/^\/(?!\/)[^\s\\]*$/.test(props.preferencesHref)?props.preferencesHref:'')
const entries=computed(()=>data.value?.entries??[])
const queue=computed(()=>Array.isArray(data.value)?data.value:[])
const fmt=(v)=>v?props.formatInstant(v):'—'
const states={accepted:'Accepted',held:'Held',rejected:'Rejected',suppressed:'Suppressed',ready:'Ready',attempting:'Attempting','provider-accepted':'Provider accepted','delivered-evidence':'Delivery evidenced','delivery-unknown':'Delivery unknown','inbox-ready':'Available in inbox',failed:'Failed',expired:'Expired',cancelled:'Cancelled',bounced:'Bounced',unavailable:'Unavailable',configured:'Configured',erased:'Erased'}
const state=(v)=>props.messages['state.'+v]??states[v]??v
async function run(operation,input,apply){
  const g=++generation;busy.value=true;error.value='';announcement.value=''
  try{
    const response=await props.request(operation,input)
    if(g!==generation)return
    if(response?.ok!==true)throw Error('unavailable')
    apply(response.data)
  }catch{if(g===generation){error.value=t('error');data.value=null;detail.value=null}}
  finally{if(g===generation)busy.value=false}
}
async function load(){
  pending.value=null;detail.value=null;data.value=null
  if(!props.presentation)return
  await run(view.value,{},v=>data.value=v)
}
function switchView(tab){if(!tabs.value.includes(tab))return;view.value=tab;void load()}
async function openDetail(id){pending.value=null;detail.value=null;await run('history',{id},v=>detail.value=v)}
async function mark(entry,operation){
  await run(operation,{id:entry.noticeId,routeId:entry.routeId,revision:entry.revision},()=>{})
  if(!error.value){await load();if(!error.value)announcement.value=t('success')}
}
function propose(operation,notice,route){
  pending.value={operation,id:notice.id,revision:notice.revision,routeId:route?.id}
  reason.value=''
}
async function confirm(){
  const command=pending.value
  if(!command||!reason.value.match(/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/))return
  pending.value=null
  await run(command.operation,{id:command.id,revision:command.revision,routeId:command.routeId,reasonCode:reason.value},()=>{})
  if(!error.value){await load();if(!error.value)announcement.value=t('success')}
}
async function register(){
  let definition;try{definition=JSON.parse(definitionJson.value)}catch{error.value=t('error');return}
  await run('register',{definition},()=>{})
  if(!error.value){definitionJson.value='';await load();if(!error.value)announcement.value=t('success')}
}
watch(()=>[props.scopeKey,props.operator,props.presentation],()=>{generation++;data.value=null;detail.value=null;pending.value=null;reason.value='';definitionJson.value='';view.value='inbox';void load()})
onMounted(load)
</script>
<template>
  <section v-if="presentation" class="grid gap-4 bg-fill-base-default text-pen-base-default" :aria-busy="busy">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">{{ t('title') }}</h1>
      <button type="button" class="rounded border border-edge-primary-default bg-fill-primary-default px-3 py-2 text-pen-primary-default focus-visible:outline focus-visible:outline-2" :disabled="busy" @click="load">{{ t('refresh') }}</button>
    </header>
    <nav :aria-label="t('title')" class="flex flex-wrap gap-2">
      <button v-for="tab in tabs" :key="tab" type="button" :aria-current="view===tab?'page':undefined" :disabled="busy" class="rounded border px-3 py-2 focus-visible:outline focus-visible:outline-2" :class="view===tab?'border-edge-accent-selected bg-fill-accent-selected text-pen-accent-selected':'border-edge-secondary-default bg-fill-secondary-default text-pen-secondary-default'" @click="switchView(tab)">{{ t(tab) }}</button>
      <a v-if="safePreferences" :href="safePreferences" class="underline text-pen-link-default">{{ t('preferences') }}</a>
    </nav>
    <p v-if="busy" role="status">{{ t('loading') }}</p>
    <p v-if="error" role="alert" class="text-pen-error-default">{{ error }}</p>
    <p v-if="announcement" role="status">{{ announcement }}</p>
    <template v-if="data && view==='inbox'">
      <h2 class="text-xl font-semibold">{{ t('inbox') }}</h2>
      <p v-if="!entries.length">{{ t('empty') }}</p>
      <ul class="grid gap-3">
        <li v-for="entry in entries" :key="entry.routeId" class="rounded border border-edge-base-default p-3">
          <h3 class="font-semibold">{{ entry.title }}</h3>
          <p class="whitespace-pre-wrap break-words">{{ entry.body }}</p>
          <p>{{ fmt(entry.recordedAt) }} · {{ entry.readAt?t('readState'):t('unread') }}</p>
          <div class="flex flex-wrap gap-2">
            <button v-if="!entry.readAt" type="button" :disabled="busy" class="rounded border border-edge-secondary-default px-3 py-2 focus-visible:outline focus-visible:outline-2" @click="mark(entry,'read')">{{ t('read') }}</button>
            <button type="button" :disabled="busy" class="rounded border border-edge-secondary-default px-3 py-2 focus-visible:outline focus-visible:outline-2" @click="mark(entry,'dismiss')">{{ t('dismiss') }}</button>
          </div>
        </li>
      </ul>
    </template>
    <template v-if="data && view==='queue' && operator">
      <h2 class="text-xl font-semibold">{{ t('queue') }}</h2>
      <p>{{ t('explain') }}</p>
      <p v-if="!queue.length">{{ t('empty') }}</p>
      <div v-else class="overflow-x-auto">
        <table class="w-full border-collapse text-left">
          <caption class="sr-only">{{ t('queue') }}</caption>
          <thead><tr><th scope="col">{{ t('purpose') }}</th><th scope="col">{{ t('state') }}</th><th scope="col">{{ t('channel') }}</th><th scope="col">{{ t('detail') }}</th></tr></thead>
          <tbody><tr v-for="notice in queue" :key="notice.id" class="border-t border-edge-base-default">
            <td class="p-2 break-all">{{ notice.purpose }}</td><td class="p-2">{{ state(notice.decision) }}</td>
            <td class="p-2"><ul><li v-for="route in notice.channels" :key="route.id">{{ route.channel }} · {{ state(route.state) }}</li></ul></td>
            <td class="p-2"><button type="button" class="underline focus-visible:outline focus-visible:outline-2" :disabled="busy" @click="openDetail(notice.id)">{{ t('detail') }} — {{ notice.id.slice(0,8) }}</button></td>
          </tr></tbody>
        </table>
      </div>
      <section v-if="detail" class="grid gap-3 rounded border border-edge-base-default p-3">
        <header class="flex flex-wrap justify-between"><h3 class="font-semibold">{{ t('details') }}</h3><button type="button" class="underline" @click="detail=null;pending=null">{{ t('close') }}</button></header>
        <dl class="grid gap-1"><dt>{{ t('notice') }}</dt><dd class="break-all">{{ detail.id }}</dd><dt>{{ t('policy') }}</dt><dd>{{ detail.policyVersion }}</dd><dt>{{ t('recorded') }}</dt><dd>{{ fmt(detail.recordedAt) }}</dd></dl>
        <p>{{ t('permission') }}</p>
        <div class="flex flex-wrap gap-2">
          <button v-if="detail.decision==='held'" type="button" :disabled="busy" class="rounded border px-3 py-2" @click="propose('resolve',detail)">{{ t('resolve') }}</button>
          <button v-if="detail.decision==='held'||detail.channels.some(r=>['ready','held','unavailable'].includes(r.state))" type="button" :disabled="busy" class="rounded border px-3 py-2" @click="propose('cancel',detail)">{{ t('cancel') }}</button>
          <button type="button" :disabled="busy" class="rounded border px-3 py-2" @click="propose(detail.retention?.hold?'release':'hold',detail)">{{ t(detail.retention?.hold?'release':'hold') }}</button>
        </div>
        <ul class="grid gap-2">
          <li v-for="route in detail.channels" :key="route.id" class="rounded border border-edge-base-default p-2">
            <p>{{ route.channel }} · {{ state(route.state) }} · {{ t('attempts') }}: {{ route.attemptCount }}</p>
            <p>{{ t('next') }}: {{ fmt(route.nextAt) }}</p>
            <button v-if="['delivery-unknown','provider-accepted'].includes(route.state)" type="button" :disabled="busy" class="rounded border px-3 py-2" @click="propose('reconcile',detail,route)">{{ t('reconcile') }}</button>
            <button v-if="route.state==='unavailable'||(route.state==='held'&&!route.nextAt)" type="button" :disabled="busy" class="rounded border px-3 py-2" @click="propose('recover',detail,route)">{{ t('recover') }}</button>
          </li>
        </ul>
        <h4 class="font-semibold">{{ t('attempts') }}</h4>
        <p v-if="!detail.attempts.length">{{ t('empty') }}</p>
        <ol><li v-for="attempt in detail.attempts" :key="attempt.id">{{ attempt.channel }} · {{ fmt(attempt.startedAt) }} · {{ state(attempt.outcome) }}<span v-if="attempt.reconciled"> · {{ state(attempt.reconciled) }}</span></li></ol>
      </section>
      <form v-if="pending" class="grid gap-2 rounded border border-edge-warning-default p-3" @submit.prevent="confirm">
        <h3 class="font-semibold">{{ t('review') }}: {{ t(pending.operation) }}</h3>
        <label class="grid gap-1">{{ t('reason') }}<input v-model="reason" required maxlength="128" pattern="[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}" class="rounded border border-edge-input-default bg-fill-input-default p-2 text-pen-input-default focus-visible:outline focus-visible:outline-2"></label>
        <div class="flex flex-wrap gap-2"><button type="submit" :disabled="busy" class="rounded border px-3 py-2">{{ t('confirm') }}</button><button type="button" class="rounded border px-3 py-2" @click="pending=null">{{ t('back') }}</button></div>
      </form>
    </template>
    <template v-if="data && view==='definitions' && operator">
      <h2 class="text-xl font-semibold">{{ t('definitions') }}</h2>
      <p v-if="!queue.length">{{ t('empty') }}</p>
      <ul class="grid gap-2"><li v-for="definition in queue" :key="definition.purpose+':'+definition.version" class="rounded border border-edge-base-default p-2">{{ definition.purpose }} · {{ definition.retired?state('erased'):'' }} · {{ t('version') }} {{ definition.version }} · {{ definition.origin }} · {{ definition.channels.join(', ') }} · {{ definition.locales.join(', ') }}</li></ul>
      <form class="grid gap-2 rounded border border-edge-base-default p-3" @submit.prevent="register">
        <h3 class="font-semibold">{{ t('register') }}</h3>
        <label class="grid gap-1">{{ t('definitionJson') }}<textarea v-model="definitionJson" rows="8" required maxlength="120000" class="rounded border border-edge-input-default bg-fill-input-default p-2 text-pen-input-default"></textarea></label>
        <button type="submit" :disabled="busy" class="rounded border px-3 py-2">{{ t('submit') }}</button>
      </form>
    </template>
    <template v-if="data && view==='metrics' && operator">
      <h2 class="text-xl font-semibold">{{ t('metrics') }}</h2>
      <p>{{ t('notObserved') }}</p><p>{{ t('events') }}: {{ data.pendingEvents }} · {{ t('audit') }}: {{ data.pendingAudit }}</p>
      <dl><dt>{{ t('provider') }} — {{ t('inbox') }}</dt><dd>{{ state(data.providers.inApp) }}</dd><dt>{{ t('provider') }} — email</dt><dd>{{ state(data.providers.email) }}</dd></dl>
      <ul><li v-for="item in data.noticeCounts" :key="item.state">{{ state(item.state) }}: {{ item.count }}</li></ul>
      <ul><li v-for="item in data.channelCounts" :key="item.channel+':'+item.state">{{ item.channel }} · {{ state(item.state) }}: {{ item.count }}</li></ul>
    </template>
  </section>
</template>
