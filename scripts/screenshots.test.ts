import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import {
  FEATURES,
  README_FEATURES,
  SCREENSHOT_DIR,
  type Feature,
} from '../website/src/data/features.ts';
import { SCREENSHOTS } from './lib/screenshot-specs.ts';

const screenshotDir = new URL(`../${SCREENSHOT_DIR}/`, import.meta.url);
const readme = new URL('../README.md', import.meta.url);

function screenshotUrl(file: string): URL {
  return new URL(file, screenshotDir);
}

/** Rows of the README Features table, excluding the header and separator. */
function readmeFeatureRows(): string[] {
  const text = readFileSync(readme, 'utf8');
  const section = text.split(/^## Features$/m)[1]?.split(/^## /m)[0] ?? '';
  return section
    .split('\n')
    .filter((line) => line.startsWith('|') && !/^\|\s*:?-{3,}/.test(line))
    .slice(1);
}

function featuresByFile(): Map<string, Feature> {
  const map = new Map<string, Feature>();
  for (const feature of FEATURES) {
    for (const screenshot of feature.screenshots) {
      map.set(screenshot.file, feature);
    }
  }
  return map;
}

describe('feature gallery manifest', () => {
  test('covers every feature advertised in the README', () => {
    const ids = new Set(FEATURES.map((feature) => feature.id));
    for (const id of README_FEATURES) {
      expect(ids.has(id), `missing README feature "${id}"`).toBe(true);
    }

    const rows = readmeFeatureRows();
    expect(rows.length, 'README gained a Features row; update README_FEATURES').toBe(
      README_FEATURES.length,
    );
  });

  test('gives every feature a value statement, a screenshot, and documentation', () => {
    for (const feature of FEATURES) {
      expect(feature.summary.trim().length).toBeGreaterThan(20);
      expect(feature.description.trim().length).toBeGreaterThan(40);
      expect(feature.screenshots.length).toBeGreaterThan(0);
      expect(feature.highlights.length).toBeGreaterThan(0);
      expect(feature.docs.length).toBeGreaterThan(0);

      for (const screenshot of feature.screenshots) {
        expect(screenshot.alt.trim().length, `${screenshot.file} has no alt text`).toBeGreaterThan(
          20,
        );
        expect(screenshot.file).toMatch(/^[a-z0-9-]+\.(png|svg)$/);
        expect(existsSync(screenshotUrl(screenshot.file)), `${screenshot.file} is missing`).toBe(
          true,
        );
      }
    }
  });

  test('keeps committed captures and the capture specification in sync', () => {
    const documented = featuresByFile();
    const captured = new Set(SCREENSHOTS.map((spec) => spec.file));

    for (const spec of SCREENSHOTS) {
      expect(spec.route.startsWith('/'), `${spec.file} needs an app route`).toBe(true);
      expect(spec.ready.trim().length, `${spec.file} needs a ready selector`).toBeGreaterThan(0);
      expect(documented.has(spec.file), `${spec.file} is not used by a feature`).toBe(true);
    }

    for (const [file, feature] of documented) {
      const screenshot = feature.screenshots.find((entry) => entry.file === file);
      if (screenshot?.kind === 'diagram') continue;
      expect(captured.has(file), `${file} has no capture specification`).toBe(true);
    }
  });

  test('uses stable, unique PNG captures', () => {
    const files = SCREENSHOTS.map((spec) => spec.file);
    expect(new Set(files).size).toBe(files.length);

    for (const file of files) {
      expect(file).toMatch(/^[a-z0-9-]+\.png$/);
      const bytes = readFileSync(screenshotUrl(file));
      expect(bytes.subarray(0, 8).toString('hex'), `${file} is not a PNG`).toBe('89504e470d0a1a0a');
    }
  });

  test('points every documentation link somewhere real', () => {
    for (const feature of FEATURES) {
      for (const doc of feature.docs) {
        if (/^https?:\/\//.test(doc.href)) {
          expect(doc.label.trim().length).toBeGreaterThan(0);
          continue;
        }
        expect(doc.href).not.toMatch(/^\.\.?\//);
        expect(doc.label.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
