import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export type SidebarState = 'expanded' | 'collapsed';

/** Where the desktop sidebar choice is remembered between visits. */
export const SIDEBAR_STORAGE_KEY = 'mtg-lib.sidebar';

/**
 * Owns the desktop sidebar's collapsed/expanded state. The choice only affects
 * the large breakpoint; the mobile drawer always shows full navigation labels.
 */
@Injectable({ providedIn: 'root' })
export class SidebarService {
  private readonly _document = inject(DOCUMENT);
  private readonly _collapsed = signal(this._storedState() === 'collapsed');

  readonly collapsed = this._collapsed.asReadonly();

  toggle(): void {
    this.setCollapsed(!this._collapsed());
  }

  setCollapsed(collapsed: boolean): void {
    this._writeStoredState(collapsed ? 'collapsed' : 'expanded');
    this._collapsed.set(collapsed);
  }

  private _storedState(): SidebarState | null {
    try {
      const stored = this._document.defaultView?.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      return stored === 'collapsed' || stored === 'expanded' ? stored : null;
    } catch {
      return null;
    }
  }

  private _writeStoredState(state: SidebarState): void {
    try {
      this._document.defaultView?.localStorage.setItem(SIDEBAR_STORAGE_KEY, state);
    } catch {
      // Storage can be unavailable (private mode, blocked cookies). The choice
      // still applies for this session; it just will not persist.
    }
  }
}
