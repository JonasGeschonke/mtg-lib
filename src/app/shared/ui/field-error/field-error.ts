import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Error text for a single form control. The `id` it renders is the value the control references
 * through `aria-describedby`; pair the control with `aria-invalid` while the error is shown.
 */
@Component({
  selector: 'app-field-error',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p [id]="id()" class="text-xs text-destructive">{{ message() }}</p>`,
})
export class FieldError {
  readonly id = input.required<string>();
  readonly message = input.required<string>();
}
