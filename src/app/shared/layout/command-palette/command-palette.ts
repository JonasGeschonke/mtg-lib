import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowRight,
  lucideHandshake,
  lucideLayers,
  lucideLayoutDashboard,
  lucideLibrary,
  lucideMapPin,
  lucideSearch,
  lucideUpload,
  lucideUsers,
} from '@ng-icons/lucide';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { AuthService } from '../../../core/auth/auth.service';
import {
  CatalogPaletteResult,
  CatalogSearchService,
} from '../../../core/catalog/catalog-search.service';
import { DeckService, DeckSummary } from '../../../core/decks/deck.service';
import { LocationNode, LocationService } from '../../../core/locations/location.service';
import { NAV_ITEMS } from '../nav-items';

type PaletteKind = 'action' | 'card' | 'copy' | 'deck' | 'location';

interface PaletteItem {
  readonly key: string;
  readonly kind: PaletteKind;
  readonly label: string;
  readonly description: string | null;
  readonly icon: string;
  readonly path: string;
}

interface PaletteEntry extends PaletteItem {
  readonly index: number;
}

interface PaletteSection {
  readonly title: string;
  readonly entries: PaletteEntry[];
}

const EMPTY_HITS: CatalogPaletteResult = { cards: [], copies: [] };
const EMPTY_SECTION_LIMIT = 5;
const QUERY_SECTION_LIMIT = 8;

/**
 * Global command palette. It searches the browser catalog index for Cards and Card Copies,
 * lists Decks and Locations from the app services, and offers the main navigation actions.
 * Nothing here calls live Scryfall search.
 */
@Component({
  selector: 'app-command-palette',
  imports: [NgIcon, HlmDialogImports],
  providers: [
    provideIcons({
      lucideArrowRight,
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
  templateUrl: './command-palette.html',
})
export class CommandPalette {
  private readonly _router = inject(Router);
  private readonly _auth = inject(AuthService);
  private readonly _catalog = inject(CatalogSearchService);
  private readonly _deckService = inject(DeckService);
  private readonly _locationService = inject(LocationService);

  private readonly _dialog = viewChild.required<HlmDialog>('palette');
  private readonly _input = viewChild<ElementRef<HTMLInputElement>>('paletteInput');

  readonly query = signal('');
  readonly activeIndex = signal(0);
  readonly loading = signal(false);
  readonly preparing = this._catalog.preparing;
  readonly preparedCards = this._catalog.preparedCards;

  private readonly _hits = signal<CatalogPaletteResult>(EMPTY_HITS);
  private readonly _hitsQuery = signal('');
  private readonly _decks = signal<DeckSummary[]>([]);
  private readonly _locations = signal<LocationNode[]>([]);
  private _requestId = 0;
  private _sourcesRequestId = 0;

  readonly sections = computed<PaletteSection[]>(() => {
    const query = this.query().trim().toLowerCase();
    const hasQuery = query.length > 0;
    const limit = hasQuery ? QUERY_SECTION_LIMIT : EMPTY_SECTION_LIMIT;
    const raw: { title: string; items: PaletteItem[] }[] = [];

    if (hasQuery) {
      const hits = this._hitsQuery() === this.query().trim() ? this._hits() : EMPTY_HITS;

      raw.push({
        title: 'Cards',
        items: hits.cards.map((card) => ({
          key: `card:${card.id}`,
          kind: 'card',
          label: card.name,
          description: [card.typeLine, ownedLabel(card.ownedCopies)].filter(Boolean).join(' · '),
          icon: 'lucideSearch',
          path: `/search?q=${encodeURIComponent(card.name)}`,
        })),
      });

      raw.push({
        title: 'Card Copies',
        items: hits.copies.map((copy) => ({
          key: `copy:${copy.id}`,
          kind: 'copy',
          label: copy.cardName,
          description: [copy.locationName, copyAttributes(copy)].filter(Boolean).join(' · '),
          icon: 'lucideLibrary',
          path: `/collection/${copy.id}`,
        })),
      });
    }

    const decks = this._decks()
      .filter((deck) => deck.archivedAt === null && matchesText(deckKeywords(deck), query))
      .slice(0, limit)
      .map((deck) => ({
        key: `deck:${deck.id}`,
        kind: 'deck' as const,
        label: deck.name,
        description: [deck.formatName, cardCountLabel(deck.cardCount)].filter(Boolean).join(' · '),
        icon: 'lucideLayers',
        path: `/decks/${deck.id}`,
      }));

    const locationParents = new Map(this._locations().map((location) => [location.id, location]));
    const locations = this._locations()
      .filter((location) => !location.isDeck)
      .filter((location) => matchesText(locationKeywords(location, locationParents), query))
      .slice(0, limit)
      .map((location) => ({
        key: `location:${location.id}`,
        kind: 'location' as const,
        label: location.name,
        description: locationPath(location, locationParents),
        icon: 'lucideMapPin',
        path: `/locations/${location.id}`,
      }));

    const actions = NAV_ITEMS.filter(
      (item) => !item.administratorOnly || this._auth.isAdministrator(),
    )
      .filter((item) => matchesText(item.label.toLowerCase(), query))
      .slice(0, limit)
      .map((item) => ({
        key: `action:${item.path}`,
        kind: 'action' as const,
        label: item.label,
        description: 'Go to page',
        icon: item.icon,
        path: item.path,
      }));

    if (hasQuery) {
      raw.push({ title: 'Decks', items: decks });
      raw.push({ title: 'Locations', items: locations });
      raw.push({ title: 'Actions', items: actions });
    } else {
      raw.push({ title: 'Quick navigation', items: actions });
      raw.push({ title: 'Decks', items: decks });
      raw.push({ title: 'Locations', items: locations });
    }

    let index = 0;
    return raw
      .filter((section) => section.items.length > 0)
      .map((section) => ({
        title: section.title,
        entries: section.items.map((item) => ({ ...item, index: index++ })),
      }));
  });

  readonly entries = computed(() => this.sections().flatMap((section) => section.entries));

  readonly hasVisibleEntries = computed(() => !this.loading() && this.entries().length > 0);

  readonly activeEntry = computed<PaletteEntry | null>(() => {
    if (!this.hasVisibleEntries()) return null;
    return this.entries()[this.activeIndex()] ?? this.entries()[0] ?? null;
  });

  readonly activeEntryId = computed(() => {
    const entry = this.activeEntry();
    return entry === null ? null : `palette-item-${entry.index}`;
  });

  optionClass(active: boolean): string {
    const base =
      'flex w-full items-center gap-3 rounded-md px-3 py-2 text-start transition-colors outline-none';
    return active
      ? `${base} bg-muted text-foreground`
      : `${base} text-foreground hover:bg-muted/60`;
  }

  activate(index: number): void {
    this.setActive(index);
  }

  open(initialQuery = ''): void {
    // The global ⌘K/Ctrl+K shortcut also fires while the palette is open. Reopening
    // would reset the query, so only focus the input in that case.
    if (this._dialog().stateComputed() === 'open') {
      this.focusInput(false);
      return;
    }

    this.query.set(initialQuery);
    this.activeIndex.set(0);
    this._dialog().open();
    void this.loadSources();

    if (initialQuery.trim().length > 0) {
      void this.refreshHits(initialQuery);
    }
  }

  onDialogState(state: string): void {
    if (state !== 'open') return;

    // The dialog focuses its first tabbable, but the palette input should always win.
    setTimeout(() => this.focusInput(true));
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.activeIndex.set(0);
    void this.refreshHits(value);
  }

  onKeydown(event: KeyboardEvent): void {
    const entries = this.entries();

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.moveActive(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.moveActive(-1);
        break;
      case 'Home':
        event.preventDefault();
        this.setActive(0);
        break;
      case 'End':
        event.preventDefault();
        this.setActive(entries.length - 1);
        break;
      case 'Enter':
        event.preventDefault();
        if (this.hasVisibleEntries()) {
          this.selectActive();
        }
        break;
      case 'Escape':
        event.preventDefault();
        this._dialog().close();
        break;
      default:
        break;
    }
  }

  select(entry: PaletteEntry): void {
    this._dialog().close();
    void this._router.navigateByUrl(entry.path);
  }

  private selectActive(): void {
    const entry = this.activeEntry();
    if (entry !== null) {
      this.select(entry);
    }
  }

  private moveActive(delta: number): void {
    const count = this.entries().length;
    if (count === 0) return;

    const next = (this.activeIndex() + delta + count) % count;
    this.setActive(next);
  }

  private setActive(index: number): void {
    this.activeIndex.set(index);
    setTimeout(() => {
      document.getElementById(`palette-item-${index}`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  private focusInput(select: boolean): void {
    const input = this._input()?.nativeElement;
    input?.focus();
    if (select) {
      input?.select();
    }
  }

  private async refreshHits(query: string): Promise<void> {
    const trimmed = query.trim();
    const requestId = ++this._requestId;

    if (trimmed.length === 0) {
      this._hits.set(EMPTY_HITS);
      this._hitsQuery.set('');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    try {
      const hits = await this._catalog.searchPalette(trimmed);
      if (requestId !== this._requestId) return;
      this._hits.set(hits);
      this._hitsQuery.set(trimmed);
    } catch {
      if (requestId !== this._requestId) return;
      this._hits.set(EMPTY_HITS);
      this._hitsQuery.set(trimmed);
    } finally {
      if (requestId === this._requestId) {
        this.loading.set(false);
      }
    }
  }

  private async loadSources(): Promise<void> {
    const requestId = ++this._sourcesRequestId;

    const [decks, locations] = await Promise.allSettled([
      this._deckService.listDecks(),
      this._locationService.listLocations(),
    ]);

    if (requestId !== this._sourcesRequestId) return;

    // Keep whatever was loaded before when a later refresh fails, and retry on
    // the next open instead of leaving the sections permanently empty.
    if (decks.status === 'fulfilled') {
      this._decks.set(decks.value);
    }
    if (locations.status === 'fulfilled') {
      this._locations.set(locations.value);
    }
  }
}

function matchesText(text: string, query: string): boolean {
  if (query.length === 0) return true;
  return text.includes(query);
}

function ownedLabel(count: number): string | null {
  if (count === 0) return 'Not in your Collection';
  return `Owned ×${count}`;
}

function cardCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'card' : 'cards'}`;
}

function copyAttributes(copy: {
  readonly finish: string | null;
  readonly condition: string | null;
  readonly language: string | null;
  readonly proxy: boolean;
}): string | null {
  if (copy.proxy) return 'Proxy';
  return [copy.finish, copy.condition, copy.language].filter(Boolean).join(' · ') || null;
}

function deckKeywords(deck: DeckSummary): string {
  return [deck.name, deck.formatName, ...deck.commanderNames].join(' ').toLowerCase();
}

function locationKeywords(
  location: LocationNode,
  parents: ReadonlyMap<string, LocationNode>,
): string {
  return `${location.name} ${locationPath(location, parents)}`.toLowerCase();
}

function locationPath(
  location: LocationNode,
  parents: ReadonlyMap<string, LocationNode>,
): string | null {
  const names: string[] = [];
  const seen = new Set<string>();
  let current: LocationNode | undefined = location;

  while (current !== undefined && !seen.has(current.id)) {
    seen.add(current.id);
    names.unshift(current.name);
    current = current.parentId === null ? undefined : parents.get(current.parentId);
  }

  return names.length > 1 ? names.slice(0, -1).join(' / ') : null;
}
