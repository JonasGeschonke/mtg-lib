# Shared surface and section-heading treatments

Feature screens repeatedly rebuilt the same two visual treatments by hand: a bordered card-like
container (`rounded-xl border border-border bg-card`) and a small muted section heading
(`text-sm font-medium text-muted-foreground`). The copies drifted in padding, borders, and heading
level, so the same kind of section looked different from page to page. The app now exposes two
global component classes in `src/styles.css` and feature screens adopt them instead of repeating the
utilities.

## Decision

- **Container**: use `.surface-panel` for informational containers, filters, list wrappers, and
  section shells. Add padding, a header, or a hover state on the element as needed, but keep the
  surface itself (`rounded-xl border border-border bg-card`) from `.surface-panel`.
- **Section heading**: use `.section-heading` for the small muted label above or inside a panel
  when the heading is not part of the page outline. Headings that belong in the document outline
  (for example an empty state or a panel's main title) stay real `h2`/`h3` elements and keep the
  heading treatment appropriate to their level.
- **`hlmCard`**: keep using the Spartan card directives where the card's header/content/footer
  slots are actually needed (sign-in, dashboard stat tiles). They are a different, ring-based
  treatment and are not an alternative to `.surface-panel` for ordinary feature sections.

## Consequences

- New feature screens have one obvious class to reach for instead of copying utility strings.
- Existing hand-built panels can move to `.surface-panel` incrementally; both render the same
  surface, so the migration is visual-neutral.
- The heading level remains an accessibility decision, not a styling decision. `section-heading`
  styles a label; it does not replace a semantic heading element.
