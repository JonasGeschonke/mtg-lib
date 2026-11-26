# Mirror the Scryfall catalog into Postgres

Scryfall's search endpoints allow only 2 requests per second and throttle aggressively on 429, which cannot support local filtering, deck validation, or bulk import. The app therefore mirrors the `default_cards` bulk file into Postgres, refreshed daily, and fetches foreign-language printings on demand; live API calls are limited to autocomplete and first-seen printings. Card images are hotlinked from Scryfall's CDN rather than mirrored. Consequences: deployment includes a sync job, and card data is only as fresh as the last successful sync.
