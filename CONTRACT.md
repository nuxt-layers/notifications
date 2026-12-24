# Notifications public contract (development candidate 0.0.0)

## Install

`pnpm add @nuxt-layers/notifications@github:nuxt-layers/notifications#master` after acceptance, or exact candidate commit for isolated verification. Server-only ESM; Node >=26.13. No mandatory Nuxt extension or runtime dependencies (optional host-supplied Vue peer for presentation); host supplies scoped pg-compatible pool. One call:

```js
import { composeNotifications } from '@nuxt-layers/notifications'
const notifications = await composeNotifications({
  pool, clock, qualifyTime, resolveCaller, decide, resolvePolicy,
  email, relayEvent
})
```

Before startup use `migrateNotifications(migrationPool)` from `@nuxt-layers/notifications/migrations` with the owner migration credential; provision owner `notifications` with Infrastructure's new-desktop-database-owner.ps1. Runtime must be nl_notifications_runtime, never migration or bootstrap. Apply DB-01 at independent acceptance. No implicit in-memory fallback.

## Settings

No environment variables. Mandatory scope, policy and time ports. Limits: 100 routes/notice, 20 template fields/locales, 10,000 retained notices/tenant, 120 admitted notices per tenant per rolling minute, 1,000 definition versions/tenant; five bounded attempts, 60-second lease, 15-second provider timeout; eight bounded automatic policy holds (then operator-held until authorised recovery or expiry), five concurrent email attempts per tenant, 60 email attempts/minute, backpressure after ten recent failures, bounded outbox and Audit evidence capacity. Plain-text templates only; links and HTML rejected in this candidate.

## Host passes

Structural port types are exported in src/index.d.ts at the package root. All calls server-side. `resolveCaller(event)` supplies trusted tenantId, subjectId and assurance, never browser assertions. `decide(caller, action, resource)` returns allowed/reason and checks exact tenant, resource, workload permission and applicable assurance, recency and independent Audit requirements. `clock.now()` returns UTC ISO instant (millisecond precision); `qualifyTime(instant)` must confirm current acceptable source evidence, not simply timestamp validity. `resolvePolicy({tenantId,intent,definition,phase,now,target?})` returns explicit allow/hold/suppress/reject with policy version. Allow requires legalQualified, privacyQualified, sourceCurrent true and current routes containing recipient (opaque subject reference), channel, locale, notBefore, eligible and disclosureAllowed true. Preference overrides require an approved mandatory definition and overrideQualified true. Recheck source, consent, verified recipient, approved policy, quiet hours and disclosure in every invocation; unknown inputs hold. Missing Privacy/Legal Compliance contracts do not authorise default allow. Provider may resolve opaque recipient to verified destination through its own permitted current contact contract; Notifications never stores an address.

Optional email port: send({tenantId,noticeId,routeId,attemptId,recipient,message:{title,body},expiresAt,purpose,leaseUntil,signal}) and reconcile({tenantId,noticeId,routeId,attemptId}). Provider must authenticate, enforce idempotency on attempt ID, recheck current recipient eligibility and expiry immediately before handoff, and supply qualified result. Qualified terminal provider results require opaque evidenceId and providerRevision; rate-limited requires authoritative true and qualified evidenceId/providerRevision and means definitely not sent; timeout or ambiguous result must be delivery-unknown. Only authoritative not-sent reconciliation permits another attempt; no automatic retry of unknown. No Mailer API claimed until its actual public contract exists. Optional relayEvent(event) receives a committed minimal event and returns {custody:'accepted',eventId} only on explicit durable transport acceptance; failed/unknown leaves source pending. Duplicate event IDs possible. Use messageQueueRelay from the public adapters entry; see below.

Independent Audit boundary: auditPolicy({caller,action,resource}) must return {qualified:true,version,mode:'prior'|'deferred'} for every privileged action; unknown denies. An authorised intent is committed before external append; prior mode requires explicit matching custody before proceeding. Committed control evidence is inserted atomically with mutation. appendAudit(fact) returns {custody:'accepted',evidenceId:fact.id,receiptId} only after independent durable acceptance; auditRelay retries the same fact IDs. Deferred mode is permitted only by qualified policy; no fabricated Audit receipt.

Retention policy: retentionPolicy({tenantId,actor,noticeId,operation,now,notice,context:{audience,sourceResource,recipientRefs}}) must return qualified true, allowed true, version, and operation-specific flags. Release/erase/purge require noLegalHold; erase/purge require allNoticeDataAuthorised. Erase requires allowDedupTombstone; final purge requires replayHorizonClosed, allowTombstoneRemoval and prior independent Audit. Holds and active/unknown delivery, pending outbox and missing policy block erasure; no automatic legal inference. Tombstone hashes remain pseudonymous and can only be retained by approved policy.

### Neighbour adapters

Import from `@nuxt-layers/notifications/adapters`:

- `messageQueueRelay({queue,contextFor,qualifyOccurrence,classify})` maps a committed Notifications fact into the accepted Message Queue `handoff(context,sourceOutbox)` contract. Historical occurrence evidence must match the actual recorded instant; no current-time substitution. Explicit classification/disclosure is mandatory. `verifyNotificationClaim(service,workEvent,claim)` checks source-owned commitment via the authorised public query; Message Queue intake must independently verify tenant, provenance, policy and disclosure. A source checkpoint occurs only on exact acknowledged durable custody.
- `loggingDiagnostic({logging,contextFor})` sends native version-1 allowlisted technical codes through Logging's public `submit`. No raw error, payload, destination or cross-tenant context. Failure does not undo committed notification state.
- `qualifiedClock({clock,assuranceFor})` preserves Clock's synchronous now and requires a matching, qualified infrastructure-backed evidence reference.
- `iamPorts({getAuthenticatedPrincipal,directory,selectTenant,describeResource,authorise,permissionFor,subjectFromPrincipal})` uses Authentication, Identity strong directory and Authorisation public calls. The host supplies the authoritative tenant selection, exact owned resource/permission mapping and lossless session-subject mapping. It must never infer privilege from a group label or client identifier. Workload authority may be composed separately using the common caller/decide shape.
- `configurationReader({getConfiguration,authoriseRead,keys,project})` reads only explicitly authorised tenant organisation settings and retains provenance for the owner-approved projection. It does not read another person's profile or invent account preference precedence.
- `notificationTasks(service,workEvent,{limit?,relay?,audit?})` provides ADR-0012 structural task handlers (name, every, run); schedule syntax binding to Scheduler remains conditional on its actual contract.

Use `notificationPolicy({factsFor})` to derive the `resolvePolicy` port from qualified source, legal, privacy, organisation and recipient facts. Notifications intersects permitted channels, verifies email eligibility, applies preference/quiet-hour rules, and holds missing mandatory channels; the host provides facts, not the routing engine. The fact-set version must identify the effective source-owned evidence, including recipient/policy revisions; never invent a default version. The host's policy port still needs authoritative Profile preference/contact disclosure, Privacy/Legal Compliance and source-current facts. No published Profile arbitrary-recipient verified-contact/preference query sufficient for this purpose was established; never use getOwnProfile as a directory. Mailer, Audit, Scheduler, Privacy and Legal Compliance concrete package contracts were unavailable on master. No direct import or assumed API; host-provided conditional ports remain fail closed.

## Client and server functions

No client-side privileged exports. All methods accept a trusted server event first; no tenant argument. See exported types for complete request/result shapes.

- registerDefinition(event, Definition): immutable purpose/version, eligible origin, classification, mandatory flag, permitted channels, fields and locale templates. Exact duplicate allowed. Templates use {{field}} only and plain text.
- submit(event, Intent): source event/resource/revision, audience, definition version, dedup/correlation, expiry, bounded data. Stable duplicate returns existing record; differing content conflicts. Accepted is durable custody, not delivery.
- status(event,id): payload-free, recipient-free status and per-channel IDs, attempt count, next time. Scope authorisation required.
- resolveHeld(event,id,expectedRevision,reasonCode): re-evaluate policy for held intent; never silently rewrite accepted intent.
- dispatch(event,id,routeId): trusted workload invocation, ready/due only; revalidates, commits attempt before external I/O, records qualified result. Native inbox requires no external provider. Expired attempt becomes unknown; no resending unknown.
- reconcile(event,id,routeId,expectedRevision,reasonCode): recheck trusted provider evidence for unknown attempt; never infer delivery.
- cancel(event,id,expectedRevision,reasonCode): only pending channels or held intent; no retraction of attempting or sent channels.
- inbox(event,limit=50): self-scoped authorised and policy-revalidated plaintext entries, max 100; read/dismiss separate from transport.
- markInbox(event,id,routeId,expectedRevision,'read'|'dismiss'): self-scoped state mutation; repeats return prior timestamp.
- due(event,limit=25): workload-only bounded due-route and expired-attempt discovery, max 100; dispatch performs independent permission and policy validation.
- history(event,id): separately authorised payload-free attempt evidence, including uncertainty and reconciliation.
- metrics(event): separately authorised tenant aggregate decision and channel counts, pending outbox and configured/unavailable provider state; provider health is not observed.
- findSource(event,origin,sourceEvent,limit=25): separately authorised exact source lookup, payload-free, max 100.
- queue(event,limit=50), definitions(event,limit=50): separately authorised operational summaries (no recipient or message body).
- recoverChannel(event,id,routeId,expectedRevision,reasonCode): restores unavailable unattempted email or an exhausted policy-held route; does not resend unknown or transmitted delivery; next dispatch revalidates.
- retention(event,id,expectedRevision,'hold'|'release'|'erase'|'purge',reasonCode): policy-controlled notice lifecycle; returns status or {id,purged:true}.
- recipientNoticeRefs(event,recipient,limit=50): authorised rights-coordinator lookup of matching notice references, no message body or other recipients; bounded max 100 with more indicator. It is not a general recipient directory.
- eraseRecipient(event,id,recipient,expectedRevision,reasonCode): selective route/content erasure in a multi-recipient notice, with prior Audit, no hold, no selected pending/unknown delivery or pending outbox, and explicit recipientRetentionPolicy qualification that shared payload, audience, evidence and deduplication identity may be retained. Otherwise whole-notice erasure or coordinated rights resolution is required. Provider and downstream erasure are owned by those providers; no claim of complete statutory erasure.
- retireDefinition(event,purpose,version,reasonCode): remove template and fields only if no retained notice references the version and definitionRetentionPolicy explicitly qualifies removal/no hold; prior Audit required; immutable retired version cannot be registered again.
- retireAuditEvidence(event,ids,reasonCode): 1–100 exact independently checkpointed local fact IDs; prior Audit and auditRetentionPolicy qualified/no hold required; preserves new retirement evidence with batch digest. Independent Audit owns its own retention.
- auditRelay(event,limit=25): worker-only independent Audit evidence relay.
- committedEvent(event,id): authorised source commitment verification, no private store access.
- relay(event,limit=25): trusted worker, max 100 pending committed outbox facts, checkpoints only explicit matching custody.

Failures use NOT_* codes (invalid, denied, conflict, missing definition, not found, capacity, dependency unavailable, time unqualified, schema/role/isolation, storage unknown, channel/relay unavailable). Unknown storage completion is not confirmed rejection; repeat original immutable intent. Provider exception remains delivery-unknown. Never surface raw database or provider errors to untrusted callers. The service does not provide exactly-once delivery, human receipt or legal effectiveness.

## Permissions

Explicit actions notifications.definition.register, notifications.submit, notifications.status, notifications.hold.resolve, notifications.dispatch, notifications.reconcile, notifications.cancel, notifications.inbox.read, notifications.inbox.dismiss, notifications.relay, notifications.work.list, notifications.history, notifications.metrics, notifications.source.query, notifications.queue, notifications.definitions.query, notifications.channel.recover, notifications.retention, notifications.audit.relay, notifications.outbox.verify, notifications.definition.retire, notifications.audit.retire, notifications.recipient.query, notifications.recipient.erase. Definition registration, hold resolution, cancellation and reconciliation require privileged approval/recency and applicable independent Audit decision through trusted authority. Dispatch/relay are workload-only; do not expose as arbitrary HTTP endpoints. Inbox subject must match recipient. No implicit parent-tenant authority.

## Screens

Optional Vue component: import NotificationsPanel from `@nuxt-layers/notifications/operator`; mount in a host-owned authorised route. Pass request(operation,input) returning {ok,data} or {ok:false,code} via authenticated server calls; operator (visibility only), scopeKey (change on sign-in/tenant change), presentation (false disables), messages (localised label/state overrides), formatInstant (Clock presentation function), preferencesHref (host-owned local preference route). Import `@nuxt-layers/notifications/tailwind.css` in the host Tailwind entry alongside Theme Manager's public presentation.css. No registered routes, independent theme or client-side authority. Plain text rendered by interpolation, never HTML. Server adapter `notificationsPresentation(service,verifyRequest)` from `@nuxt-layers/notifications/presentation-server` dispatches only bounded presentation actions. Host must enforce authenticated POST, CSRF/origin, body limit, no-store and rate controls; all core permissions still apply. Worker, erasure and final purge operations are never exposed by the presentation adapter. Operator queue, details, definitions and counts are scoped and redacted; preference and Reporting-owned analytics remain host links. Privileged commands require an explicit reason code and confirmation; authority and policy enforce step-up independently. No WCAG conformance or GUI build/independent acceptance claimed.

## Headless surface

All implemented operations above work without Nuxt or external email. The host must supply authorised workload triggers for due work and outbox relay; no independent scheduler, queue or SMTP implementation.

## You will hit this

Identifiers are bounded 1–128 character opaque tokens (letters, digits, underscore, dot, colon, at, hyphen); IDs generated by service are UUIDs. Times are UTC Z with at most millisecond precision. Missing/unknown policy holds; missing email at intake explicitly unavailable. No raw provider payload or destination retained. This is a development foundation, not completion of NOT-01–10: actual unpublished provider adapters, Privacy-led cross-owner and downstream erasure coordination, provider-specific and installation abuse controls, and independent acceptance remain outstanding. Do not enable live personal-data processing before these gates.


## Scheduler alert and scheduled work target boundary

Additive target facet, distinct from the existing tenant-only implementation. Scheduler's EvidencePort.listAlertIntents gives durable incidentId, exact installation or tenant scope, deliveryKey, revision, remedyPermission, severity, optional deadline and safeAction. Notifications owns recipient resolution/preferences and channel decisions. Bind authorised source and tenant/installation policy; submit a registered Scheduler incident notice using deliveryKey as stable dedup identity, incidentId as source/resource ID, revision as source revision, qualified source-current fact, audience from independently verified subjects with remedyPermission, approved template and minimum safe fields. Do not fabricate a tenant or recipient for installation scope. For a genuine installation alert the target Notifications service must admit the same source-owned intent in installation scope, not the current tenant-only endpoint; missing provider/candidate leaves delivery unavailable. Only durable accepted matching notice ID and revision yields Scheduler AlertReceipt.accepted; held/no recipients or unqualified result pending/rejected/unknown as appropriate, never incident resolution or delivery proof. Query exact original notice after uncertain submission. No synchronous source callback in a Scheduler transaction. Notifications task contributions use Scheduler general Contribution with verified owner authority and stable scope; numeric elapsed seconds, no arbitrary execution. Native relay scans at the mandated cadence independently, including 30-second relay cadence; Scheduler's minimum interval 60 seconds is not a substitute for a 30-second native relay. No competing Scheduler implementation, no implied release.

```ts
export type SchedulerAlertScope = {installationId:string;kind:'installation'}|{installationId:string;kind:'tenant';tenantId:string}
export type SchedulerAlertInput = {scope:SchedulerAlertScope; incidentId:string; deliveryKey:string; revision:number; remedyPermission:string; severity:'warning'|'error'|'critical'; deadline?:string;safeAction:string}
export type SchedulerAlertResult = {status:'accepted'|'pending'|'rejected'|'unknown'|'unavailable'; incidentId:string;deliveryKey:string;revision:number;noticeId?:string}
export interface SchedulerAlertIntake<E> { submitSchedulerAlert(event:E,input:SchedulerAlertInput):Promise<SchedulerAlertResult>; reconcileSchedulerAlert(event:E,input:Pick<SchedulerAlertInput,'scope'|'incidentId'|'deliveryKey'|'revision'>):Promise<SchedulerAlertResult> }
```
The target facet is returned by approved Notifications composition. It accepts only independently bound Scheduler relay credentials and current facts, validates identical input fingerprint and exact scope on repeat, returns accepted only after durable matching custody with noticeId, and reports refusal without revealing another scope. No HTTP route or automatic positive result.


## Privacy notice admission and status binding (target, additive)

Compatibility identifier **1** for this first Privacy-facing target binding (Notifications notice-intake); this identifies the structural interface, not a release or a change to existing legacy consumers.

Bind notice-intake to Notifications' source Definition registration, submit and status. Privacy supplies scoped registered definition/version, immutable target, stable key, recipient reference, selected locale and expiry. Resolve the recipient/audience only by qualified source-authorised route and recipient facts, and render the already registered template with bounded safe references; do not query arbitrary Profile data, transmit proof/results or infer legal purpose. Verify current source, legal/privacy rules, recipient eligibility and applicable mandatory channel. Map intent revision to original immutable source event and deduplication identity. Accepted means durable intent custody, delivered requires attributable channel delivery evidence (not SMTP acceptance or reading); held/queued/unattempted maps pending; failed only terminal confirmed failure; unknown remains unknown, never resend under another key. State reflects actual required channels; a partial delivery never masks remaining required channels. Status returns the same attempt ref and qualified evidence/provenance under the current trusted scope. No new notifications routing engine or browser endpoint. Installation scope must be genuine, not represented as an invented tenant; the current tenant-only candidate remains unchanged and installation scope is a target addition.

The following structural types are owned by this provider's public contract and need no reverse dependency on Privacy. Bind the declared facet to Privacy's matching consumer port. No context field is a credential: re-establish and check registered caller/workload, precise purpose, scope, resource, revision and expiry at the provider boundary. Reference revision is source-owned and opaque; UTC time is canonical. A verified result establishes only the observed provider fact (including verified negative states); expired, incomplete or contradictory results cannot support positive downstream use. All proposed exports are target specifications and do not claim implementation, operational acceptance or release. Existing signatures and compatibility versions remain unchanged; no alternate production fallback.

```ts
export namespace PrivacyBinding {
  export type Identifier = string
  export type Instant = string
  export type Scope = { installationId: Identifier; kind: 'installation' }
    | { installationId: Identifier; kind: 'tenant'; tenantId: Identifier; ownerGroupId: Identifier }
  export type SourceRef = { owner: string; type: string; id: Identifier; scope: Scope; revision?: string }
  export type Authority = { scope: Scope; controller: SourceRef; actor: SourceRef;
    purpose: string; assurance?: SourceRef; correlationId: Identifier; deadline: Instant;
    kind: 'person'|'representative'|'guest'|'workload'|'public-intake'; proof?: SourceRef }
  export type ExternalResult<T> = { status:'verified'; value:T; source:SourceRef;
    observedAt:Instant; validUntil:Instant; revision:string } |
    { status:'refused'|'unknown'|'unavailable'; code:string }
  export type NoticeIntent = {key:string; recipient:SourceRef; template:SourceRef; target:SourceRef; expiresAt:Instant; locale:string}
  export type NoticeStatus = {attempt:SourceRef; state:'accepted'|'delivered'|'pending'|'failed'|'unknown'; evidence?:SourceRef}
  export interface PrivacyNoticePort {
    request(c:Authority, x:NoticeIntent):Promise<ExternalResult<NoticeStatus>>
    status(c:Authority, attempt:SourceRef):Promise<ExternalResult<NoticeStatus>>
  }
}
```

The composed provider exposes the matching PrivacyBinding interface via its server-only `privacy` facet (or typed binding adapter for direct-source composition). Only authorised registered owner operations are admitted. Provider-specific data and receipts remain provider-owned; mapping must preserve all negative and uncertain outcomes. Independent substitutes assert exact reference/scope/identity, refusal, stale/unknown evidence and idempotency where applicable; production activation requires accepted compatible implementation and evidence.

## UUID Generator dependency binding

Provider: `UUIDGenerator` contract version 1 (`1.0.0-target`), root package `@nuxt-layers/uuid-generator`; consult its root `CONTRACT.md`. This is a required dependency for record identity. The published target is sufficient for implementation and isolated contract substitutes, not proof of installed or operational compatibility.

Use the synchronous `generate-uuid` operation, `generateUuid(7)`. Accept only `result.ok === true` with the requested supported version, RFC variant 2, canonical lowercase `result.value.text` and matching 16-octet bytes; project the text to any existing owner-local ID-only binding. Do not change existing owner-local signatures or pass business context into the UUID library. No new host business service or provider API is implied.

Refuse the affected new allocation or admission using the owner's existing failure result; do not fabricate an identifier or silently fall back. Map `ok: false` or invalid provider output safely at the owner boundary without disclosing raw identifiers or provider exceptions. The record owner enforces scope and atomic uniqueness; retry a confirmed collision only within its bounded policy, never overwrite, and preserve an already allocated identifier on command replay or import. UUID validity does not grant access, prove existence, or establish trusted time. Test-only substitutes reproduce both successful and failed typed results; operational use requires independently accepted compatible revisions.
