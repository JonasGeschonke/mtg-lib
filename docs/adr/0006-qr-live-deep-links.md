# QR labels encode opaque live deep links

A QR label must stay correct as contents change and must not leak card lists or personal data. Each label encodes an absolute URL containing only an opaque **Location** ID; resolution requires authentication and returns live contents. Labels are generated for containers (**Locations** and **Decks**), not individual cards, and are exported as SVG/PDF sheets rather than sent to a printer directly. Consequences: labels are physical artifacts tied to a stable base URL, so changing the hostname or URL scheme forces reprinting.
