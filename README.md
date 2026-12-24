# Notifications

Notifications brings information that needs human attention to the right people through permitted channels, with a durable in-application inbox and qualified delivery evidence. Source services submit notices without building notification infrastructure or giving up their business decisions.

**AI-driven development:** this repository follows the governing development protocol (entry *Development protocol* in [RESOURCES.md](RESOURCES.md)).

The contract is a target that is not yet implemented; the repository also holds a development candidate that is neither released nor accepted.

## Capabilities

- Versioned notice definitions, idempotent intake and recipient-specific state.
- Inbox with read and dismiss, optional email and further approved channels.
- Honest outcomes: held, partial, unknown and failed are never reported as delivered.
- Cancellation, retry, reconciliation, retention and holds.

## Use

[CONTRACT.md](CONTRACT.md) states installation, composition, ports, operations and the candidate surface available today. It needs PostgreSQL and the providers listed there; email needs Profile and Mailer. See also [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md), [STORAGE-REGISTER.md](STORAGE-REGISTER.md) and [LICENSE](LICENSE).
