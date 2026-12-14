import { describe, expect, test } from 'bun:test';

import {
  buildGeneratedDocs,
  extractTitle,
  type DocInput,
  renderGeneratedDoc,
} from './docs-site.ts';

const deployment: DocInput = {
  path: 'docs/deployment.md',
  slug: 'deployment',
  markdown: [
    '# Deployment',
    '',
    'See [Auth](auth.md#recovery-checklist).',
    '',
    '## Smoke test',
    '',
    '```md',
    '[not a link](missing.md)',
    '```',
    '',
    'Inline `[also not a link](missing.md)` stays put.',
    '',
  ].join('\n'),
};

const auth: DocInput = {
  path: 'docs/auth.md',
  slug: 'auth',
  markdown: '# Accounts and authentication\n\n## Recovery checklist\n\nText.\n',
};

const glossary: DocInput = {
  path: 'GLOSSARY.md',
  slug: 'glossary',
  markdown: '# Glossary\n\nCanonical domain language.\n',
};

const docs = [deployment, auth, glossary];

describe('docs site generation', () => {
  test('derives the title from the first H1 and removes it from the body', () => {
    const { title, body } = extractTitle('# A title\n\nBody text.\n');

    expect(title).toBe('A title');
    expect(body).toBe('Body text.\n');
  });

  test('rewrites cross-document .md links to site routes and keeps anchors', () => {
    const generated = buildGeneratedDocs(docs);
    const page = generated.find((doc) => doc.slug === 'deployment');

    expect(page?.title).toBe('Deployment');
    expect(page?.body).toContain('[Auth](../auth/#recovery-checklist)');
    expect(page?.body).toContain('## Smoke test');
  });

  test('leaves links inside fenced and inline code alone', () => {
    const generated = buildGeneratedDocs(docs);
    const page = generated.find((doc) => doc.slug === 'deployment');

    expect(page?.body).toContain('[not a link](missing.md)');
    expect(page?.body).toContain('Inline `[also not a link](missing.md)` stays put.');
  });

  test('appends a glossary link to guides', () => {
    const generated = buildGeneratedDocs(docs);
    const page = generated.find((doc) => doc.slug === 'deployment');

    expect(page?.body).toContain('## Reference');
    expect(page?.body).toContain('- [Glossary](../glossary/)');
  });

  test('does not append a reference section to the glossary', () => {
    const generated = buildGeneratedDocs(docs);

    expect(generated.find((doc) => doc.slug === 'glossary')?.body).not.toContain('## Reference');
  });

  test('rejects a link to a missing document', () => {
    expect(() =>
      buildGeneratedDocs([
        {
          path: 'docs/deployment.md',
          slug: 'deployment',
          markdown: '# Deployment\n\nSee [Missing](missing.md).\n',
        },
      ]),
    ).toThrow(/broken link "missing\.md"/);
  });

  test('rejects a link to a missing anchor', () => {
    expect(() =>
      buildGeneratedDocs([
        { path: 'docs/a.md', slug: 'a', markdown: '# A\n\nSee [B](b.md#nope).\n' },
        { path: 'docs/b.md', slug: 'b', markdown: '# B\n\n## Real heading\n' },
      ]),
    ).toThrow(/missing anchor "#nope" in docs\/b\.md/);
  });

  test('rejects a broken same-page anchor', () => {
    expect(() =>
      buildGeneratedDocs([
        { path: 'docs/a.md', slug: 'a', markdown: '# A\n\nSee [nope](#missing).\n' },
      ]),
    ).toThrow(/missing anchor "#missing" in docs\/a\.md/);
  });

  test('names the source file when the H1 is missing', () => {
    expect(() =>
      buildGeneratedDocs([{ path: 'docs/no-title.md', slug: 'no-title', markdown: 'Body.\n' }]),
    ).toThrow(/docs\/no-title\.md has no H1 title/);
  });

  test('renders frontmatter with an edit URL for the source file', () => {
    const page = buildGeneratedDocs(docs).find((doc) => doc.slug === 'deployment');

    expect(page).toBeDefined();
    expect(renderGeneratedDoc(page!)).toContain(
      'editUrl: "https://github.com/JonasGeschonke/mtg-lib/edit/main/docs/deployment.md"',
    );
  });
});
