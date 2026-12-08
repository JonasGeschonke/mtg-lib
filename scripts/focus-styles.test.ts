import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');

function filesUnder(relativeDir: string): string[] {
  const absolute = join(root, relativeDir);
  return readdirSync(absolute).flatMap((entry) => {
    const path = join(absolute, entry);
    return statSync(path).isDirectory()
      ? filesUnder(join(relativeDir, entry))
      : /\.(ts|html)$/.test(entry)
        ? [path]
        : [];
  });
}

function read(relativePath: string): string {
  return readFileSync(join(root, relativePath), 'utf8');
}

const sourceFiles = [...filesUnder('libs/ui'), ...filesUnder('src/app')];

const sharedControls = [
  'libs/ui/badge/src/lib/hlm-badge.ts',
  'libs/ui/button/src/lib/hlm-button.ts',
  'libs/ui/checkbox/src/lib/hlm-checkbox.ts',
  'libs/ui/input/src/lib/hlm-input.ts',
  'libs/ui/select/src/lib/hlm-select-trigger.ts',
  'libs/ui/textarea/src/lib/hlm-textarea.ts',
];

describe('focus indicators', () => {
  test('focus rings are fully opaque, not mixed with transparency', () => {
    const offenders = sourceFiles.filter((file) =>
      /(?:focus-visible|aria-invalid|data-\[matches-spartan-invalid=true\]):ring-(?:ring|destructive)\/\d+/.test(
        readFileSync(file, 'utf8'),
      ),
    );

    expect(offenders).toEqual([]);
  });

  test.each(sharedControls)('%s keeps a focus-visible ring', (file) => {
    expect(read(file)).toContain('focus-visible:ring-ring');
  });

  test('navigation and logo links use the sidebar focus ring', () => {
    expect(read('src/app/shared/layout/nav-links/nav-links.ts')).toContain(
      'focus-visible:ring-sidebar-ring',
    );
    expect(read('src/app/shared/layout/app-shell/app-shell.html')).toContain(
      'focus-visible:ring-sidebar-ring',
    );
  });

  test('native form controls get a base focus ring', () => {
    const css = read('src/styles.css');
    expect(css).toContain("input:not([type='checkbox'])");
    expect(css).toContain('select,');
    expect(css).toContain('textarea {');
    expect(css).toContain('focus-visible:ring-3');
  });
});
