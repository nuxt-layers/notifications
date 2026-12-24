# Resources

The external documents this repository relies on. Other documents name these entries instead of linking outside the repository (ADR-0010). *Normative* entries bind the implementation; *Informative* entries do not.

## Governing architecture

Normative. Links follow the latest accepted revision on each default branch; no revision or release is pinned.

| Entry | Governs | Verified reference |
|---|---|---|
| Architecture instructions | Machine-assisted development entry point | [AGENTS.md](https://github.com/nuxt-layers/architecture/blob/master/AGENTS.md) |
| Development protocol | Development method and acceptance gates | [CONTRIBUTING.md](https://github.com/nuxt-layers/architecture/blob/master/CONTRIBUTING.md) |
| Declaration schemas | Manifest, infrastructure and toolchain shapes | [README.md](https://github.com/nuxt-layers/architecture/blob/master/schemas/README.md) |
| Notifications design | Notifications purpose, behaviour and limits | [services-record.md](https://github.com/nuxt-layers/architecture/blob/master/docs/services/notifications/services-record.md) |
| ADR-0008 | Independent layer delivery | [ADR-0008-independent-layer-delivery.md](https://github.com/nuxt-layers/architecture/blob/master/docs/decisions/ADR-0008-independent-layer-delivery.md) |
| ADR-0010 | Documentation rules | [ADR-0010-documentation-style.md](https://github.com/nuxt-layers/architecture/blob/master/docs/decisions/ADR-0010-documentation-style.md) |
| ADR-0011 | Content, help and internationalisation | [ADR-0011-content-rich-text-help-and-internationalisation.md](https://github.com/nuxt-layers/architecture/blob/master/docs/decisions/ADR-0011-content-rich-text-help-and-internationalisation.md) |
| ADR-0012 | Composition, contract and dependencies | [ADR-0012-trivial-composition.md](https://github.com/nuxt-layers/architecture/blob/master/docs/decisions/ADR-0012-trivial-composition.md) |
| ADR-0013 | Toolchain | [ADR-0013-development-toolchain-baseline.md](https://github.com/nuxt-layers/architecture/blob/master/docs/decisions/ADR-0013-development-toolchain-baseline.md) |
| Common Engineering Standard | Applicable requirements | [engineering-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/engineering-standard.md) |
| Capability Standard | Applicable requirements | [capability-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/capability-standard.md) |
| TypeScript Package Standard | Applicable requirements | [typescript-package-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/typescript-package-standard.md) |
| Composition Standard | Applicable requirements | [composition-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/composition-standard.md) |
| Security Standard | Applicable requirements | [security-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/security-standard.md) |
| Privacy Standard | Applicable requirements | [privacy-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/privacy-standard.md) |
| Identity and Access Standard | Applicable requirements | [identity-and-access-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/identity-and-access-standard.md) |
| Presentation Standard | Applicable requirements | [presentation-standard.md](https://github.com/nuxt-layers/architecture/blob/master/docs/standards/presentation-standard.md) |

## Shared repository resources

| Entry | Provides | Verified reference |
|---|---|---|
| Shared repository resources | Common instructions, Git, editor and Node configuration and the toolchain catalogue | [docs](https://github.com/nuxt-layers-test/development-tools/tree/master/docs) |

## Neighbour contracts

Normative for the shapes Notifications consumes or presents. Where a contract is not yet published, the owner's design applies and reconciliation is outstanding.

| Entry | Relationship | Verified reference |
|---|---|---|
| Authentication contract | Caller identity | [CONTRACT.md](https://github.com/nuxt-layers/authentication/blob/master/CONTRACT.md) |
| Identity contract | Standing and membership | [CONTRACT.md](https://github.com/nuxt-layers/identity/blob/master/CONTRACT.md) |
| Authorisation contract | Access decisions | [CONTRACT.md](https://github.com/nuxt-layers/authorisation/blob/master/CONTRACT.md) |
| IAM Integration contract | IAM composition | [CONTRACT.md](https://github.com/nuxt-layers/iam-integration/blob/master/CONTRACT.md) |
| Profile contract | Destinations and preferences | [CONTRACT.md](https://github.com/nuxt-layers/profile/blob/master/CONTRACT.md) |
| Mailer contract | Email transport | [CONTRACT.md](https://github.com/nuxt-layers/mailer/blob/master/CONTRACT.md) |
| Configuration contract | Settings | [CONTRACT.md](https://github.com/nuxt-layers/configuration/blob/master/CONTRACT.md) |
| Clock contract | Time | [CONTRACT.md](https://github.com/nuxt-layers/clock/blob/master/CONTRACT.md) |
| Error Normalisation contract | Error catalogue | [CONTRACT.md](https://github.com/nuxt-layers/error-normalisation/blob/master/CONTRACT.md) |
| UUID Generator contract | Identifiers | [CONTRACT.md](https://github.com/nuxt-layers/uuid-generator/blob/master/CONTRACT.md) |
| Cryptographic contract | Keyed digests | [CONTRACT.md](https://github.com/nuxt-layers/cryptographic/blob/master/CONTRACT.md) |
| Privacy contract | Disclosure, rights and notice consumer | [CONTRACT.md](https://github.com/nuxt-layers/privacy/blob/master/CONTRACT.md) |
| Legal Compliance contract | Constraints and holds | [CONTRACT.md](https://github.com/nuxt-layers/legal-compliance/blob/master/CONTRACT.md) |
| Scheduler contract | Due invocation and alert consumer | [CONTRACT.md](https://github.com/nuxt-layers/scheduler/blob/master/CONTRACT.md) |
| Audit contract | Independent evidence | [CONTRACT.md](https://github.com/nuxt-layers/audit/blob/master/CONTRACT.md) |
| Logging contract | Diagnostics | [CONTRACT.md](https://github.com/nuxt-layers/logging/blob/master/CONTRACT.md) |
| Observability contract | Signals and notice consumer | [CONTRACT.md](https://github.com/nuxt-layers/observability/blob/master/CONTRACT.md) |
| Message Queue contract | Event custody | [CONTRACT.md](https://github.com/nuxt-layers/message-queue/blob/master/CONTRACT.md) |
| Theme Manager contract | Semantic presentation | [CONTRACT.md](https://github.com/nuxt-layers/theme-manager/blob/master/CONTRACT.md) |
| UI contract | Components | [CONTRACT.md](https://github.com/nuxt-layers/ui/blob/master/CONTRACT.md) |
| Help contract | Help resources | [CONTRACT.md](https://github.com/nuxt-layers/help/blob/master/CONTRACT.md) |
| Workflow contract | Approval outcomes | [CONTRACT.md](https://github.com/nuxt-layers/workflow/blob/master/CONTRACT.md) |
| Localisation contract | Translation | [CONTRACT.md](https://github.com/nuxt-layers/localisation/blob/master/CONTRACT.md) |
| Publisher contract | Approved copy | [CONTRACT.md](https://github.com/nuxt-layers/publisher/blob/master/CONTRACT.md) |
| Booking contract | Notice port consumer | [CONTRACT.md](https://github.com/nuxt-layers/booking/blob/master/CONTRACT.md) |
| Attendance contract | Notice port consumer | [CONTRACT.md](https://github.com/nuxt-layers/attendance/blob/master/CONTRACT.md) |
| Assessment contract | Notice port consumer | [CONTRACT.md](https://github.com/nuxt-layers/assessment/blob/master/CONTRACT.md) |
| Asset contract | Notice port consumer | [CONTRACT.md](https://github.com/nuxt-layers/asset/blob/master/CONTRACT.md) |
| Accounting contract | Notice port consumer | [CONTRACT.md](https://github.com/nuxt-layers/accounting/blob/master/CONTRACT.md) |
| Billing contract | Notice port consumer | [CONTRACT.md](https://github.com/nuxt-layers/billing/blob/master/CONTRACT.md) |
| Reporting contract | Channel port consumer | [CONTRACT.md](https://github.com/nuxt-layers/reporting/blob/master/CONTRACT.md) |
| Subscription contract | Facet consumer | [CONTRACT.md](https://github.com/nuxt-layers/subscription/blob/master/CONTRACT.md) |
| Content Security design | Content assessment | [services-record.md](https://github.com/nuxt-layers/architecture/blob/master/docs/services/content-security/services-record.md) |
| Integrations design | Further channel providers | [services-record.md](https://github.com/nuxt-layers/architecture/blob/master/docs/services/integrations/services-record.md) |
