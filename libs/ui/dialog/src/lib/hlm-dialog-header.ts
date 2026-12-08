import { Directive } from '@angular/core';
import { classes } from '@spartan-ng/helm/utils';

@Directive({
  selector: '[hlmDialogHeader],hlm-dialog-header',
  exportAs: 'hlmDialogHeader',
  host: { 'data-slot': 'dialog-header' },
})
export class HlmDialogHeader {
  constructor() {
    // Reserve room for the absolutely positioned close button so titles never run under it.
    classes(() => 'gap-2 flex flex-col pe-10');
  }
}
