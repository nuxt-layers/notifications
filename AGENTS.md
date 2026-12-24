# Machine-assisted development instructions

Retrieve and apply the current accepted architecture instructions, development protocol and applicable accepted decisions and standards (entries *Architecture instructions*, *Development protocol* and the decision rows in [RESOURCES.md](RESOURCES.md)). Use the approved conceptual design and this repository's [CONTRACT.md](CONTRACT.md) to establish ownership, scope and interfaces. Consume other artefacts only through their published public contracts.

Work within the authorised scope; preserve unrelated work and report evidence, limitations and material decisions in the owning pull request. Do not execute tests or builds, merge protected branches, or change accepted architecture without explicit authorisation. Do not invent missing contracts or claim unverified functionality. Keep repository-specific instructions limited to genuine local requirements.

## Repository-specific requirements

### Purpose and boundaries

`@nuxt-layers/notifications` is the platform's notification service: it admits authorised notices from source owners, routes them to eligible recipients, keeps the in-application inbox and records qualified delivery evidence. It is server-only TypeScript with an optional Nuxt entry and presentation.

- **Owns:** notice definitions and rendering, intake and deduplication, recipient and channel state, policy evidence, delivery attempts and reconciliation, inbox state, and its events and outbox.
- **Never owns:** business facts or the decision that a notice is needed; identities, grants, contact details or preferences; consent, rights or legal qualification; settings approval, mail transport, scheduling, event transport or independent evidence.
- **Never adds:** campaigns, address books, general messaging, bulk mail, device tokens or authentication challenges.

### Governing sources

The conceptual design (entry *Notifications design* in [RESOURCES.md](RESOURCES.md)) governs purpose, policy and behaviour. [CONTRACT.md](CONTRACT.md) governs exact interfaces. The code is rebuilt from these two. The existing source and tests are a development candidate: evidence of what exists, not of what is intended. Where the two sources disagree, or a consumed contract cannot satisfy them, stop the affected work and record it in the pull request.

### Contract obligations

- A change to public behaviour, or to what is implemented, updates `CONTRACT.md`, including its status table, in the same pull request. Keep `capability.json` and `infrastructure-requirements.json` in step.
- Keep the candidate surface (`CONTRACT.md`, *Candidate surface*) working: names, signatures, action strings, error codes, events and component props.
- Consume other artefacts only through ports and their published contracts (entries under *Neighbour contracts*). Never import their private code or read their storage.
- Maintain the test specification the engineering standard requires under `docs/`, derived from the design and `CONTRACT.md`, and write contract and acceptance tests first wherever practicable.

### Safety rules

- Never resend after a possible submission, or under a new idempotency key to resolve uncertainty. Fail closed on missing authority, policy, time or storage. No in-memory or permissive fallback; test substitutes are refused in operational configuration.
- Never send real mail or process real personal data without explicit authorisation.
- No addresses, content, parameters, keys or provider text in logs, events, errors, metrics or fixtures.
- Never edit a released migration.

### Development conventions

- Versions come from [toolchain.json](toolchain.json), which follows the Development Tools catalogue; do not hand-pick others.
- `pnpm-lock.yaml` is committed. Do not add install scripts.
- The core imports neither Nuxt nor Vue. Presentation uses only public operations and Theme Manager's semantic vocabulary.
- Record what is actually stored in [STORAGE-REGISTER.md](STORAGE-REGISTER.md) and major changes in [CHANGELOG.md](CHANGELOG.md).

### Verification

Prepare, but do not run without authorisation, the checks that CI and the owner execute:

| Check | Command |
|---|---|
| Syntax | `pnpm check` |
| Declaration types | `pnpm typecheck` |
| Tests | `pnpm test` |
| Composition | `pnpm check:composition` |
| Toolchain declarations | `development-tools toolchain sync --check` and `toolchain verify` |

Acceptance conditions are in `CONTRACT.md`, *Conformance and test doubles*.
