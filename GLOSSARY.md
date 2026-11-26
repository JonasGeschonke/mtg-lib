# MTG Library

A self-hosted library for tracking physical Magic: The Gathering cards and building decks from them.

## Ownership and custody

**Instance**:
One self-hosted deployment of the app, shared by a trusted group of **Users**.
_Avoid_: tenant, server, library

**Administrator**:
A **User** who can create accounts and perform instance-level setup. Not a card **Owner**.
_Avoid_: admin, owner

**Collection**:
The **Card Copies** a **User** owns, regardless of where those copies currently are.
_Avoid_: library, inventory, pool

**Card Copy**:
One physical item in a **Collection**, owned by a **User**, representing a **Card** and usually a specific **Printing**, with a **Location** and **Custodian**.
_Avoid_: instance, item, inventory entry

**Owner**:
The **User** who owns a **Card Copy**. Ownership does not change through lending or deck use.
_Avoid_: holder

**Custodian**:
The **User** currently holding a **Card Copy**; may differ from its **Owner**.
_Avoid_: borrower, holder

**Custody**:
The state of a **Card Copy** being held by its **Custodian**.

**Loan**:
A recorded handover of one or more **Card Copies** by their **Owner** to another **User**, without changing ownership. Loans never chain: a copy must return to its **Owner** before it can be lent again.

**Movement**:
A recorded change to a **Card Copy**'s **Location** or **Custodian**, with a timestamp and the **User** who performed it.
_Avoid_: transfer, history entry

**Archive**:
The removal of a **Card Copy** or **Deck** from active use while keeping its record and history. Archived items can be restored.
_Avoid_: delete

## Card identity

**Card**:
A Magic card as a game object, independent of any particular **Printing**.
_Avoid_: oracle card, card identity

**Printing**:
A specific release of a **Card** in a set and language, with a collector number.
_Avoid_: version, variant

**Finish**:
The physical treatment of a **Card Copy**: nonfoil, foil, or etched.
_Avoid_: foil (as a boolean)

**Condition**:
The physical wear of a **Card Copy**, graded NM, LP, MP, HP, or DMG.

**Proxy**:
A **Card Copy** that represents a **Card**, and optionally a **Printing**, without being a genuine copy of it. Finish and Condition do not apply.
_Avoid_: fake, stand-in

## Places and decks

**Location**:
A physical place that holds **Card Copies**, such as a binder, box, case, shelf, or assembled **Deck**. **Locations** form a tree: one **Location** may contain **Card Copies** and child **Locations**, and a **Deck** is a leaf.
_Avoid_: library, storage

**Location Type**:
An optional classification of a **Location**, such as case, binder, box, deck, or other.

**QR Label**:
A printed QR code attached to a **Location** that resolves to that **Location**'s live contents.
_Avoid_: barcode, sticker

**Deck**:
A named list of **Cards** that is also a **Location** once assembled.
_Avoid_: list, build

**Format**:
The ruleset a **Deck** is built for, such as Commander.
_Avoid_: game type, mode

**Commander**:
A **Card** designated as the leader of a Commander **Deck**; it determines the deck's color identity. A deck may have two commanders through Partner or a Background pairing.

**Deck Slot**:
An entry in a **Deck** for one **Card**; it is either planned, with no **Card Copy** assigned, or assigned to a specific **Card Copy**.

## Importing

**Import Batch**:
One reviewed upload of a collection file that creates **Card Copies** and can be retried without duplicating them.
_Avoid_: upload, job
