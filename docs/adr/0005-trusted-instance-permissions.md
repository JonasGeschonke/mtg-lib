# One trusted instance, shared read, owner-scoped writes

The app is self-hosted for a small trusted group, not a public multi-tenant service. Every authenticated **User** can read all data; any **User** can edit **Decks** and record **Loans**; only a **Card Copy**'s **Owner** can edit or archive that copy. **Decks** are instance-owned with a recorded creator and are archived rather than hard-deleted. Consequences: RLS policies stay simple, but self-hosters expecting private collections must be told that per-user privacy is not supported in v1.
