# Notifications public contract

`@nuxt-layers/notifications` accepts authorised, purpose-specific notices from source services, routes them to the right people through permitted channels, keeps the in-application inbox and reports qualified delivery evidence. Consumers compose it once and use it without implementing notification storage, routing, retries or state.

**Version 1.0.0-target.** MUST, MUST NOT, SHOULD and MAY are used in the sense of RFC 2119. The approved conceptual design (entry *Notifications design* in [RESOURCES.md](RESOURCES.md)) governs behaviour; this contract states the interface that implements it. Where this contract is silent, the design applies; a conflict is resolved at the design.

| Surface | Status |
|---|---|
| Target surface: composition with `contractVersion: 1`, sections [Install](#install) to [Conformance](#conformance-and-test-doubles) | Specified. Not implemented, verified, released or accepted |
| [Candidate surface](#candidate-surface-compatibility): composition without `contractVersion` | Implemented as a development candidate (package version `0.0.0`). Not released or accepted |
| Scheduler alert, Privacy, Subscription, owner and consumer-port facets | Specified additions. Not implemented |

Compatibility rule: a rebuild MUST keep every name, signature, action string, error code, event shape, component prop and migration of the candidate surface, so existing callers need no change. The target surface is additive and is selected explicitly. The two surfaces share the `notifications` schema and migrations; released migrations are never edited.

**Ownership.** Notifications owns notice definitions and rendering rules, durable intake and deduplication, recipient and channel state, effective policy evidence, delivery attempts and reconciliation, inbox state, and its events and outbox. It does not own business facts, deadlines or resulting actions (originating artefact); identity, standing or grants (IAM); contact details, channel or quiet-hour preferences (Profile); consent, rights or legal qualification (Privacy, Legal Compliance); settings approval (Configuration); email transport (Mailer); scheduling, approval or event transport (Scheduler, Workflow, Message Queue); independent evidence, diagnostics, monitoring, reports or search (Audit, Logging, Observability, Reporting, Search). A notice is not a business event, consent, identity verification, legal service, acknowledgement or completed task, and no transport result proves a person read it. Campaigns, contact lists, address books, general messaging, bulk mail, device tokens and authentication challenges are out of scope.

## Install

The package is `@nuxt-layers/notifications`, server-only ESM with an optional Nuxt presentation. It is installed from the repository once accepted, or from an exact candidate commit for isolated verification. The host supplies a scoped `pg`-compatible pool for PostgreSQL 18 (infrastructure requirement DB-01) with separate migration and runtime roles. There is no in-memory, file or permissive fallback (ADR-0012 DEP-01–08), and test doubles are refused in operational configuration.

```ts
// server/plugins/notifications.ts
import { composeNotifications } from '@nuxt-layers/notifications'
import { migrateNotifications } from '@nuxt-layers/notifications/migrations'

await migrateNotifications(migrationPool)                       // owner migration credential, before startup
const notifications = await composeNotifications({
  contractVersion: 1, installationId, pool: runtimePool,
  resolveCaller, decide, clock, newId, protection,
  settings, eligibility, privacy, audit, scheduler,             // required
  profile, mailer                                               // required only for external email
})
```

With `contractVersion: 1` the target types are those in this document, exported as the namespace `V1` (`import type { V1 } from '@nuxt-layers/notifications'`), so the candidate's type names keep their meaning. `composeNotifications` is overloaded on `contractVersion`; an unknown value is refused. The composition result is `V1.Notifications<E>`: the [service](#service-interface), `tasks`, `close()`, the [Scheduler alert](#scheduler-alerts) methods and the [Privacy facets](#privacy-facets).

Composition validates providers, schema version, runtime role and isolation, setting declarations, clock and protected keys, and runs the recovery scan before starting workers. It rejects with `NotificationsError` (`STORAGE_UNAVAILABLE`, `CONFIGURATION_UNAVAILABLE`, …) rather than start partially. Host wiring for one composition is at most 50 lines. `close()` stops admission and claims, lets in-flight work settle within its timeout, persists uncertain outcomes and releases resources without resetting claims or losing the outbox.

| Export | Contents |
|---|---|
| `.` | `composeNotifications`, types, `NotificationsError`, `notificationsErrorCatalogue` |
| `./migrations` | `migrateNotifications(pool)` |
| `./adapters` | Provider and consumer-port adapters |
| `./presentation-server` | Candidate presentation dispatcher |
| `./nuxt` | Nuxt module registering the HTTP API and screens (target) |
| `./operator`, `./tailwind.css` | Candidate Vue panel and styles |

The Nuxt module takes `{ http?: boolean, presentation?: boolean, basePath?: string }`, defaults `false`, `false`, `/notifications`. `presentation: true` requires `http: true`. A disabled feature registers no route, component, navigation or client code. The package ships `help/en-GB`, `i18n/en-GB.json` and `infrastructure-requirements.json`, and has no install scripts.

## Settings

Notifications reads no environment variables. Runtime settings are declared to Configuration in the `notifications.` namespace and read through the `settings` port. Installation values are ceilings; a tenant may only narrow them; the most specific authorised value applies within legal and security floors. A missing mandatory value or invalid revision holds affected work. Changes apply at the next evaluation, never to past evidence, and each route records the revision used. Secrets are never setting values.

| Key | Default | Bounds and rule |
|---|---|---|
| `channels.enabled` | `['inbox']` | Subset of `inbox`, `email`, bound adapter IDs; a missing required channel holds |
| `channels.bindings` | `{}` | Channel to opaque provider binding; step-up and audit; in-flight work keeps its binding |
| `priority.exceptions` | `[]` | Registered qualified exception references only; never marketing |
| `limits.intentsPerMinute` | `60` | Per tenant; lower only |
| `limits.pendingRoutes` | `10000` | Per tenant; lower only |
| `limits.tenantConcurrency` | `10` | Lower only |
| `limits.providerConcurrency` | `5` | Lower only |
| `limits.installationConcurrency` | `100` | 1–1000, with capacity evidence |
| `retry.maxAttempts` | `5` | 1–5 |
| `retry.delays` | `PT30S, PT2M, PT10M, PT1H` | 30 s–24 h, non-decreasing, ±20 % jitter |
| `retention.contentDays` | `90` | 1–3650, within lawful authority |
| `retention.evidenceDays` | `365` | 1–3650 |
| `retention.tombstoneDays` | `365` | 1–3650, at least the source replay horizon |
| `locale.fallback` | `en-GB` | BCP 47; approved copy only |
| `work.enabled` | `true` | Installation; pausing keeps custody |
| `relay.enabled` | `false` | Installation; needs the relay port |

`presentation.enabled` and `http.enabled` are composition choices (the Nuxt module options), not runtime toggles.

Fixed limits: 32 KiB per instruction; 1,000 recipients per notice; 3 routes per recipient; 30-day maximum lifetime; 100 entries per bulk action; page size 50 by default, 100 at most; 256 provider evidence facts per route; export at most 10,000 rows and 10 MiB, expiring after 24 h; provider call timeout 15 s; work claim 60 s, renewable; circuit opens after 5 transient failures in 60 s and probes once after 60 s.

## Host passes

All ports are server-side, asynchronous unless stated, and fail closed. A thrown error, rejection, timeout or malformed reply means *unknown* for that fact: the affected work is held or refused, never allowed by default.

```ts
export type Permission = 'notifications.submit' | 'notifications.status.read' | 'notifications.evidence.read' | 'notifications.cancel'
  | 'notifications.recover' | 'notifications.operate' | 'notifications.inbox.read' | 'notifications.inbox.manage'
  | 'notifications.definitions.read' | 'notifications.definitions.manage' | 'notifications.definitions.publish'
  | 'notifications.settings.read' | 'notifications.settings.manage' | 'notifications.report.read' | 'notifications.export'
  | 'notifications.retention.read' | 'notifications.retention.manage' | 'notifications.worker' | 'notifications.evidence.ingest'
export type TaskName = 'notifications.dispatch-due' | 'notifications.reconcile' | 'notifications.relay' | 'notifications.retention'
export interface Pool { connect(): Promise<SqlClient> }
export interface SqlClient { query(sql: string, values?: unknown[]): Promise<{ rows: any[] }>; release(): void }
export interface SettingsChange { changes: readonly { key: string; value: unknown }[]; expectedRevision: string
  justification: string; approval?: Ref; idempotencyKey: Id }
export type Id = string            // 1–96 characters of A–Z a–z 0–9 _ . : @ -
export type Uuid = string
export type Instant = string       // UTC ISO 8601 with Z, millisecond precision
export type Scope = { kind: 'tenant'; installationId: Id; tenantId: Id }
  | { kind: 'installation'; installationId: Id }
export interface Ref { owner: Id; type: Id; id: Id; revision?: string }

export interface Caller {
  tenantId: Id | null              // null only for a verified installation-scope caller
  subjectId: Id
  assurance: unknown               // passed unchanged to decide
  source?: Id                      // registered source artefact of a service caller
  correlationId?: Id
}
export interface DecisionResource {
  type: 'notice' | 'route' | 'definition' | 'inbox' | 'queue' | 'settings' | 'health' | 'report' | 'export' | 'retention'
  id?: Id
  tenantId: Id | null
  source?: Id; purpose?: Id; sourceResource?: Ref
  requiredAssurance?: { phishingResistant: true; withinSeconds: 600 }
}

export interface Options<E> {
  contractVersion: 1
  installationId: Id
  pool: Pool                                                   // { connect(): Promise<SqlClient> }
  resolveCaller(event: E): Promise<Caller | null>              // trusted server context only
  decide(caller: Caller, action: Permission, resource: DecisionResource):
    Promise<{ allowed: boolean; reason?: 'denied' | 'assurance-required' | 'procedure-required' }>
  clock: { now(): Instant; qualified(instant: Instant): Promise<boolean> }
  newId(): Uuid                                                // see Identifier dependency
  protection: ProtectionPort
  settings: SettingsPort
  eligibility: EligibilityPort
  privacy: PrivacyPort
  audit: AuditPort
  scheduler: SchedulerPort
  workEvent(action: Permission, scope: Scope): Promise<E>      // workload context for tasks
  audience?: AudiencePort                                      // required for audience selectors
  legal?: LegalPort                                            // required where legal, mandatory or marketing rules apply
  sourceValidity?: SourceValidityPort                          // required where a definition demands current source facts
  profile?: ProfilePort                                        // required for external contact and personal preference
  mailer?: MailerPort                                          // required for the email channel
  channels?: Readonly<Record<Id, ChannelAdapter>>              // further approved channels
  procedures?: ProcedurePort                                   // required where a procedure policy applies
  content?: ContentPort                                        // required for externally approved copy
  relay?: RelayPort                                            // required when relay.enabled
  logging?: { submit(diagnostic: Diagnostic): Promise<unknown> }
  signals?: { submit(measure: Measure): Promise<unknown> }
  subscriptions?: SubscriptionPort                             // event-fed source intents
}
```

```ts
export interface ProtectionPort {                 // Cryptographic
  digest(scope: Scope, purpose: 'admission-key' | 'instruction' | 'target', value: Uint8Array,
         keyVersion?: string): Promise<{ digest: string; keyVersion: string }>
}
export interface SettingsPort {                   // Configuration
  effective(scope: Scope, keys: readonly string[]):
    Promise<{ revision: string; values: Readonly<Record<string, unknown>>; authority: readonly Ref[] }>
  change(caller: Caller, scope: Scope, request: SettingsChange): Promise<{ changeReceipt: Ref; state: 'pending' | 'active' }>
}
export interface EligibilityPort {                // Authentication, Identity, Authorisation
  check(input: { scope: Scope; recipient: RecipientRef; purpose: Id; sourceResource: Ref; at: Instant }):
    Promise<{ outcome: 'eligible' | 'ineligible'; revision: string } | { outcome: 'unknown' }>
}
export type RecipientRef = { kind: 'principal'; subjectId: Id } | { kind: 'reference'; ref: Ref }
export interface AudiencePort {                   // source-authorised group or audience
  resolve(input: { scope: Scope; audience: Ref; sourceResource: Ref; limit: 1000 }):
    Promise<{ outcome: 'resolved'; complete: true; candidates: readonly RecipientRef[]; revision: string }
      | { outcome: 'too-large' | 'refused' | 'unavailable' }>
}
export interface Qualification { revision: string; validUntil: Instant; evidence: readonly Ref[] }
export interface PrivacyPort {
  qualify(input: PolicyInput): Promise<(Qualification & { outcome: 'permitted'; channels: readonly Id[]; preferenceOverride: boolean })
    | { outcome: 'prohibited'; reason: Id } | { outcome: 'unknown' }>
}
export interface LegalPort {
  qualify(input: PolicyInput): Promise<(Qualification & { outcome: 'permitted'; channels: readonly Id[]; requiredChannels: readonly Id[]
      preferenceOverride: boolean; quietHoursOverride: boolean; optOut?: Ref })
    | { outcome: 'prohibited'; reason: Id } | { outcome: 'unknown' }>
  holds(input: { scope: Scope; noticeId: Uuid; action: 'restrict' | 'erase'; at: Instant }):
    Promise<(Qualification & { held: boolean }) | { outcome: 'unknown' }>
}
export interface PolicyInput { scope: Scope; purpose: Id; classification: Classification
  recipient?: RecipientRef; sourceResource: Ref; phase: 'admission' | 'dispatch' | 'view' | 'disposal'; at: Instant }
export interface SourceValidityPort {
  state(input: { scope: Scope; source: Id; resource: Ref; revision: string }):
    Promise<{ outcome: 'current' | 'stale' | 'withdrawn'; validUntil?: Instant } | { outcome: 'unknown' }>
}
export interface AuditPort {                      // Audit submit and reconcileReceipt
  submit(assertion: { sourceEventId: Id; action: string; scope: Scope; actor: Id; target: Ref
      outcome: 'attempted' | 'committed' | 'failed' | 'unknown'; occurredAt: Instant; correlationId: Id
      policyRevision?: string; reason?: Id }):
    Promise<{ status: 'accepted' | 'pending' | 'rejected' | 'uncertain' | 'unavailable'; evidenceId?: Id }>
}
export interface SchedulerPort {
  register(task: { key: Id; scope: Scope; dueAt: Instant; taskName: TaskName }): Promise<{ status: 'registered' | 'unavailable' }>
  cancel(key: Id): Promise<void>
}
```

```ts
export interface ProfilePort {                    // Profile's resolveProfileDestination, unchanged
  resolveProfileDestination(input: { caller: unknown; correlationId: Id; signal?: AbortSignal; subjectId: Id; purpose: string
      channel: 'email' | 'sms' | 'in-app'; tenantId: Id | null; groupId: Id | null; sendAt: Instant }):
    Promise<{ outcome: 'permitted'; destination: { channel: 'email' | 'sms' | 'in-app'; to: string }; deferUntil: Instant | null; version: number }
      | { outcome: 'denied' }>
}
export interface Diagnostic { code: string; severity: 'debug' | 'info' | 'warn' | 'error'; at: Instant; operation: Id
  outcome: string; correlationId?: Id; resource?: Ref; dependency?: string }
export interface Measure { name: string; kind: 'count' | 'latency' | 'snapshot'; value: number; at: Instant
  group: Readonly<Record<string, string>>; denominator?: number }
```

Notifications calls it immediately before each external submission, passes the address straight to the provider and never stores it. `deferUntil` defers the route; `denied` suppresses the channel; an error holds it. Each definition names the Profile purpose it uses (`destinationPurpose`), which the host registers with Profile.

`MailerPort` is the Mailer service projection `{ context(scope): Promise<E>, submitMail, getDispatch, listDispatches, cancelPendingDispatch }` with Mailer's published types. See [Channels and provider evidence](#channels-and-provider-evidence).

```ts
export interface ChannelAdapter {                 // approved non-mail channels
  duplicateSafe: true                             // same idempotencyKey never sends twice; otherwise not accepted
  submit(request: ChannelRequest): Promise<ChannelOutcome>
  reconcile(idempotencyKey: Id): Promise<ChannelOutcome | { state: 'not-submitted'; authoritative: true }>
  cancel?(idempotencyKey: Id): Promise<{ state: 'cancelled' | 'already-transmitted' | 'unknown' }>
}
export interface ChannelRequest { scope: Scope; idempotencyKey: Id; noticeId: Uuid; routeId: Uuid; subjectId?: Id
  destination?: string; title: string; body: string; action?: { label: string; href: string }; locale: string
  purpose: Id; expiresAt: Instant; deadline: Instant; signal: AbortSignal }
export interface ChannelOutcome { state: 'provider-pending' | 'provider-accepted' | 'delivery-evidenced' | 'rate-limited' | 'non-submission' | 'rejected' | 'bounced' | 'unknown'
  providerReference?: Id; evidenceId?: Id; retryAfter?: Instant }
export interface ProcedurePort { verify(input: { scope: Scope; approval: Ref; action: Permission; resource: Ref; revision: number }):
  Promise<{ outcome: 'verified' | 'refused' | 'unknown' }> }
export interface ContentPort { resolve(ref: Ref, locale: string): Promise<{ outcome: 'approved'; title: string; body: string; revision: string } | { outcome: 'unavailable' }> }
export interface RelayPort { handoff(event: NotificationsEvent): Promise<{ custody: 'accepted'; eventId: Uuid } | { custody: 'unknown' | 'rejected'; eventId: Uuid }> }
export interface SubscriptionPort { claim(limit: number): Promise<readonly { eventId: Id; scope: Scope; source: Id; instruction: NoticeInstruction }[]>
  acknowledge(eventId: Id, disposition: 'admitted' | 'rejected-permanently'): Promise<void> }
```

`subscriptions` events are validated against a registered source and admitted exactly as `submitNotice`; a temporary failure is not acknowledged.

### Identifier dependency (UUID Generator)

`newId` is bound to `UUIDGenerator` contract version 1 (`1.0.0-target`, package `@nuxt-layers/uuid-generator`; entry *UUID Generator contract* in [RESOURCES.md](RESOURCES.md)), a required dependency for record identity. The published target suffices for implementation and contract substitutes, not as proof of installed or operational compatibility.

The binding calls the synchronous `generateUuid(7)` and accepts only `ok: true` with version 7, variant 2, canonical lowercase `value.text` and matching 16-octet `value.bytes`, returning the text. Any other result or a thrown error makes `newId` throw: the affected allocation or admission is refused with `INTERNAL` (`not-committed`), with no fabricated identifier, fallback, raw identifier or provider exception exposed. No business context is passed to the library.

The record owner enforces scope and atomic uniqueness, retries a confirmed collision only within a bounded policy, never overwrites, and keeps an allocated identifier on command replay or import. A valid UUID grants no access and proves neither existence nor trusted time. Candidate surface signatures and identifiers are unchanged.

## Client and server functions

### Common rules

Every operation takes the trusted server event first; no operation accepts a tenant, origin, identity, permission or assurance from the caller's input. Scope is the caller's: a tenant caller never reaches installation records or another tenant, and an installation caller never reaches tenant records. Commands take `idempotencyKey`, and `expectedRevision` when changing an existing record. An exact replay by the same actor returns the original outcome after current authorisation; the same key with different content fails `IDEMPOTENCY_CONFLICT`. Lists take `{ cursor?: string; limit?: number }` and return `{ items; nextCursor: string | null; asOf: Instant }`, newest first (the queue: earliest due first). A cursor is bound to scope, viewer, filters and order. A bulk operation returns one result per item. All unknown fields, invalid Unicode, control characters other than line breaks and over-limit values fail `INVALID_INPUT`. Results never include addresses, other recipients to a recipient, or raw provider data.

### Service interface

```ts
export interface Page<T> { items: readonly T[]; nextCursor: string | null; asOf: Instant }
export interface PageRequest { cursor?: string; limit?: number }
export interface Command { expectedRevision: number; reason: Id; idempotencyKey: Id; approval?: Ref }
export interface Evidence { binding: Id; routeId: Uuid; attemptId: Uuid; kind: EvidenceKind; recordedAt: Instant; sourceAt?: Instant
  providerEventId?: Id; evidenceRef?: Id; correctionOf?: Uuid }
export type EvidenceKind = 'custody' | 'accepted' | 'delivered' | 'rejected' | 'bounced' | 'rate-limited' | 'non-submission' | 'unknown' | 'corrected'
export interface AttemptRow { routeId: Uuid; channel: Id; sequence: number; startedAt: Instant; finishedAt?: Instant; state: RouteState; evidence: readonly Evidence[] }
export interface WorkItem { routeId: Uuid; noticeId: Uuid; revision: number; state: RouteState; channel: Id; priority: Priority
  dueAt: Instant; reason?: Reason; nextActions: readonly ('cancel' | 'retry' | 'reconcile')[] }
export interface Receipt { receiptId: Uuid; result: 'erased' | 'held' | 'restricted' | 'pending' | 'refused'; recordedAt: Instant; outstanding: readonly Id[] }
export interface Measures { from: Instant; to: Instant; asOf: Instant; complete: boolean
  values: readonly { name: string; value: number; group: Readonly<Record<string, string>>; denominator?: number; suppressed?: true }[] }
export type ExportResult = { state: 'pending' | 'failed' | 'expired'; reason?: Reason }
  | { state: 'ready'; format: 'json' | 'csv'; content: string; rows: number; asOf: Instant; expiresAt: Instant }

export interface Notifications<E> {
  submitNotice(event: E, instruction: NoticeInstruction): Promise<CustodyReceipt>
  getNotice(event: E, q: { noticeId: Uuid }): Promise<NoticeStatus | { entry: InboxEntry }>
  listNotices(event: E, q: PageRequest & { source?: Id; purpose?: Id; state?: DeliveryState; channel?: Id; from?: Instant; to?: Instant; sourceResource?: Ref }): Promise<Page<NoticeStatus>>
  getAttempts(event: E, q: PageRequest & { noticeId: Uuid }): Promise<Page<AttemptRow>>
  cancelNotice(event: E, c: Command & { noticeId: Uuid }): Promise<{ routes: readonly { routeId: Uuid; result: 'cancelled' | 'already-transmitted' | 'unknown' }[] }>
  retryNotice(event: E, c: Command & { routeId: Uuid }): Promise<{ result: 'scheduled' | 'held' | 'exhausted' | 'refused' }>
  reconcileRoute(event: E, c: Command & { routeId: Uuid }): Promise<{ jobId: Uuid; state: 'pending' }>
  listQueue(event: E, q: PageRequest & { state?: RouteState; dueBefore?: Instant; channel?: Id; priority?: Priority }): Promise<Page<WorkItem>>

  getInbox(event: E, q: PageRequest & { read?: boolean; dismissed?: boolean; priority?: Priority; purpose?: Id; from?: Instant; to?: Instant; query?: string }): Promise<Page<InboxEntry> & { unreadCount: number }>
  setInboxState(event: E, c: InboxCommand): Promise<InboxEntry>
  setInboxStates(event: E, c: { items: readonly InboxCommand[] }): Promise<{ results: readonly ({ entryId: Uuid; ok: true; entry: InboxEntry } | { entryId: Uuid; ok: false; code: string })[] }>

  listDefinitions(event: E, q: PageRequest & { source?: Id; purpose?: Id; state?: Definition['state'] }): Promise<Page<Definition>>
  getDefinition(event: E, q: { definitionId: Uuid; version?: number }): Promise<Definition>
  saveDefinition(event: E, c: { definitionId?: Uuid; expectedRevision?: number; draft: DefinitionDraft; idempotencyKey: Id }): Promise<Definition>
  previewDefinition(event: E, q: { definitionId?: Uuid; draft?: DefinitionDraft; locale: string; channel: Id; sample: Readonly<Record<string, unknown>> }):
    Promise<{ ok: true; title: string; body: string; actionLabel?: string; href?: string } | { ok: false; problems: readonly { field: string; code: string }[] }>
  publishDefinition(event: E, c: Command & { definitionId: Uuid }): Promise<Definition>
  retireDefinition(event: E, c: Command & { definitionId: Uuid; revoke?: boolean }): Promise<Definition>

  getSettings(event: E, q: { tenant?: boolean }): Promise<{ revision: string; values: Readonly<Record<string, unknown>>; channels: Readonly<Record<Id, 'ready' | 'unavailable' | 'unknown'>>; authority: readonly Ref[] }>
  changeSettings(event: E, c: SettingsChange): Promise<{ changeReceipt: Ref; state: 'pending' | 'active' }>
  getHealth(event: E): Promise<{ state: 'ready' | 'degraded' | 'unready'; backlog: number; oldestDueAt: Instant | null; channels: Readonly<Record<Id, 'ready' | 'unavailable' | 'unknown'>>; asOf: Instant }>
  getMeasures(event: E, q: { from: Instant; to: Instant; bucket: 'hour' | 'day' | 'week' | 'month'; channel?: Id; purpose?: Id; state?: RouteState }): Promise<Measures>
  requestExport(event: E, c: { filters: Readonly<Record<string, unknown>>; format: 'json' | 'csv'; reason: Id; idempotencyKey: Id }): Promise<{ jobId: Uuid }>
  getExport(event: E, q: { jobId: Uuid }): Promise<ExportResult>

  getRetention(event: E, q: { noticeId: Uuid }): Promise<{ contentDueAt: Instant; evidenceDueAt: Instant; held: boolean; holdRevision: number; state: 'active' | 'restricted' | 'erased' }>
  setRetentionHold(event: E, c: Command & { noticeId: Uuid; action: 'place' | 'release'; evidence: Ref }): Promise<Receipt>
  disposeNotice(event: E, c: Command & { noticeId: Uuid; authority: Ref }): Promise<Receipt>
  getDisposition(event: E, q: { receiptId: Uuid }): Promise<Receipt>
  findRecipientNotices(event: E, q: PageRequest & { recipient: RecipientRef }): Promise<Page<{ noticeId: Uuid; revision: number; recordedAt: Instant; held: boolean }>>
  disposeRecipient(event: E, c: Command & { noticeId: Uuid; recipient: RecipientRef; authority: Ref }): Promise<Receipt>

  resolveDueWork(event: E, i: { dueAt: Instant; invocationId: Id; limit: number }): Promise<{ examined: number; claimed: number; held: number; completed: number; continuation: boolean }>
  recordChannelEvidence(event: E, evidence: Evidence): Promise<{ result: 'recorded' | 'duplicate' | 'conflicting' | 'rejected' }>
  relayEvents(event: E, i: { limit: number }): Promise<{ custody: number; pending: number; continuation: boolean }>

  tasks: readonly { name: TaskName; every: string; run(): Promise<void> }[]
  close(): Promise<void>
  submitSchedulerAlert: SchedulerAlertIntake<E>['submitSchedulerAlert']
  reconcileSchedulerAlert: SchedulerAlertIntake<E>['reconcileSchedulerAlert']
  privacy: PrivacyBinding.PrivacyNoticePort
  privacyOwner: PrivacySourceOwnerPort   // Privacy's published SourceOwnerPort, unchanged
}
export interface InboxCommand { entryId: Uuid; expectedRevision: number; state: { read: boolean } | { dismissed: boolean }; idempotencyKey: Id }
export function composeNotifications<E>(options: Options<E>): Promise<Notifications<E>>
```

The scope of every operation is that of the caller's context, so no input names a tenant.

### Definitions

```ts
export type Classification = 'service' | 'security' | 'legal' | 'marketing'
export type Priority = 'routine' | 'important' | 'urgent'
export interface ParameterDeclaration { name: Id; type: 'string' | 'boolean' | 'integer' | 'instant' | 'ref'; required: boolean
  maxLength?: number; minimum?: number; maximum?: number; allowed?: readonly (string | number)[]
  sensitivity: 'normal' | 'sensitive'; channels: readonly Id[] }
export interface DefinitionDraft {
  purpose: Id; source: Id
  selectors: readonly ('principals' | 'audience' | 'references')[]          // 1–3
  parameters: readonly ParameterDeclaration[]                               // 0–32
  locales: Readonly<Record<string, { title: string; body: string; actionLabel?: string }>>   // 1–20; 160 / 4,096 / 80 characters
  routes: readonly { channel: 'inbox' | 'email' | Id; required: boolean
    success: 'visible' | 'provider-accepted' | 'delivery-evidenced' }[]     // 1–3
  mode: 'all' | 'first'
  classification: Classification; priority: Priority
  maximumLifetime: string                                                   // ISO 8601 duration, at most P30D
  localeFallback?: string; exceptionPolicy?: Ref; destinationPurpose?: string
  action?: { hrefTemplate: string }                                         // host-relative or allowlisted HTTPS
  content?: Ref                                                             // externally approved copy
}
export interface Definition extends DefinitionDraft { id: Uuid; version: number; revision: number
  state: 'draft' | 'active' | 'retired' | 'revoked'; recordedAt: Instant }
```

`saveDefinition` creates or edits a draft; published fields are immutable and editing a published version creates a new draft version. `publishDefinition` requires step-up, the applicable verified procedure and accepted Audit intent. `retireDefinition` stops new intake; with `revoke: true` it also holds all undelivered work of that version. A new version never changes accepted notices. `previewDefinition` renders sample values only and never sends. Templates use `{{name}}` placeholders over declared parameters; output is escaped plain text with structured title, body and action; HTML, scripts, tracking and attachments are rejected. Each route's `success` criterion MUST be supported by its channel; `inbox` supports only `visible`. In `first` mode routes are tried in order.

### Intake and status

```ts
export interface NoticeInstruction {
  purpose: Id; definitionVersion: number
  source: { resource: Ref; revision: string; sourceAt?: Instant; validUntil?: Instant }
  recipients: { principals: readonly Id[] } | { audience: Ref } | { references: readonly Ref[] }
  parameters: Readonly<Record<string, string | number | boolean | Ref>>
  idempotencyKey: Id; correlationId: Id
  notBefore?: Instant; expiresAt: Instant; supersedes?: Uuid; exception?: Ref
}
export interface CustodyReceipt { noticeId: Uuid; revision: number; admission: 'accepted' | 'held' | 'suppressed'
  reason?: Reason; recordedAt: Instant; replayed: boolean }

export type AdmissionState = 'accepted' | 'held' | 'suppressed' | 'cancelled' | 'expired'
export type RouteState = 'held' | 'scheduled' | 'ready' | 'suppressed' | 'unavailable' | 'attempting'
  | 'provider-pending' | 'provider-accepted' | 'delivery-evidenced' | 'visible'
  | 'retryable' | 'failed' | 'exhausted' | 'delivery-unknown' | 'cancelled' | 'expired'
export type DeliveryState = 'held' | 'pending' | 'complete' | 'partial' | 'failed' | 'suppressed' | 'cancelled' | 'expired' | 'unknown'
export interface NoticeStatus {
  noticeId: Uuid; revision: number; purpose: Id; definitionVersion: number
  source: { id: Id; resource: Ref; revision: string }
  admission: AdmissionState; delivery: DeliveryState; reason?: Reason
  channels: readonly { channel: Id; required: boolean; counts: Partial<Record<RouteState, number>> }[]
  recordedAt: Instant; expiresAt: Instant; asOf: Instant; complete: boolean
  reconciliation?: { jobId: Uuid; state: 'pending' | 'complete' | 'failed'; reason?: Reason }
}
export type Reason = string     // stable safe token, localised as notifications.reason.<reason>
```

| Operation | Input | Output | Permission |
|---|---|---|---|
| `submitNotice` | `NoticeInstruction` | `CustodyReceipt` | `submit` |
| `getNotice` | `{ noticeId }` | `NoticeStatus` (`status.read`); or only the caller's own `{ entry }`, without other recipients' counts (`inbox.read`) | `status.read` or `inbox.read` |
| `listNotices` | filters: source, purpose, state, channel, time, source resource | page of `NoticeStatus` | `status.read` |
| `getAttempts` | `{ noticeId }`, page | minimised route, attempt and evidence rows | `evidence.read` |
| `cancelNotice` | `{ noticeId, expectedRevision, reason, idempotencyKey }` | `{ routes: { routeId, result: 'cancelled' \| 'already-transmitted' \| 'unknown' }[] }` | `cancel` |
| `retryNotice` | `{ routeId, expectedRevision, reason, idempotencyKey }` | `{ result: 'scheduled' \| 'held' \| 'exhausted' \| 'refused' }` | `recover` |
| `reconcileRoute` | same | `{ jobId, state: 'pending' }`; result appears in `getNotice` | `recover` |
| `listQueue` | filters: state, due, channel, priority | page of work items with safe reason and permitted next action | `operate` |

Admission order: authenticate and authorise; validate; look up the admission key (scope + source + idempotency key); compare the keyed digest of the whole instruction; then record notice, key and event in one transaction. A refused instruction reserves no key and creates no record. A replay after disposal is refused (`IDEMPOTENCY_CONFLICT` or `EXPIRED`), never resurrected. A source may cancel its own pending notice; a replacement uses a new key and `supersedes`, and cannot retract what was sent. Stale or withdrawn source facts fail `SOURCE_STALE`; unavailable source authority holds. The audience is recorded at admission, or at the first complete resolution of a held notice, and never expands; duplicates collapse; ineligible recipients are suppressed, not replaced; an incomplete resolution holds; an empty one yields `suppressed`.

`retryNotice` is allowed only after definitive non-submission. An unknown route is never resent.

### Routing, delivery and time

For each recipient and channel Notifications evaluates, in precedence order: security and privacy floors; qualified legal and policy constraints; definition channels and tenant limits; personal channel and quiet-hour choices; safe defaults. Unavailable required decisions hold; known prohibitions suppress. A preference exception needs a registered exception policy and qualified evidence, never overrides legal, privacy or security floors and never applies to marketing. In `first` mode unavailable or suppressed candidates are recorded and the next is used only on definitive non-submission; a required held channel is never bypassed. An optional unconfigured channel is `unavailable`; a required absent channel holds. Channels are never substituted. Locale: permitted Profile preference, then host-approved locale, then definition fallback; missing required copy holds.

Before every external attempt Notifications rechecks scope, content, eligibility, contact, policy, expiry and quiet hours, commits the attempt with a fenced claim and then calls the provider outside any database transaction. A claim lost to interruption or timeout after hand-off is `delivery-unknown`. Retries follow `retry.*` and provider retry-after, only for definitive non-submission and before expiry. Unknown outcomes are reconciled at 1 m, 5 m, 30 m, hourly to 24 h, daily to 7 days, then raised to an operator.

Times are the Clock's UTC instants. A notice expires when `now >= expiresAt`; no timed send or disposal occurs while time is unqualified. Quiet hours use the recipient's IANA zone and a half-open interval; a local end in a gap uses the next valid instant, an ambiguous one the later instant.

Delivery state is derived: `unknown` if any route is unknown; else `held` or `pending` while required work remains; `complete` when every required route (or, with none required, at least one selected route) met its `success` criterion and none is pending; `partial` for mixed success; with no success and nothing pending, the first of `failed`, `expired`, `cancelled`, `suppressed`. A required channel accepted without the required evidence stays pending until expiry, then `unknown`. Later evidence is appended, never restarts work and never overwrites history. No result means a person received or read anything.

### Inbox

```ts
export interface InboxEntry { entryId: Uuid; noticeId: Uuid; revision: number; purpose: Id; priority: Priority
  title: string; body: string; action?: { label: string; href: string }; locale: string
  visibleAt: Instant; expiresAt: Instant; readAt: Instant | null; dismissedAt: Instant | null }
```

| Operation | Input | Output | Permission |
|---|---|---|---|
| `getInbox` | filters: read, dismissed, priority, purpose, time, `query` | page of `InboxEntry` and `unreadCount` | `inbox.read` |
| `setInboxState` | `{ entryId, expectedRevision, state: { read: boolean } \| { dismissed: boolean }, idempotencyKey }` | updated `InboxEntry` | `inbox.manage` |
| `setInboxStates` | up to 100 such items | per-item result | `inbox.manage` |

One entry exists per inbox route and appears only after current authorisation and rendering. A recipient reaches only their own entries. Revoked disclosure hides content, counts and links at once; expiry stops new attempts but visible entries remain until retention or withdrawal. Dismissal hides and can be restored; neither read nor dismissal changes delivery or reports anything to the source. Following an action link proves nothing; the destination authorises itself.

### Settings, health, reporting and retention

| Operation | Input → output | Permission |
|---|---|---|
| `getSettings` | scope → effective values, revisions, channel readiness, authority references | `settings.read` |
| `changeSettings` | changes, expected revision, justification, approval → Configuration change receipt | `settings.manage` |
| `getHealth` | → `{ state: 'ready' \| 'degraded' \| 'unready'; backlog; oldestDueAt; channels; asOf }` | `operate` |
| `getMeasures` | from, to (≤ 366 days), bucket `hour`/`day`/`week`/`month`, channel, purpose, state → counts, latency histograms, coverage, `asOf`; small sensitive cells suppressed | `report.read` |
| `requestExport` | filters, `format: 'json' \| 'csv'`, reason → `{ jobId }` | `export` |
| `getExport` | `{ jobId }` → `pending` \| `ready` (content, expiry) \| `failed` \| `expired` | `export` |
| `getRetention` | `{ noticeId }` → deadlines, hold, disposal state | `retention.read` |
| `setRetentionHold` | notice, hold revision, authority evidence, reason, `place` \| `release` → hold receipt | `retention.manage` |
| `disposeNotice` | notice, revision, disposition authority, reason → `erased` \| `held` \| `restricted` \| `pending` \| `refused` receipt | `retention.manage` |
| `getDisposition` | `{ receiptId }` → local disposition and outstanding owner actions | `retention.read` |
| `findRecipientNotices` | `{ recipient: RecipientRef }`, page → notice references only | `retention.read` |
| `disposeRecipient` | notice, recipient, revision, authority, reason → disposition receipt | `retention.manage` |

Exports are immutable authorised snapshots; exceeding a limit fails `EXPORT_LIMIT`, never truncates; CSV neutralises formula injection; authority is rechecked at download. Retention starts at the later of terminal work and last qualified evidence: content 90 days, evidence and tombstones 365 days by default. Holds, pending or unknown attempts, unrelayed events and required evidence block disposal; a rights request may restrict visibility meanwhile. Erasure removes content, routes, inbox entries, relayed events and personal references, keeping only lawful minimum evidence and a keyed tombstone. `disposeRecipient` erases one recipient of a shared notice only where authority confirms the shared parts may remain; otherwise it returns `pending`. A local receipt never claims that Mailer, Audit, Queue or backups deleted anything. After restore, delivery resumes only after custody, claims, outbox, authority and deletion decisions are reconciled; history is not imported and nothing is resent for want of later evidence.

### Trusted work

No HTTP route exists for these.

| Operation | Input → output | Permission |
|---|---|---|
| `resolveDueWork` | scope, due time, invocation ID, batch limit → `{ examined, claimed, held, completed, continuation }` | `worker` |
| `recordChannelEvidence` | route, attempt, provider event ID, kind (`custody`, `accepted`, `delivered`, `rejected`, `bounced`, `rate-limited`, `non-submission`, `unknown`, `corrected`), source time, evidence reference → `recorded` \| `duplicate` \| `conflicting` \| `rejected` | `evidence.ingest` |
| `relayEvents` | scope, limit → `{ custody, pending, continuation }` | `worker` |

The host authenticates provider callbacks and maps them to `recordChannelEvidence`; raw callbacks are never accepted. Evidence is deduplicated by binding and event ID; contradictions are kept and raised.

`tasks` is `{ name: TaskName; every: string; run(): Promise<void> }[]`; `every` uses the candidate form (`'30s'`, `'1m'`, `'24h'`).

| Task | Every | Does |
|---|---|---|
| `notifications.dispatch-due` | `30s` | Due, held, delayed and retry work; expiry |
| `notifications.reconcile` | `1m` | Due reconciliations |
| `notifications.relay` | `30s` | Outbox relay when enabled |
| `notifications.retention` | `24h` | Retention, tombstone and export expiry |

Native immediate work runs in a bounded worker without waiting for a task. Runs are repeatable, overlapping and recover missed work. Scheduler registers due invocation only, never notification state; its 60-second minimum does not replace the 30-second relay. Without recoverable retention maintenance, new admission stops.

### HTTP API

With `http: true`, routes are under `/api/notifications/v1`, call the same operations and enforce identical authorisation, procedure and evidence rules.

| Method and path | Operation |
|---|---|
| `POST /notices`, `GET /notices`, `GET /notices/:id`, `GET /notices/:id/attempts` | `submitNotice`, `listNotices`, `getNotice`, `getAttempts` |
| `POST /notices/:id/cancel`, `POST /routes/:id/retry`, `POST /routes/:id/reconcile`, `GET /queue` | `cancelNotice`, `retryNotice`, `reconcileRoute`, `listQueue` |
| `GET /inbox`, `PATCH /inbox/:id`, `POST /inbox/bulk` | `getInbox`, `setInboxState`, `setInboxStates` |
| `GET /definitions`, `GET /definitions/:id`, `POST /definitions`, `PATCH /definitions/:id` | `listDefinitions`, `getDefinition`, `saveDefinition` |
| `POST /definitions/preview`, `POST /definitions/:id/publish`, `POST /definitions/:id/retire` | `previewDefinition`, `publishDefinition`, `retireDefinition` |
| `GET /settings`, `POST /settings/changes`, `GET /health`, `GET /measures` | `getSettings`, `changeSettings`, `getHealth`, `getMeasures` |
| `POST /exports`, `GET /exports/:id` | `requestExport`, `getExport` |
| `GET /notices/:id/retention`, `POST /notices/:id/hold`, `POST /notices/:id/dispose`, `GET /dispositions/:id` | `getRetention`, `setRetentionHold`, `disposeNotice`, `getDisposition` |

Commands use `Idempotency-Key` and `If-Match`. `201` new custody or creation, `202` held or asynchronous, `200` query, replay or definite result (including per-item bulk). Errors are RFC 9457 Problem Details with `code`, `messageKey`, safe `field` and `Retry-After`: `400` invalid, `401`, `403`, `404` absent or hidden, `409` conflict or unsafe transition, `412` stale revision, `429`, `503`, `500`. Responses are `private, no-store`; bodies are bounded; cookie-authenticated commands are CSRF protected; there are no anonymous routes. A status code never proves commit or safe retry.

### Errors

Operations reject with `NotificationsError`:

```ts
export interface NotificationsError extends Error {
  code: string                 // NOTIFICATIONS_<SUFFIX>
  messageKey: string           // notifications.error.<suffix in lower case>
  category: 'invalid' | 'unauthenticated' | 'forbidden' | 'not_found' | 'conflict' | 'throttled' | 'unavailable' | 'internal' | 'unclassified'
  outcome: 'not-committed' | 'unknown'
  retry: 'no' | 'conditional'
  field?: string; retryAfterSeconds?: number
}
```

`notificationsErrorCatalogue` is an Error Normalisation catalogue (`schemaVersion: 1`, `source: 'notifications'`) with `inputCode` = `code` = the code below.

| Suffixes | Category | Consumer action |
|---|---|---|
| `INVALID_INPUT`, `INVALID_DEFINITION`, `INVALID_TEMPLATE`, `INVALID_CURSOR`, `INVALID_TIME` | invalid | Correct the input |
| `UNAUTHENTICATED` | unauthenticated | Authenticate |
| `FORBIDDEN`, `PROCEDURE_REQUIRED`, `ASSURANCE_REQUIRED`, `POLICY_DENIED`, `RECIPIENT_INELIGIBLE`, `CONTENT_RESTRICTED` | forbidden | Obtain authority or procedure; no retry until a lawful change |
| `NOT_FOUND` | not_found | None; hidden and absent are indistinguishable |
| `IDEMPOTENCY_CONFLICT`, `STALE_REVISION`, `INVALID_TRANSITION`, `SOURCE_STALE`, `ALREADY_TRANSMITTED`, `RETENTION_HELD`, `EXPORT_LIMIT`, `RETRY_EXHAUSTED`, `EXPIRED` | conflict | Refresh or issue a lawful new instruction |
| `DELIVERY_UNKNOWN`, `EVIDENCE_CONFLICT`, `RECONCILIATION_REQUIRED` | conflict, outcome unknown | Reconcile; never resend |
| `CAPACITY_EXCEEDED`, `RATE_LIMITED` | throttled | Retry after the stated time |
| `AUTHORITY_UNAVAILABLE`, `CLOCK_UNAVAILABLE`, `STORAGE_UNAVAILABLE`, `CONFIGURATION_UNAVAILABLE`, `CHANNEL_UNAVAILABLE`, `AUDIT_UNAVAILABLE`, `SCHEDULER_UNAVAILABLE`, `QUEUE_UNAVAILABLE` | unavailable | Retry conditionally after recovery |
| `INTERNAL` | internal, outcome unknown | Reconcile before repeating |

After an `unknown` outcome, repeat the identical instruction with the same idempotency key.

### Events, diagnostics and audit

```ts
export interface NotificationsEvent {
  contractVersion: 1; schemaVersion: 1; eventId: Uuid; source: 'notifications'; type: string
  scope: Scope; noticeId?: Uuid; definitionId?: Uuid; streamId: Uuid; sequence: number
  recordedAt: Instant; correlationId: Id; previousState?: string; newState?: string
  channel?: Id; reason?: Reason; evidence?: Id
}
```

`type` is `notifications.` followed by `notice.accepted`, `notice.held`, `notice.suppressed`, `notice.cancelled`, `notice.expired`, `route.scheduled`, `route.attempted`, `route.status-changed`, `route.exhausted`, `route.reconciled`, `inbox.read-changed`, `inbox.dismissed-changed`, `definition.published`, `definition.retired` or `retention.disposed`. Events are written with the change, delivered at least once, ordered per stream only, and carry no content, address, preference or unrestricted recipient identifier. Consumers deduplicate by scope and `eventId` and reconcile gaps by query. Transport acceptance must not drive source decisions.

`Diagnostic.code` is one of (`notifications.` + `intake.rejected`, `intake.throttled`, `route.held`, `route.suppressed`, `attempt.started`, `attempt.failed`, `attempt.unknown`, `attempt.reconciled`, `retry.exhausted`, `evidence.conflict`, `outbox.delayed`, `worker.interrupted`, `dependency.unavailable`, `dependency.recovered`, `configuration.rejected`, `retention.blocked`, `security.denied`, `service.started`, `service.stopped`, `internal.failure`), prefixed as shown; diagnostics carry severity, time, operation, outcome, correlation and safe references, never content, contacts, tokens or raw exceptions. Logging failure never blocks work.

Audit actions are `notifications.` + `definition.changed`, `definition.published`, `definition.revoked`, `settings.changed`, `notice.admitted`, `notice.denied`, `notice.cancelled`, `preference.override`, `route.recovery-requested`, `route.recovery-outcome`, `evidence.conflict`, `access.denied`, `evidence.accessed`, `export.requested`, `export.completed`, `retention.hold-changed`, `retention.disposition`, `provider.binding-changed`. Publish, revoke, recover, override, export, hold, disposal and provider change require accepted Audit intent before commit (`AUDIT_UNAVAILABLE` otherwise); other outcome events stay pending until custody.

`Measure` carries counts of committed facts or labelled snapshots: notices and routes by state, inbox visible, unread and dismissed, latency, queue depth and oldest age, outbox lag, throttles and provider readiness. Ratios state their denominator.

### Channels and provider evidence

The native inbox needs no provider. For email, Notifications submits one Mailer dispatch per route with idempotency key `notifications:<routeId>`, keeps the dispatch ID and never submits a second while the first is pending, retryable or unknown. A lost submit reply is reconciled with `listDispatches({ sourceId })`; a conflict or no unambiguous match stays `delivery-unknown`. Mailer owns mail retries.

| Mailer state or evidence | Route state |
|---|---|
| `queued`, `attempting`, `retryable` | `provider-pending` |
| `provider-accepted` | `provider-accepted` |
| evidence `reported-delivered` | `delivery-evidenced` |
| `provider-rejected`, `retry-exhausted`, `policy-blocked`, evidence `bounced` | `failed` |
| `outcome-unknown`, `closed-unresolved` | `delivery-unknown` |
| `expired`, `cancelled` | `expired`, `cancelled` |

Changing a provider binding affects only unsubmitted work.

### Consumer-port adapters

`./adapters` exports adapters that present Notifications through ports other owners publish. Each adapter below is a function `(options: AdapterOptions<E>) => <the consumer's port type>`:

```ts
export interface AdapterOptions<E> {
  service: V1.Notifications<E>
  event(scope: V1.Scope): Promise<E>                                   // workload context of the consuming source
  definitions: Readonly<Record<string, { purpose: V1.Id; version: number }>>   // consumer template or message key
  recipient?(consumerReference: unknown, scope: V1.Scope): Promise<V1.RecipientRef | null>   // default: principal IDs as given
  lifetime?: string                                                   // used when the consumer gives no expiry
}
```

The consumer owner is the registered source. An unmapped key or recipient is refused. An adapter adds no authority, holds no state, reuses the consumer's key as the idempotency key and never upgrades an uncertain result.

| Adapter | Consumer port | Result mapping |
|---|---|---|
| `bookingNotices` | Booking `notifications.notice` | durable custody (accepted or held) → `verified { noticeRef }`; suppressed or rejected → `refused`; unknown → `unknown` |
| `attendanceNotifications` | Attendance `notifications.notify`, `status` | custody → `accepted`; rejected → `failed`; unknown → `unknown`; `delivered` only when required criteria are met by visibility or delivery evidence |
| `assessmentNotifications` | Assessment `notifications.notify` | resolves on custody; rejects on refusal or unknown |
| `assetNotices` | Asset `notices.submit` | custody → `ok { receiptId: noticeId }`; else `denied`, `unavailable` or `unknown` |
| `accountingNotices` | Accounting `NoticePort` | `accepted`, `refused`, `unknown` as above |
| `observabilityNotices` | Observability `NoticePort` | custody with an eligible recipient → `handed-off`; rejected → `refused`; held or unknown → `unconfirmed`; `status` as for Attendance |
| `billingNotices` | Billing `notice-intake`, `delivery-status` | custody → qualified `{ notice, receipt }`; status maps to `pending`, `delivered`, `failed`, `unknown` |
| `reportingChannel` | Reporting `ChannelPort` for `in-app` | `deliveryId` is the key; `accepted` on custody, `delivered` on visibility; `duplicateSafe: true`; `withdraw` cancels unsent routes |

Each consumer's published contract (by name in *Neighbour contracts* in [RESOURCES.md](RESOURCES.md)) defines its port types. A changed port is adopted by an additive adapter revision.

### Scheduler alerts

The composition also returns `submitSchedulerAlert` and `reconcileSchedulerAlert`, for Scheduler's durable alert intents. Notifications owns recipient resolution, preferences and channel decisions.

```ts
export type SchedulerAlertScope = {installationId:string;kind:'installation'}|{installationId:string;kind:'tenant';tenantId:string}
export type SchedulerAlertInput = {scope:SchedulerAlertScope; incidentId:string; deliveryKey:string; revision:number; remedyPermission:string; severity:'warning'|'error'|'critical'; deadline?:string;safeAction:string}
export type SchedulerAlertResult = {status:'accepted'|'pending'|'rejected'|'unknown'|'unavailable'; incidentId:string;deliveryKey:string;revision:number;noticeId?:string}
export interface SchedulerAlertIntake<E> { submitSchedulerAlert(event:E,input:SchedulerAlertInput):Promise<SchedulerAlertResult>; reconcileSchedulerAlert(event:E,input:Pick<SchedulerAlertInput,'scope'|'incidentId'|'deliveryKey'|'revision'>):Promise<SchedulerAlertResult> }
```

Only independently bound Scheduler credentials are accepted. The notice uses a registered Scheduler incident definition, `deliveryKey` as the idempotency key, `incidentId` as the source resource, `revision` as the source revision, and an audience of subjects independently verified to hold `remedyPermission`. Installation alerts are admitted in installation scope; no tenant or recipient is invented. `accepted` requires durable matching custody with a `noticeId`; held or no eligible recipient is `pending` or `rejected`, never resolution of the incident or proof of delivery. After an uncertain submission, reconcile the exact original. A repeat with a different fingerprint or scope is rejected without revealing another scope. There is no HTTP route and no callback into Scheduler's transaction.

### Privacy facets

**Notices.** The composition returns `privacy`, implementing this structural port (compatibility identifier **1**). Privacy supplies the registered definition and version, immutable target, stable key, recipient, locale and expiry; Notifications verifies source, legal and privacy rules, eligibility and mandatory channels, and renders the registered template with bounded references only.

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

`accepted` is durable custody; `delivered` needs attributable channel evidence, never provider acceptance or reading; held, queued or unattempted is `pending`; `failed` only for a confirmed terminal failure; partial delivery never hides a remaining required channel; unknown stays unknown and is never resent under another key. `status` returns the same attempt reference under current scope. No context field is a credential: caller, purpose, scope, resource, revision and expiry are rechecked. There is no browser endpoint.

**Rights.** The composition returns `privacyOwner`, implementing Privacy's published `SourceOwnerPort` (`coverage`, `request`, `outcome`, `reconcile`) over `findRecipientNotices`, export, `disposeNotice` and `disposeRecipient`. It reports only Notifications' local records, names Mailer, Queue, Audit and backups as outstanding owners, and never reports `complete` while a hold, pending or unknown item remains.

### Subscription consumption facet v1

Scope: notice-intake, delivery-status. Normative source: entry *Notifications design* in [RESOURCES.md](RESOURCES.md). This bounded, server-side target projection defines the independently mockable contract for Subscription consumption, not a replacement for the owner's full contract or a claim of implementation. The owner may adapt its complete public service into this facet; Subscription must not implement owner decisions. No runtime dependency on Subscription, new public HTTP route, or new permission is introduced. The named operations map to the conceptual design's corresponding operations and permissions. The projection returns only facts appropriate to the purpose and independently verified scope; reference scopes can differ only with explicit verified sharing/representation authority.

```ts
export namespace SubscriptionNotificationsFacetV1 {
export type Instant = string
export type Decimal = string
export type Scope = {installationId:string;authorityDomain:'installation'|'application'} & (
 {scopeKind:'installation-system';tenantId?:never;ownerGroupId?:never} |
 {scopeKind:'tenant';tenantId:string;ownerGroupId?:never} |
 {scopeKind:'group'|'personal-tenant';tenantId:string;ownerGroupId:string} |
 {scopeKind:'personal-installation';tenantId?:never;ownerGroupId:string})
export interface Ref {owner:string;type:string;id:string;scope:Scope;revision?:string}
export interface Context {scope:Scope;actor:Ref;authority:Ref;purpose:string;correlationId:string;deadline:Instant}
export type Result<T> = {status:'verified';value:T;revision:string;observedAt:Instant;validUntil:Instant} | {status:'refused'|'unknown'|'unavailable';code:string}
export type CommandResult<T> = {status:'committed';value:T;receipt:Ref;revision:string} | {status:'pending'|'unknown';operation:Ref;code:string} | {status:'rejected';code:string}
export interface Instruction { noticeSource:Ref; recipient:Ref; purpose:string; template:Ref; definitionVersion:number; contentRevision:Ref; locale:string; parameters:Readonly<Record<string,string|number|boolean|Ref>>; deadline:Instant; requiredMedium:string|null; operationKey:string; authority:Ref }
export interface Custody { notice:Ref; state:'accepted'|'held'|'suppressed'; reason:string|null; acceptedAt:Instant }
export interface Notice { notice:Ref; source:Ref; recipient:Ref; state:'queued'|'held'|'suppressed'|'sent'|'delivered'|'failed'|'expired'|'delivery-unknown'; deadline:Instant; complete:boolean; requiredRoutesComplete:boolean; evidence:readonly Ref[] }
export interface Attempt { attempt:Ref; medium:string; state:'pending'|'sent'|'delivered'|'failed'|'unknown'; observedAt:Instant; evidence:Ref|null }
export interface Service {
 submitNotice(ctx:Context,input:Instruction):Promise<CommandResult<Custody>>
 getNotice(ctx:Context,input:{notice:Ref}):Promise<Result<Notice>>
 getAttempts(ctx:Context,input:{notice:Ref;cursor?:string}):Promise<Result<{items:readonly Attempt[];nextCursor:string|null}>>
}
}
```

Times are UTC instants; decimal values are exact decimal strings with explicit currency or unit. Verify input authority, scope, reference type, current revision, permitted purpose and deadline at execution, not caller assertion. A verified result is only valid for its exact subject, authority, purpose, action, revision and validity interval; expiration, changed authority or conflicting evidence requires requalification. A verified negative is not unavailable. Use owner error codes normalised without revealing inaccessible existence; refused means no authorised effect, unavailable means no verified result, unknown means insufficient evidence. A command commitment confirms only the named owner operation, not any later external effect. Identical authorised key and canonical input return the original durable result; conflicting reuse is refused; pending/unknown must be reconciled by original identity before any new dispatch. Cancellation or timeout does not imply rollback. The owner applies its conceptual limits and permission vocabulary; no cross-tenant access, privileged browser caller or private data bypass.

Requires submit, status.read or scoped inbox.read, evidence.read. Subscription owns applicable notice requirement, lawful content, recipient authority and deadline; Notifications owns delivery and qualified evidence. Medium constraint is binding, no unauthorised fallback. Accepted custody, sent, delivered and proven human receipt are distinct; delivered alone does not establish legal receipt or a compliant durable medium. Unknown send must be reconciled, never blindly repeated; expired unsent work is not delivered.

Map purpose and definitionVersion to the registered Notifications definition; source resource/revision is noticeSource/contentRevision, recipients are verified exact principal or reference, parameters must match the registered template schema, expiresAt is deadline, idempotencyKey is operationKey and correlationId is ctx.correlationId. Reject a medium inconsistent with the registered route requirements. Project NoticeStatus only from status.read, not inbox-only view; requiredRoutesComplete requires current complete status and evidence for each required route. Map provider-accepted to sent, delivery-evidenced to delivered only for evidenced required routes; preserve partial/unknown as non-complete. getAttempts maps route and sequence, channel, observed time and qualified evidence references; legal durable-medium and receipt qualification remain separate Legal Compliance/owner evidence, never inferred from channel or delivered status.

Conformance: verify authorised and denied scope, stale revision/expiry, missing/unknown facts, dependency outage, operation replay and conflicting key (where commands apply), minimised output, and independent mock behaviour. Production availability requires implementation and separate acceptance.

`./adapters` provides this facet as `subscriptionNotices(options: Pick<AdapterOptions<E>, 'service' | 'event' | 'recipient'>): SubscriptionNotificationsFacetV1.Service`. `operationKey` MUST be a valid `Id`, and `deadline` is bounded by the definition's maximum lifetime.

| Facet `scopeKind` | Notifications scope |
|---|---|
| `installation-system` | Installation |
| `tenant`, `group`, `personal-tenant` | The tenant; `ownerGroupId` is checked by the source authority and never widens access |
| `personal-installation` | None: `unavailable`, with no custody |

| `NoticeStatus.delivery` | `Notice.state` | `complete` |
|---|---|---|
| `held` | `held` | `false` |
| `pending` | `sent` once every required route is at least provider-accepted, otherwise `queued` | `false` |
| `complete` | `delivered` when every required route is visible or delivery-evidenced, otherwise `sent` | `true` |
| `partial` | `failed` if a required route failed terminally, otherwise `queued` | `false` |
| `unknown` | `delivery-unknown` | `false` |
| `failed`, `suppressed`, `expired` | The same | `true` |
| `cancelled` | `suppressed`: nothing further is sent | `true` |

A visible inbox entry is delivery evidence for the `inbox` medium only, not receipt.

## Permissions

Permissions are prefixed `notifications.`; the host maps them to roles. Every operation calls `decide` for the exact scope and resource at execution, including workers and direct typed calls. There is no wildcard or cross-tenant query and no implicit parent-group access.

| Permission | Allows | Rule |
|---|---|---|
| `submit` | Submit notices | Registered source, purpose and resource; a person cannot assert a source |
| `status.read` | Scoped status and lists | Own source or operator scope; no recipient bodies |
| `evidence.read` | Attempt evidence | Minimised |
| `cancel` | Cancel pending | Own source or delegated operator |
| `recover` | Retry, reconcile | Step-up, Audit |
| `operate` | Queue, health | No content or recipient directory |
| `inbox.read`, `inbox.manage` | Own inbox | Active recipient; no impersonation |
| `definitions.read`, `definitions.manage` | View, edit, preview | Scoped to source |
| `definitions.publish` | Publish, retire, revoke | Step-up, procedure, Audit |
| `settings.read`, `settings.manage` | Settings | Step-up to change |
| `report.read`, `export` | Measures, exports | Export: step-up, Audit |
| `retention.read`, `retention.manage` | Retention, holds, disposition | Step-up and current Privacy or Legal decision to change |
| `worker`, `evidence.ingest` | Claimed work, provider evidence | Scoped service identity only |

Step-up is phishing-resistant AAL2 within 10 minutes or stricter policy, requested through `requiredAssurance`; `assurance-required` yields `ASSURANCE_REQUIRED`. Non-interactive actions use verified service delegation and procedure evidence, never invented human assurance.

## Screens

Optional, registered only with `presentation: true` under `basePath`. Components use Theme Manager semantic tokens and UI primitives, work in light and dark, meet WCAG 2.2 AA, never rely on colour alone and show loading, empty, unavailable, stale, success and failure states. All text comes from `i18n` keys. A change of viewer or tenant, revocation or sign-out clears state; commands confirm, require a reason where listed and offer refresh on revision conflict. The host owns navigation, branding and route overrides.

| Route | Component | Operations |
|---|---|---|
| `/notifications` | `NotificationsOverview` | `getInbox`, `getHealth`, `getMeasures` (operators) |
| `/notifications/inbox` | `NotificationsInbox` | `getInbox`, `getNotice`, `setInboxState`, `setInboxStates` |
| `/notifications/:id` | `NotificationDetail` | `getNotice`, `getAttempts`, `cancelNotice`, `retryNotice`, `reconcileRoute`, `getRetention` |
| `/notifications/queue` | `NotificationsQueue` | `listQueue` and the detail operations |
| `/notifications/definitions` | `NotificationsDefinitions` | definition operations |
| `/notifications/preferences` | `NotificationsSettings` | `getSettings`, `changeSettings`; links to Profile and Privacy for personal choices |
| `/notifications/reports` | `NotificationsReports` | `getMeasures`, `requestExport`, `getExport` |
| `/notifications/retention` | `NotificationsRetention` | retention and disposition operations |
| embeddable | `NotificationsUnreadBadge` | `getInbox` |

| Component surface | Definition |
|---|---|
| Props | `scopeKey: string` (change clears state) on all; `noticeId` on detail; `preferencesHref?: string`, `privacyHref?: string` on settings |
| Events | `open(noticeId)`, `changed()`, `error(code)` |
| Slots | `actions` (per item or notice), `empty` |
| Composable | `useNotifications()`: the HTTP operations above, same names, inputs, outputs and `NotificationsError` |

Help topics: `notifications.` + `overview`, `inbox`, `inbox.state`, `details`, `delivery-evidence`, `queue`, `recovery`, `definitions`, `templates`, `policy`, `preferences`, `settings`, `reports`, `retention`, `integration`, `errors`. Message families: `notifications.` + `error.*`, `state.*`, `channel.*`, `reason.*`, `action.*`, `validation.*`, `screen.<screen>.*`. A missing key falls back to approved `en-GB`, never a raw code.

## Headless surface

Every operation, task and facet works without Nuxt, HTTP or an external provider; the native inbox is then the only channel. Absent optional ports disable only their feature:

| Absent | Effect |
|---|---|
| `mailer`, `profile` or `channels` | Those channels are unavailable; a required one holds |
| `audience`, `legal`, `sourceValidity`, `content`, `procedures` | Work needing it is refused or held |
| `relay` | Events stay in the outbox |
| `logging`, `signals` | Bounded local operational signal only |

Missing required ports refuse composition.

## You will hit this

- **Unknown is not failure.** Timeouts and lost replies are `unknown`; reconcile, never resubmit under a new key.
- **Accepted is not delivered**, and nothing is evidence that a person read a notice.
- **Profile denies external channels** where the person has made no choice, and offers no mandatory-notice override. Until Profile provides one, a mandatory external channel stays held or suppressed; use the inbox.
- **No published group-member or permission-holder listing** exists in Identity or Authorisation: supply `audience` from the source that owns the group.
- **Missing Privacy, Scheduler or Audit** holds protected work; there is no permissive default.
- **Capacity**: admission is throttled per tenant before anything is recorded; accepted work is never discarded.

## Consumed contracts and reconciliation

Notifications imports no other artefact and reads no private storage. Ports are structural; adapters map published operations. A dependency listed as a target is not implemented.

| Provider | Used for | State of reconciliation |
|---|---|---|
| Authentication, Identity, Authorisation | `resolveCaller`, `decide`, `eligibility` | Published surfaces adapted; IAM Integration has no single caller and access port yet |
| Profile | Destinations and quiet hours | `resolveProfileDestination` is a version 3 target; no mandatory override |
| Mailer | Email | Version 2 target; no lookup by idempotency key, reconciled by source |
| Privacy | Disclosure, holds, rights | Privacy target; its consumer ports are matched above |
| Legal Compliance | Constraints and holds | Target; adapter maps qualified constraints and holds |
| Configuration | Settings | Version 2 target |
| Clock, UUID Generator, Cryptographic, Error Normalisation | Time, identifiers, digests, errors | Clock gives `now`; assurance comes from qualified infrastructure evidence; others adapted |
| Scheduler | Due invocation and task contribution | Target; contribution through its general registration |
| Audit, Logging, Observability | Evidence, diagnostics, signals | Targets; the candidate Logging adapter's input differs from Logging's published `submit` and is superseded by the target adapter |
| Message Queue | Relay and intake | Target; `handoff` adapted |
| Workflow, Publisher, Localisation, Content Security, Integrations | Approvals, copy, providers | Optional; no published port selected yet; host adapter required |
| Theme Manager, UI, Help, Reporting, Search | Presentation and contributions | Contributions only; no runtime dependency in the other direction |

Outstanding with other owners: a purpose-scoped destination projection with a qualified mandatory exception (Profile); audience listing (Identity, Authorisation); a single caller and access port (IAM Integration); consumer adoption of the adapters above.

## Conformance and test doubles

An implementation conforms when it satisfies this contract against its real database and compatible providers. A test double MAY replace Notifications in a consumer's tests if it:

- validates input and enforces permission, scope and isolation as above;
- keeps the admission key, replay and conflict rules, revisions and the state transitions;
- can produce every admission outcome, route state, delivery state and error, including held, suppressed, partial, unknown and unavailable;
- never reports delivery or reading it was not told to simulate; and
- is refused in operational configuration.

Acceptance conditions are those of the design (§7) and the governing gates, including: replay and conflict; hold, expiry and cancellation; concurrent claims and interrupted work; authority revoked between admission and send or view; duplicate and conflicting evidence; restart without duplicate send; retention holds, erasure and restore without resurrection; tenant and installation isolation; and unchanged-consumer operation of the candidate surface.

Versioning: additive changes keep compatible consumers working; a breaking change requires a new `contractVersion`, a migration and consumer adoption. Cursors, event schemas, keys and history stay readable across compatible upgrades; during a rolling upgrade only compatible workers share claims. Deprecation is announced in this contract and the change log before removal.

## Candidate surface (compatibility)

Composition **without** `contractVersion`. This is the implemented development candidate; it is tenant-only, uses the channel name `in-app` (the target's `inbox`) and remains unchanged by the target surface. Its text and types are kept as the compatibility surface.

Additive migrations MUST keep candidate records readable and operable through this surface. The target surface presents a candidate record only where a migration can map it without inventing facts. One source definition is served by one surface.

### Install

`pnpm add @nuxt-layers/notifications@github:nuxt-layers/notifications#master` after acceptance, or exact candidate commit for isolated verification. Server-only ESM; Node >=26.13. No mandatory Nuxt extension or runtime dependencies (optional host-supplied Vue peer for presentation); host supplies scoped pg-compatible pool. One call:

```js
import { composeNotifications } from '@nuxt-layers/notifications'
const notifications = await composeNotifications({
  pool, clock, qualifyTime, resolveCaller, decide, resolvePolicy,
  email, relayEvent
})
```

Before startup use `migrateNotifications(migrationPool)` from `@nuxt-layers/notifications/migrations` with the owner migration credential; provision owner `notifications` with Infrastructure's new-desktop-database-owner.ps1. Runtime must be nl_notifications_runtime, never migration or bootstrap. Apply DB-01 at independent acceptance. No implicit in-memory fallback.

### Settings

No environment variables. Mandatory scope, policy and time ports. Limits: 100 routes/notice, 20 template fields/locales, 10,000 retained notices/tenant, 120 admitted notices per tenant per rolling minute, 1,000 definition versions/tenant; five bounded attempts, 60-second lease, 15-second provider timeout; eight bounded automatic policy holds (then operator-held until authorised recovery or expiry), five concurrent email attempts per tenant, 60 email attempts/minute, backpressure after ten recent failures, bounded outbox and Audit evidence capacity. Plain-text templates only; links and HTML rejected in this candidate.

### Host passes

Structural port types are exported at the package root and listed under *Types* below. All calls server-side. `resolveCaller(event)` supplies trusted tenantId, subjectId and assurance, never browser assertions. `decide(caller, action, resource)` returns allowed/reason and checks exact tenant, resource, workload permission and applicable assurance, recency and independent Audit requirements. `clock.now()` returns UTC ISO instant (millisecond precision); `qualifyTime(instant)` must confirm current acceptable source evidence, not simply timestamp validity. `resolvePolicy({tenantId,intent,definition,phase,now,target?})` returns explicit allow/hold/suppress/reject with policy version. Allow requires legalQualified, privacyQualified, sourceCurrent true and current routes containing recipient (opaque subject reference), channel, locale, notBefore, eligible and disclosureAllowed true. Preference overrides require an approved mandatory definition and overrideQualified true. Recheck source, consent, verified recipient, approved policy, quiet hours and disclosure in every invocation; unknown inputs hold. Missing Privacy/Legal Compliance contracts do not authorise default allow. Provider may resolve opaque recipient to verified destination through its own permitted current contact contract; Notifications never stores an address.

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

### Client and server functions

No client-side privileged exports. All methods accept a trusted server event first; no tenant argument. Request and result shapes are listed under *Types* below.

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

### Permissions

Explicit actions notifications.definition.register, notifications.submit, notifications.status, notifications.hold.resolve, notifications.dispatch, notifications.reconcile, notifications.cancel, notifications.inbox.read, notifications.inbox.dismiss, notifications.relay, notifications.work.list, notifications.history, notifications.metrics, notifications.source.query, notifications.queue, notifications.definitions.query, notifications.channel.recover, notifications.retention, notifications.audit.relay, notifications.outbox.verify, notifications.definition.retire, notifications.audit.retire, notifications.recipient.query, notifications.recipient.erase. Definition registration, hold resolution, cancellation and reconciliation require privileged approval/recency and applicable independent Audit decision through trusted authority. Dispatch/relay are workload-only; do not expose as arbitrary HTTP endpoints. Inbox subject must match recipient. No implicit parent-tenant authority.

### Screens

Optional Vue component: import NotificationsPanel from `@nuxt-layers/notifications/operator`; mount in a host-owned authorised route. Pass request(operation,input) returning {ok,data} or {ok:false,code} via authenticated server calls; operator (visibility only), scopeKey (change on sign-in/tenant change), presentation (false disables), messages (localised label/state overrides), formatInstant (Clock presentation function), preferencesHref (host-owned local preference route). Import `@nuxt-layers/notifications/tailwind.css` in the host Tailwind entry alongside Theme Manager's public presentation.css. No registered routes, independent theme or client-side authority. Plain text rendered by interpolation, never HTML. Server adapter `notificationsPresentation(service,verifyRequest)` from `@nuxt-layers/notifications/presentation-server` dispatches only bounded presentation actions. Host must enforce authenticated POST, CSRF/origin, body limit, no-store and rate controls; all core permissions still apply. Worker, erasure and final purge operations are never exposed by the presentation adapter. Operator queue, details, definitions and counts are scoped and redacted; preference and Reporting-owned analytics remain host links. Privileged commands require an explicit reason code and confirmation; authority and policy enforce step-up independently. No WCAG conformance or GUI build/independent acceptance claimed.

### Headless surface

All implemented operations above work without Nuxt or external email. The host must supply authorised workload triggers for due work and outbox relay; no independent scheduler, queue or SMTP implementation.

### You will hit this

Identifiers are bounded 1–128 character opaque tokens (letters, digits, underscore, dot, colon, at, hyphen); IDs generated by service are UUIDs. Times are UTC Z with at most millisecond precision. Missing/unknown policy holds; missing email at intake explicitly unavailable. No raw provider payload or destination retained. This is a development foundation, not completion of NOT-01–10: actual unpublished provider adapters, Privacy-led cross-owner and downstream erasure coordination, provider-specific and installation abuse controls, and independent acceptance remain outstanding. Do not enable live personal-data processing before these gates.

### Types

```ts
export interface Caller { tenantId:string; subjectId:string; assurance:unknown }
export interface SqlClient { query(sql:string, values?:unknown[]):Promise<{rows:any[]}>; release():void }
export interface Pool { connect():Promise<SqlClient> }
export type Channel = 'in-app'|'email'
export interface Definition { purpose:string; version:string; origin:string; classification:string; mandatory:boolean;
  channels:Channel[]; fields:string[]; templates:Record<string,{title:string;body:string}> }
export interface Intent { origin:string; purpose:string; definitionVersion:string; sourceEvent:string; sourceResource:string;
  sourceRevision:string; audience:string; dedup:string; correlation:string; expiresAt:string; data:Record<string,string> }
export interface Route { recipient:string; channel:Channel; locale:string; notBefore:string; eligible:true;
  disclosureAllowed:true; preferenceOverride?:boolean; overrideQualified?:true }
export type Policy = {decision:'hold'|'suppress'|'reject';version:string}
  | {decision:'allow';version:string;legalQualified:true;privacyQualified:true;sourceCurrent:true;routes:Route[]}
export interface PolicyRequest { tenantId:string; intent:Intent; definition:Definition; phase:'intake'|'dispatch'|'view';
  now:string; target?:{recipient:string;channel:Channel} }
export interface EventRecord { schemaVersion:1; id:string; tenantId:string; noticeId:string; revision:number; kind:string;
  occurredAt:string; purpose:string; correlation:string }
export type EmailState = 'provider-accepted'|'delivered-evidence'|'failed'|'rejected'|'bounced'|'rate-limited'|'delivery-unknown'
export interface AuditFact { schemaVersion:1; id:string; tenantId:string; actor:string; requestId:string; action:string;
  resource:Record<string,unknown>; policyVersion:string; mode:'prior'|'deferred'; phase:'authorised-intent'|'committed'; occurredAt:string }
export type RetentionOperation = 'hold'|'release'|'erase'|'purge'
export interface RetentionDecision { qualified:true; allowed:boolean; version:string; noLegalHold?:true; allNoticeDataAuthorised?:true;
  allowDedupTombstone?:true; replayHorizonClosed?:true; allowTombstoneRemoval?:true }
export interface MaintenanceDecision { qualified:true; allowed:boolean; noLegalHold:true; version:string }
export interface RecipientRetentionDecision extends MaintenanceDecision { sharedPayloadSafe:true; sharedAudienceSafe:true;
  sharedEvidenceSafe:true; allowDedupIdentityRetention:true }
export interface Status { id:string; revision:number; purpose:string; sourceEvent:string|null; sourceRevision:string|null; decision:string;
  retention:{hold:boolean;erased:boolean;policyVersion?:string;changedAt?:string}; policyVersion:string; recordedAt:string; expiresAt:string;
  channels:{id:string;channel:Channel;state:string;attemptCount:number;nextAt:string|null}[] }

export interface Options<E> {
  pool:Pool
  clock:{now():string}
  qualifyTime(instant:string):boolean|Promise<boolean>
  resolveCaller(event:E):Caller|null|Promise<Caller|null>
  decide(caller:Caller,action:string,resource:Record<string,unknown>):{allowed:boolean;reason?:string}|Promise<{allowed:boolean;reason?:string}>
  resolvePolicy(request:PolicyRequest):Policy|Promise<Policy>
  email?:{
    send(request:{tenantId:string;noticeId:string;routeId:string;attemptId:string;recipient:string;message:{title:string;body:string};
      expiresAt:string;purpose:string;leaseUntil:string;signal:AbortSignal}):Promise<{state:EmailState;evidenceId?:string;providerRevision?:string;authoritative?:boolean}>
    reconcile?(request:{tenantId:string;noticeId:string;routeId:string;attemptId:string}):Promise<{state:EmailState|'not-sent';authoritative?:boolean;evidenceId?:string;providerRevision?:string}>
  }
  relayEvent?(event:EventRecord):Promise<{custody:'accepted'|'unknown'|'rejected';eventId:string}>
  auditPolicy?(request:{caller:Caller;action:string;resource:Record<string,unknown>}):Promise<{qualified:true;version:string;mode:'prior'|'deferred'}>
  appendAudit?(fact:AuditFact):Promise<{custody:'accepted'|'unknown'|'rejected';evidenceId:string;receiptId?:string}>
  retentionPolicy?(request:{tenantId:string;actor:string;noticeId:string;operation:RetentionOperation;now:string;notice:Status;
    context:{audience:string|null;sourceResource:string|null;recipientRefs:string[]}}):Promise<RetentionDecision>
  recipientRetentionPolicy?(request:{tenantId:string;actor:string;noticeId:string;recipient:string;now:string;audience:string;sourceResource:string;
    selectedChannels:{channel:Channel;state:string}[];remainingRecipientCount:number}):Promise<RecipientRetentionDecision>
  definitionRetentionPolicy?(request:{tenantId:string;actor:string;purpose:string;version:string;now:string}):Promise<MaintenanceDecision>
  auditRetentionPolicy?(request:{tenantId:string;actor:string;now:string;
    records:{id:string;receiptId:string;occurredAt:string;action:string;phase:string}[]}):Promise<MaintenanceDecision>
  diagnostic?(request:{tenantId:string;code:string;occurrenceTime:string}):Promise<unknown>
}

export interface Notifications<E> {
  registerDefinition(event:E,input:Definition):Promise<{purpose:string;version:string}>
  submit(event:E,input:Intent):Promise<Status>
  status(event:E,id:string):Promise<Status>
  resolveHeld(event:E,id:string,expectedRevision:number,reasonCode:string):Promise<Status>
  dispatch(event:E,id:string,routeId:string):Promise<Status>
  reconcile(event:E,id:string,routeId:string,expectedRevision:number,reasonCode:string):Promise<Status>
  cancel(event:E,id:string,expectedRevision:number,reasonCode:string):Promise<Status>
  inbox(event:E,limit?:number):Promise<{observedAt:string;entries:{noticeId:string;routeId:string;revision:number;purpose:string;title:string;body:string;readAt:string|null;recordedAt:string}[]}>
  markInbox(event:E,id:string,routeId:string,expectedRevision:number,action:'read'|'dismiss'):Promise<{revision:number;at:string}>
  due(event:E,limit?:number):Promise<{observedAt:string;items:{noticeId:string;routeId:string;state:string}[]}>
  history(event:E,id:string):Promise<Status&{attempts:{routeId:string;channel:Channel;id:string;startedAt:string;finishedAt:string|null;outcome:string;reconciled:string|null}[]}>
  metrics(event:E):Promise<{observedAt:string;noticeCounts:{state:string;count:number}[];channelCounts:{channel:Channel;state:string;count:number}[];
    pendingEvents:number;pendingAudit:number;providers:{inApp:string;email:string};providerHealth:string}>
  findSource(event:E,origin:string,sourceEvent:string,limit?:number):Promise<Status[]>
  queue(event:E,limit?:number):Promise<Status[]>
  definitions(event:E,limit?:number):Promise<{purpose:string;version:string;origin:string;classification:string;mandatory:boolean;retired:boolean;channels:Channel[];locales:string[]}[]>
  recoverChannel(event:E,id:string,routeId:string,expectedRevision:number,reasonCode:string):Promise<Status>
  retention(event:E,id:string,expectedRevision:number,operation:RetentionOperation,reasonCode:string):Promise<Status|{id:string;purged:true}>
  recipientNoticeRefs(event:E,recipient:string,limit?:number):Promise<{observedAt:string;items:{id:string;revision:number;recordedAt:string;decision:string;hold:boolean}[];more:boolean}>
  eraseRecipient(event:E,id:string,recipient:string,expectedRevision:number,reasonCode:string):Promise<{id:string;revision:number;erased:true}>
  retireDefinition(event:E,purpose:string,version:string,reasonCode:string):Promise<{purpose:string;version:string;retired:true}>
  retireAuditEvidence(event:E,ids:string[],reasonCode:string):Promise<{retired:number;batchDigest:string}>
  auditRelay(event:E,limit?:number):Promise<{observed:number;checkpointed:number}>
  committedEvent(event:E,id:string):Promise<EventRecord|null>
  relay(event:E,limit?:number):Promise<{observed:number;checkpointed:number}>
}
export function composeNotifications<E>(options:Options<E>):Promise<Readonly<Notifications<E>>>
```

The adapter signatures of *Neighbour adapters* and the presentation dispatcher are:

```ts
export type QualifiedTime = {instant:string;evidenceId:string;quality:'qualified'}
export interface QueueClaim { checkpoint:string; commitmentEvidence:string; event:{tenantId:string;producerId:string;eventId:string;eventType:string;
  schemaVersion:number;resourceId:string;resourceRevision:string;correlationId:string;occurredAt:QualifiedTime;classification:string;payload:unknown} }
export interface QueueAccepted { state:'accepted'; eventId:string; transportId:string; checkpoint:string }
export function messageQueueRelay<C>(options:{queue:{handoff(context:C,source:{claim():Promise<QueueClaim|null>;acknowledge(claim:QueueClaim,receipt:QueueAccepted):Promise<void>}):Promise<QueueAccepted|{state:string}>};
  contextFor(tenantId:string):C|Promise<C>; qualifyOccurrence(fact:EventRecord):Promise<QualifiedTime|null>;
  classify(fact:EventRecord):Promise<{allowed:boolean;classification:string;correlationAllowed?:boolean}>}):NonNullable<Options<C>['relayEvent']>
export function verifyNotificationClaim<E>(service:Notifications<E>,workEvent:E,claim:QueueClaim):Promise<boolean>
export function loggingDiagnostic<C>(options:{logging:{submit(event:C,input:{version:1;code:string;severity:'error'|'warn';occurrenceTime:string}):Promise<unknown>};
  contextFor(tenantId:string):C|Promise<C>}):NonNullable<Options<C>['diagnostic']>
export function qualifiedClock(options:{clock:{now():string};assuranceFor(instant:string):Promise<QualifiedTime|null>}):{clock:{now():string};qualifyTime(instant:string):Promise<boolean>}
export function iamPorts<E,P extends {principalId:string;standing:string;assurance:unknown},A,S,R extends {owningGroupId:string},K extends string>(options:{
  getAuthenticatedPrincipal(event:E):Promise<P|null>; directory:{resolveActor(id:string,options:{consistency:'strong'}):Promise<A|null>};
  selectTenant(input:{event:E;principal:P;actor:A}):Promise<{eligible:boolean;tenantId:string}|null>; subjectFromPrincipal(principal:P):S|Promise<S>;
  describeResource(input:{caller:Caller;action:string;request:Record<string,unknown>}):Promise<{tenantId:string;resource:R}|null>;
  permissionFor(action:string):K|Promise<K>; authorise(input:{subject:S;permission:K;resource:R;requestTenantId:string}):Promise<{allowed:boolean}>
}):{resolveCaller(event:E):Promise<(Caller&{subject:S})|null>;decide(caller:Caller,action:string,resource:Record<string,unknown>):Promise<{allowed:boolean;reason:string}>}
export function configurationReader<C,R>(options:{getConfiguration(input:{tenantId:string;keys:string[];visibility:'server'}):Promise<C>;
  authoriseRead(request:{tenantId:string}):Promise<boolean>; keys:string[]; project(result:C):Promise<R>|R}):(request:{tenantId:string})=>Promise<R|null>
export function notificationTasks<E>(service:Notifications<E>,workEvent:(action:string)=>E|Promise<E>,options?:{limit?:number;relay?:boolean;audit?:boolean}):{name:string;every:string;run():Promise<unknown>}[]
export interface RoutingFacts {
  version:string
  source:{qualified:true;current:boolean;originAllowed:boolean}
  legal:{qualified:true;channels:Channel[];requiredChannels:Channel[];preferenceOverrideAllowed?:boolean;quietHoursOverrideAllowed?:boolean}
  privacy:{qualified:true;preferenceOverrideAllowed?:boolean}
  organisation:{qualified:true;channels:Channel[];preferenceOverrideAllowed?:boolean}
  recipients:{recipient:string;eligible:boolean;locale:string;emailVerified?:boolean;disclosureChannels:Channel[];
    privacy:{qualified:true;channels:Channel[];preferenceOverrideAllowed?:boolean};
    preferences:{qualified:true;channels:Channel[];nextAllowedAt:Partial<Record<Channel,string>>}}[]
}
export function notificationPolicy(options:{factsFor(request:PolicyRequest):Promise<RoutingFacts|null>}):(request:PolicyRequest)=>Promise<Policy>
export function migrateNotifications(pool:Pool):Promise<void>

export type PresentationOperation = 'inbox'|'queue'|'metrics'|'definitions'|'history'|'read'|'dismiss'|'register'|'cancel'|'resolve'|'reconcile'|'recover'|'hold'|'release'
export interface PresentationRequest { operation:PresentationOperation; input?:Record<string,unknown> }
export function notificationsPresentation<E>(service:Notifications<E>,verifyRequest:(event:E,operation:PresentationOperation)=>boolean|Promise<boolean>):
  (event:E,request:PresentationRequest)=>Promise<{ok:true;data:unknown}|{ok:false;code:string}>
```

Error codes (`error.code`): `NOT_ADAPTER_REQUIRED`, `NOT_ATTEMPT_EXPIRED`, `NOT_AUDIT_CAPACITY`, `NOT_AUDIT_REQUIRED`, `NOT_CAPACITY`,
`NOT_CHANNEL_UNAVAILABLE`, `NOT_CONFLICT`, `NOT_CUSTODY_MISMATCH`, `NOT_DATABASE_ISOLATION`, `NOT_DATABASE_ROLE`, `NOT_DEFINITION_MISSING`,
`NOT_DEFINITION_RETIRED`, `NOT_DENIED`, `NOT_DEPENDENCY_REQUIRED`, `NOT_DEPENDENCY_UNAVAILABLE`, `NOT_INVALID`, `NOT_INVALID_REASON`,
`NOT_INVALID_TEMPLATE`, `NOT_LEGAL_HOLD`, `NOT_LOCALE_UNAVAILABLE`, `NOT_NOT_CANCELLABLE`, `NOT_NOT_FOUND`, `NOT_OUTBOX_CAPACITY`,
`NOT_POLICY_UNKNOWN`, `NOT_RATE_LIMITED`, `NOT_RELAY_UNAVAILABLE`, `NOT_RETENTION_ACTIVE`, `NOT_RETENTION_PENDING`, `NOT_RETENTION_POLICY`,
`NOT_SCHEMA_INCOMPATIBLE`, `NOT_STORAGE_UNKNOWN`, `NOT_TIME_UNQUALIFIED`, `NOT_UNAVAILABLE`, `NOT_WHOLE_NOTICE_ERASURE_REQUIRED`.


## Process source cooperation facet (target compatibility 1)

These are additive, server-only, compatibility-1 target projections of this owner's existing public service, not a replacement contract, new runtime dependency on Process, new HTTP route, new permission, alternative owner, or claim of implementation. The source's context and reference types are structural projections; a recipient validates them, does not trust request values or widen scope. The source event identifies the registered workload and current actor/authority independently; authenticate the invoking workload, re-establish current authority, deadline and purpose, validate the exact source, subject, scope, revision and allowed operation using owner-public bindings. Source Scope remains the actual source scope; provider-owned references use their actual context and a separately qualified association to the source; do not fabricate a tenant/group, elevate personal use to installation, or assume scope from identity, a UUID, role, membership or reference. Tenant-wide uses the exact independently verified tenant and authority anchor only; personal uses the permanent group and its actual tenant or null. An optional mode unsupported in the actual scope refuses; mandatory unavailable operations fail closed. Scope, revision, observedAt, validUntil and provenance on verified query results reflect independently qualified current facts; partial, stale, denied or unrepresentable facts do not become confirmed. Safe codes only; no sensitive data or protected existence in refusal. Command UUID is stable, exact input and source fingerprint; same identity and content reconciles original result, conflicting identity refuses, unknown is reconciled before any repeat. Provider implementation owns this projection and native mapping; host only supplies composed owner projection, never access, retry, data or business mappings.

The following projection is supplied by the owner through its composed service, retaining the native target's operations and behaviour.

```ts
export type ProcessSourceScope =
  | { installationId: string; kind: 'installation' }
  | { installationId: string; kind: 'tenant'; tenantId: string }
  | { installationId: string; kind: 'group'; tenantId: string; groupId: string }
  | { installationId: string; kind: 'personal'; tenantId: string | null; groupId: string }
export type ProcessSourceRef = { owner: string; type: string; id: string; scope: ProcessSourceScope; revision?: string }
export type ProcessBindingCall<E> = { event: E; scope: ProcessSourceScope; purpose: string; correlationId: string; deadline: string; signal?: AbortSignal }
export type ProcessQualification<T> =
  | { status: 'verified'; value: T; scope: ProcessSourceScope; source: ProcessSourceRef; revision: string; observedAt: string; validUntil: string }
  | { status: 'refused' | 'unavailable' | 'unknown'; code: string }
export type ProcessBindingCommand = { commandId: string; expectedRevision?: string; source: ProcessSourceRef }
export type ProcessBindingReceipt<T> =
  | { status: 'committed'; value: T; receipt: ProcessSourceRef; revision: string }
  | { status: 'pending' | 'unknown'; reconciliation: ProcessSourceRef; code: string }
  | { status: 'refused'; code: string }
export interface ProcessNotificationsFacet<E> {
  submitProcessNotice(c: ProcessBindingCall<E>, i: ProcessBindingCommand & { intent: 'assignment'|'due-soon'|'overdue'|'escalation'|'exception'|'verification-needed'|'conclusion'; target: ProcessSourceRef; recipients: readonly ProcessSourceRef[]; link: string }): Promise<ProcessBindingReceipt<{ notice: ProcessSourceRef }>>
}
```

Map to submitNotice with registered immutable Process notice definitions, exact typed source resource/revision, idempotency and source validity. Recipients are current qualified role holders, not inferred from membership, link is safe source-owned route, no evidence, free text or sensitive facts. If scope has no supported provider context (e.g. no tenant), omit only the notice, preserve Process work list. Committed means custody, no channel delivery or action inference.
