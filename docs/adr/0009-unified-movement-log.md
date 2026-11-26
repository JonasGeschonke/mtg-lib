# Every location and custody change is a Movement

"Where has this card been?" is a core question, and storing only a copy's current **Location** cannot answer it. A single append-only **Movement** log records every location change and every custody change, with timestamp, actor, and optional note. Consequences: each state change and its **Movement** must be written transactionally, and the log grows indefinitely, so it will eventually need pagination and retention rules.
