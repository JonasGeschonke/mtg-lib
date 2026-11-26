import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLayers, lucideLayoutDashboard, lucideLibrary, lucideMapPin } from '@ng-icons/lucide';
import { NAV_ITEMS } from '../nav-items';

/**
 * Main navigation shared by the desktop sidebar and the mobile sheet.
 * Emits `navigate` so the mobile sheet can close after a link is chosen.
 */
@Component({
  selector: 'app-nav-links',
  imports: [RouterLink, RouterLinkActive, NgIcon],
  providers: [provideIcons({ lucideLayers, lucideLayoutDashboard, lucideLibrary, lucideMapPin })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="grid gap-1" aria-label="Main">
      @for (item of items; track item.path) {
        <a
          [routerLink]="item.path"
          routerLinkActive="bg-sidebar-accent text-sidebar-accent-foreground"
          class="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          (click)="navigate.emit()"
        >
          <ng-icon [name]="item.icon" class="text-base" />
          <span>{{ item.label }}</span>
        </a>
      }
    </nav>
  `,
})
export class NavLinks {
  readonly items = NAV_ITEMS;
  readonly navigate = output<void>();
}
