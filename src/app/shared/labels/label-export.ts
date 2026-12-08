import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import {
  DEFAULT_LABEL_SIZE_ID,
  LABEL_SIZES,
  LabelSizeId,
  LabelTarget,
  buildLocationLabel,
  labelSize,
  shortLocationId,
} from '../../core/labels/label';
import {
  LABEL_PAGE_SIZES,
  LabelPageSizeId,
  buildLabelPdf,
  buildLabelSvg,
} from '../../core/labels/label-export';
import { AppConfigService } from '../../core/runtime-config/app-config.service';

/**
 * Reusable QR Label preview and download panel.
 *
 * The current runtime base URL is read on every render, so a freshly generated label follows a
 * base-URL change while an already printed label keeps its original URL (ADR 0006).
 */
@Component({
  selector: 'app-label-export',
  imports: [HlmButtonImports, HlmLabelImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <div class="flex flex-wrap items-end gap-3">
        <div class="space-y-2">
          <label hlmLabel for="label-size">Label size</label>
          <select
            id="label-size"
            class="h-9 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs"
            [value]="sizeId()"
            (change)="setSize($any($event.target).value)"
          >
            @for (size of sizes; track size.id) {
              <option [value]="size.id">{{ size.label }}</option>
            }
          </select>
        </div>

        <div class="space-y-2">
          <label hlmLabel for="label-sheet-size">Sheet size</label>
          <select
            id="label-sheet-size"
            class="h-9 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs"
            [value]="pageSizeId()"
            (change)="setPageSize($any($event.target).value)"
          >
            @for (pageSize of pageSizes; track pageSize.id) {
              <option [value]="pageSize.id">{{ pageSize.label }}</option>
            }
          </select>
        </div>

        <div class="space-y-1">
          <p class="text-sm font-medium">
            {{ selectedLabels().length }}
            {{ selectedLabels().length === 1 ? 'label' : 'labels' }}
          </p>
          <p class="text-xs text-muted-foreground">
            Links to {{ baseUrl() ?? 'the configured public base URL' }}/l/…
          </p>
        </div>
      </div>

      @if (allowSelection() && targets().length > 1) {
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <button hlmBtn variant="outline" size="sm" type="button" (click)="selectAll()">
              Select all
            </button>
            <button hlmBtn variant="outline" size="sm" type="button" (click)="selectNone()">
              Select none
            </button>
          </div>
          <ul class="max-h-44 overflow-y-auto rounded-md border border-border text-sm">
            @for (target of targets(); track target.id) {
              <li class="border-b border-border last:border-b-0">
                <label class="flex min-w-0 cursor-pointer items-center gap-2 px-3 py-2">
                  <input
                    class="shrink-0"
                    type="checkbox"
                    [checked]="isSelected(target.id)"
                    (change)="toggle(target.id)"
                  />
                  <span class="min-w-0 flex-1 truncate font-medium">{{ target.name }}</span>
                  <span class="shrink-0 font-mono text-xs text-muted-foreground">
                    {{ shortIdFor(target.id) }}
                  </span>
                </label>
              </li>
            }
          </ul>
        </div>
      }

      @if (selectedLabels().length === 0) {
        <p class="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
          {{ selectionMessage() }}
        </p>
      } @else {
        <div class="max-h-80 overflow-auto rounded-md border border-border bg-white p-3">
          <img class="h-auto w-full" [src]="previewUrl()" alt="QR Label preview" />
        </div>
        @if (selectedLabels().length > previewLimit) {
          <p class="text-xs text-muted-foreground">
            Preview shows the first {{ previewLimit }} labels. The downloads include all
            {{ selectedLabels().length }}.
          </p>
        }
      }

      <div class="flex flex-wrap gap-2">
        <button
          hlmBtn
          type="button"
          [disabled]="selectedLabels().length === 0"
          (click)="downloadSvg()"
        >
          Download SVG
        </button>
        <button
          hlmBtn
          type="button"
          [disabled]="selectedLabels().length === 0"
          (click)="downloadPdf()"
        >
          Download PDF
        </button>
      </div>

      <p class="text-xs text-muted-foreground">
        Labels contain only the Location link, its name, and a short ID. They never include card or
        User data.
      </p>
    </div>
  `,
})
export class LabelExportPanel {
  readonly targets = input.required<readonly LabelTarget[]>();
  readonly allowSelection = input(false);

  private readonly _config = inject(AppConfigService);
  private readonly _deselected = signal<ReadonlySet<string>>(new Set());

  readonly sizes = LABEL_SIZES;
  readonly pageSizes = LABEL_PAGE_SIZES;
  readonly previewLimit = 12;
  readonly sizeId = signal<LabelSizeId>(DEFAULT_LABEL_SIZE_ID);
  readonly pageSizeId = signal<LabelPageSizeId>('a4');
  readonly baseUrl = computed(() => this._config.config()?.publicBaseUrl ?? null);

  readonly selectedLabels = computed(() => {
    const baseUrl = this.baseUrl();
    if (baseUrl === null) return [];

    const deselected = this._deselected();
    return this.targets()
      .filter((target) => !deselected.has(target.id))
      .map((target) => buildLocationLabel(target, baseUrl));
  });

  readonly selectionMessage = computed(() => {
    if (this.baseUrl() === null) {
      return 'A public base URL is required before QR Labels can be generated.';
    }
    if (this.targets().length === 0) {
      return 'There are no Locations or Decks to label yet.';
    }
    return 'Select at least one Location or Deck to generate a label.';
  });

  readonly previewUrl = computed(() => {
    const labels = this.selectedLabels().slice(0, this.previewLimit);
    const svg = buildLabelSvg(labels, labelSize(this.sizeId()), this.pageSizeId());
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });

  setSize(value: string): void {
    const size = LABEL_SIZES.find((candidate) => candidate.id === value);
    if (size) this.sizeId.set(size.id);
  }

  setPageSize(value: string): void {
    const pageSize = LABEL_PAGE_SIZES.find((candidate) => candidate.id === value);
    if (pageSize) this.pageSizeId.set(pageSize.id);
  }

  isSelected(id: string): boolean {
    return !this._deselected().has(id);
  }

  toggle(id: string): void {
    const next = new Set(this._deselected());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this._deselected.set(next);
  }

  selectAll(): void {
    this._deselected.set(new Set());
  }

  selectNone(): void {
    this._deselected.set(new Set(this.targets().map((target) => target.id)));
  }

  shortIdFor(id: string): string {
    return shortLocationId(id);
  }

  downloadSvg(): void {
    const labels = this.selectedLabels();
    if (labels.length === 0) return;

    const svg = buildLabelSvg(labels, labelSize(this.sizeId()), this.pageSizeId());
    this.download(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'svg');
  }

  downloadPdf(): void {
    const labels = this.selectedLabels();
    if (labels.length === 0) return;

    const pdf = buildLabelPdf(labels, labelSize(this.sizeId()), this.pageSizeId());
    this.download(new Blob([pdf.slice().buffer], { type: 'application/pdf' }), 'pdf');
  }

  private download(blob: Blob, extension: 'svg' | 'pdf'): void {
    const labels = this.selectedLabels();
    const name =
      labels.length === 1 ? slug(labels[0].name) || 'location' : `${labels.length}-locations`;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `mtg-lib-label-${name}-${this.sizeId()}.${extension}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
