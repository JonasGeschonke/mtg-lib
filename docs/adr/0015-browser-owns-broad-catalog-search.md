# The browser owns broad catalog search

Self-hosted instances run on modest hardware, while each user's device has spare CPU. A server-side
search that aggregates the whole 118k-Card mirror on every request makes a simple name search wait
behind broad searches and can hit the database's statement or gateway timeout. The app therefore
loads a compact local index once per browser session and applies text matching, filters, sorting,
facet counts, and pagination on the device. The database keeps the canonical rows and still serves
the display payload for the visible page through `search_catalog(filters)` with an `ids` list and
`includeFacets: false`; it no longer has to group the unfiltered catalog. Consequences: the first
Search visit in a session spends time building the index, the browser path must stay behaviourally
aligned with the SQL predicates, and the index is rebuilt when Card Copies or the catalog change.
