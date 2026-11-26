# A Deck is a Location, with planned and assigned slots

Decks must support theorycrafting before the physical cards are assembled, while every **Card Copy** still needs exactly one unambiguous physical location. A **Deck** is therefore a **Location** subtype, and a **Deck Slot** may exist unassigned as a plan or be assigned to a specific **Card Copy**. Consequences: one copy cannot be in two decks at once, and any view of a deck must distinguish planned cards from physically present cards.
