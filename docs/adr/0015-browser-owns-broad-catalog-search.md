# The browser owns broad catalog search

Self-hosted instances run on modest hardware, while each user's device has spare CPU. A server-side
search that aggregates the whole 118k-Card mirror on every request makes a simple name search wait
behind broad searches and can hit the database's statement or gateway timeout. The app therefore
loads a compact local index and applies text matching, filters, sorting, facet counts, and
pagination on the device. The catalog half is kept in IndexedDB and the origin asks for persistent
storage (`navigator.storage.persist()`), so browser restarts and ordinary cache eviction do not
force a full reload; the cache is keyed by the last successful catalog sync. The database keeps the
canonical rows and still serves the display payload for the visible page through
`search_catalog(filters)` with an `ids` list and `includeFacets: false`; it no longer has to group the
unfiltered catalog. Consequences: the first Search visit without a warm cache spends time building
the index, the browser path must stay behaviourally aligned with the SQL predicates, Card Copies and
Locations are refreshed each session, and the persisted catalog is replaced after the next sync.
