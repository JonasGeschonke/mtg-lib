# Locations form a tree

Physical storage nests — a case holds binders, a binder holds pages — and scanning a container should report everything inside it. **Locations** therefore have one parent and may contain both **Card Copies** and child **Locations**; a **Deck** is a leaf. Consequences: resolving contents is recursive, and moving a **Location** moves its whole subtree.
