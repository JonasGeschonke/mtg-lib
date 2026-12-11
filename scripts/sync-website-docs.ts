/**
 * Generates the Starlight content collection from the repository's docs.
 *
 * `docs/` and `GLOSSARY.md` remain the single source of truth. Every website
 * build regenerates `website/src/content/docs/` from them; the generated
 * Markdown is gitignored and never committed.
 */

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  buildGeneratedDocs,
  renderGeneratedDoc,
  type DocInput,
  type GeneratedDoc,
} from './lib/docs-site.ts';

const root = join(import.meta.dir, '..');
const docsDir = join(root, 'docs');
const adrDir = join(docsDir, 'adr');
const outputDir = join(root, 'website/src/content/docs');

async function markdownFiles(directory: string): Promise<string[]> {
  return (await readdir(directory))
    .filter((entry) => entry.endsWith('.md'))
    .sort((left, right) => left.localeCompare(right));
}

async function readInput(sourcePath: string, slug: string): Promise<DocInput> {
  return {
    path: sourcePath,
    slug,
    markdown: await readFile(join(root, sourcePath), 'utf8'),
  };
}

async function collectDocs(): Promise<DocInput[]> {
  const inputs: DocInput[] = [];

  inputs.push(await readInput('GLOSSARY.md', 'glossary'));

  for (const file of await markdownFiles(docsDir)) {
    inputs.push(await readInput(`docs/${file}`, file.slice(0, -'.md'.length)));
  }

  for (const file of await markdownFiles(adrDir)) {
    const name = file.slice(0, -'.md'.length);
    inputs.push(await readInput(`docs/adr/${file}`, `adr/${name}`));
  }

  return inputs;
}

async function clearGenerated(): Promise<void> {
  await mkdir(outputDir, { recursive: true });

  for (const file of await markdownFiles(outputDir)) {
    await rm(join(outputDir, file));
  }

  await rm(join(outputDir, 'adr'), { recursive: true, force: true });
}

async function main(): Promise<void> {
  const generated = buildGeneratedDocs(await collectDocs());

  await assertSidebarCovers(generated);
  await clearGenerated();

  for (const doc of generated) {
    const outputPath = join(outputDir, `${doc.slug}.md`);
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, renderGeneratedDoc(doc));
  }

  console.log(`Synced ${generated.length} documentation pages from docs/ and GLOSSARY.md.`);
}

/**
 * Fails the build when a published guide is missing from the sidebar. ADRs are
 * picked up by the sidebar's autogenerate entry.
 */
async function assertSidebarCovers(generated: GeneratedDoc[]): Promise<void> {
  const config = await readFile(join(root, 'website/astro.config.mjs'), 'utf8');
  const missing = generated
    .filter((doc) => !doc.slug.startsWith('adr/'))
    .filter((doc) => !config.includes(`slug: '${doc.slug}'`))
    .map((doc) => doc.sourcePath);

  if (missing.length > 0) {
    throw new Error(
      `docs-site: add these guides to the sidebar in website/astro.config.mjs: ${missing.join(', ')}`,
    );
  }
}

await main();
