import {
  afterNextRender,
  Directive,
  ElementRef,
  HostListener,
  inject,
  signal,
} from '@angular/core';

/**
 * Clamps long text to two lines and only offers an expand toggle when the text actually overflows.
 * Before the first measurement (including layout-less test environments) the toggle is available.
 */
@Directive({
  selector: '[appClampText]',
  exportAs: 'appClampText',
  host: {
    '[class.line-clamp-2]': '!expanded()',
  },
})
export class ClampText {
  readonly expanded = signal(false);
  readonly overflowing = signal(true);

  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => this.measure());
  }

  toggle(): void {
    this.expanded.update((expanded) => !expanded);
  }

  @HostListener('window:resize')
  measure(): void {
    if (this.expanded()) return;

    const element = this._element.nativeElement;
    // clientHeight is 0 when no layout is available (for example in tests); keep the toggle then.
    this.overflowing.set(element.clientHeight === 0 || element.scrollHeight > element.clientHeight);
  }
}
