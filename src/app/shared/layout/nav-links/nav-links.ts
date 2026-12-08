import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideHandshake,
  lucideLayers,
  lucideLayoutDashboard,
  lucideLibrary,
  lucideMapPin,
  lucideSearch,
  lucideUpload,
  lucideUsers,
} from '@ng-icons/lucide';
import { AuthService } from '../../../core/auth/auth.service';
import { NAV_ITEMS } from '../nav-items';

/**
 * Main navigation shared by the desktop sidebar and the mobile sheet.
 * Emits `navigate` so the mobile sheet can close after a link is chosen.
 * When `collapsed`, it renders an icon rail; each link keeps its accessible
 * name through a screen-reader-only label and shows the label as a tooltip.
 */
@Component({
  selector: 'app-nav-links',
  imports: [RouterLink, RouterLinkActive, NgIcon],
  providers: [
    provideIcons({
      lucideHandshake,
      lucideLayers,
      lucideLayoutDashboard,
      lucideLibrary,
      lucideMapPin,
      lucideSearch,
      lucideUpload,
      lucideUsers,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="grid gap-1" aria-label="Main">
      @for (item of items(); track item.path) {
        <a
          [routerLink]="item.path"
          routerLinkActive="bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary! hover:text-sidebar-primary-foreground!"
          ariaCurrentWhenActive="page"
          [class.justify-center]="collapsed()"
          [class.px-2]="!collapsed()"
          [attr.title]="collapsed() ? item.label : null"
          class="flex items-center gap-3 rounded-md py-2 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring pointer-coarse:min-h-11"
          (click)="navigate.emit()"
        >
          <ng-icon [name]="item.icon" class="text-base" />
          <span [class.sr-only]="collapsed()">{{ item.label }}</span>
        </a>
      }
    </nav>
  `,
})
export class NavLinks {
  private readonly _auth = inject(AuthService);

  readonly collapsed = input(false);

  readonly items = computed(() =>
    NAV_ITEMS.filter((item) => !item.administratorOnly || this._auth.isAdministrator()),
  );
  readonly navigate = output<void>();
}
