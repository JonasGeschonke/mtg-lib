# Track individual Card Copies, not quantities

A collection app that answers "where is this card?", supports lending, and reconciles decks against QR labels cannot work from quantity rows alone: quantity rows cannot say which copy is in a deck, lent out, or missing. Every physical card is therefore a **Card Copy** with its own ID; quantities are only a display aggregation. Consequences: a 100-card deck is 100 records, bulk import must materialize copies, and the UI must support assigning specific copies to deck slots.
