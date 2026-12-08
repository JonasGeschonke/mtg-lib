# Error presentation

Every failure is shown one way, so it is announced to screen readers and visible where the User
is looking. Do not hand-roll destructive paragraphs or alert boxes; use the shared primitives.

## Inline errors

Use `InlineError` (`src/app/shared/ui/inline-error/inline-error.ts`) for a failure caused by an
action: a failed save, a rejected import, a password reset that did not go through.

```html
@if (formError(); as message) {
<app-inline-error title="Location not saved" [message]="message" />
}
```

- The title names the failed action; the message repeats the error from the service.
- It renders the standard destructive Alert with an icon and title, so it is announced through
  `role="alert"`.
- When it appears inside a scrollable dialog body it scrolls itself into view. Keep it near the
  top of that body. If an error must stay visible while the body scrolls, put it in the fixed
  dialog footer instead.

Use `ErrorState` (`app-error-state`) for a page that could not load and offers a retry. It is the
same announced alert treatment with a retry action.

## Field errors

Invalid fields explain themselves. The error text carries an `id`; the control references it with
`aria-describedby` and sets `aria-invalid` while the error is shown.

```html
<input
  hlmInput
  id="deck-name"
  formControlName="name"
  [attr.aria-invalid]="form.controls.name.touched && form.controls.name.invalid"
  [attr.aria-describedby]="
    form.controls.name.touched && form.controls.name.invalid ? 'deck-name-error' : null
  "
/>
@if (form.controls.name.touched && form.controls.name.invalid) {
<app-field-error id="deck-name-error" message="A Deck needs a name." />
}
```

- Render the error only while the field is invalid (and touched), and only then set
  `aria-describedby`; do not leave a dangling id reference.
- Keep the id unique within the page. Prefix it with the control's own id.
- `FieldError` (`src/app/shared/ui/field-error/field-error.ts`) supplies the destructive
  `text-xs` styling. Field errors are read through the control's description, so they have no
  live-region role of their own.
- A select with no valid options (for example, archiving a Deck with nowhere to move its copies)
  is also a field error: mark it invalid and describe it the same way.
