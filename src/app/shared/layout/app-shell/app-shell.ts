import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { toast } from '@spartan-ng/brain/sonner';
import {
  lucideChevronDown,
  lucideCircleUser,
  lucideCopy,
  lucideLibrary,
  lucideLogOut,
  lucideMenu,
  lucideMoon,
  lucidePanelLeftClose,
  lucidePanelLeftOpen,
  lucideSearch,
  lucideSettings,
  lucideSun,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmSheetImports } from '@spartan-ng/helm/sheet';
import { AuthService } from '../../../core/auth/auth.service';
import { SidebarService } from '../../../core/layout/sidebar.service';
import { AppConfigService } from '../../../core/runtime-config/app-config.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { CommandPalette } from '../command-palette/command-palette';
import { NavLinks } from '../nav-links/nav-links';

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    NgIcon,
    NavLinks,
    CommandPalette,
    HlmButtonImports,
    HlmDialogImports,
    HlmDropdownMenuImports,
    HlmSheetImports,
  ],
  providers: [
    provideIcons({
      lucideChevronDown,
      lucideCircleUser,
      lucideCopy,
      lucideLibrary,
      lucideLogOut,
      lucideMenu,
      lucideMoon,
      lucidePanelLeftClose,
      lucidePanelLeftOpen,
      lucideSearch,
      lucideSettings,
      lucideSun,
    }),
  ],
  host: {
    '(document:keydown)': 'onKeydown($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-shell.html',
})
export class AppShell {
  private readonly _auth = inject(AuthService);
  private readonly _router = inject(Router);
  private readonly _configService = inject(AppConfigService);

  readonly sidebar = inject(SidebarService);
  readonly sidebarToggleLabel = computed(() =>
    this.sidebar.collapsed() ? 'Expand sidebar' : 'Collapse sidebar',
  );
  readonly sidebarToggleIcon = computed(() =>
    this.sidebar.collapsed() ? 'lucidePanelLeftOpen' : 'lucidePanelLeftClose',
  );

  readonly theme = inject(ThemeService);
  readonly themeToggleLabel = computed(() =>
    this.theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme',
  );
  readonly themeToggleIcon = computed(() => (this.theme.isDark() ? 'lucideSun' : 'lucideMoon'));

  readonly userEmail = computed(() => this._auth.user()?.email ?? null);
  readonly accountLabel = computed(() => this.userEmail() ?? 'Signed in');
  readonly config = this._configService.config;

  private readonly _configDialog = viewChild.required<HlmDialog>('configDialog');
  private readonly _palette = viewChild.required<CommandPalette>('palette');

  constructor() {
    // Session expiry or sign-out in another tab should not leave the shell
    // visible with a stale signed-in state.
    effect(() => {
      if (this._auth.initialized() && !this._auth.isSignedIn()) {
        void this._router.navigate(['/sign-in']);
      }
    });
  }

  openConfigDialog(): void {
    this._configDialog().open();
  }

  openPalette(): void {
    this._palette().open();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) {
      return;
    }

    event.preventDefault();
    this.openPalette();
  }

  async copyConfigSummary(): Promise<void> {
    const config = this.config();

    if (!config) {
      return;
    }

    const summary = [
      `Supabase URL: ${config.supabaseUrl}`,
      `Public base URL: ${config.publicBaseUrl}`,
      'Anon key: configured',
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      toast.success('Runtime configuration copied.');
    } catch {
      toast.error('Could not copy the configuration.');
    }
  }

  async signOut(): Promise<void> {
    try {
      await this._auth.signOut();
      await this._router.navigate(['/sign-in']);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sign out.');
    }
  }
}
