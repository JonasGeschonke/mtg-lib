/**
 * Turns the Markdown in `docs/` and `GLOSSARY.md` into Starlight pages.
 *
 * The repository copy stays authoritative: pages are generated into
 * `website/src/content/docs/` before each build, never committed. This module
 * derives titles from each document's H1, rewrites relative `.md` links to the
 * published routes, validates cross-document links (including anchors), and
 * adds a small reference footer that points readers at the glossary and the
 * ADRs a guide mentions.
 */

import GithubSlugger from 'github-slugger';
import { posix } from 'node:path';

const REPOSITORY_URL = 'https://github.com/JonasGeschonke/mtg-lib';
const DEFAULT_BRANCH = 'main';

export interface DocInput {
  /** Repository-relative source path, for example `docs/deployment.md`. */
  readonly path: string;
  /** Starlight slug, for example `deployment` or `adr/0013-...`. */
  readonly slug: string;
  readonly markdown: string;
}

export interface GeneratedDoc {
  readonly sourcePath: string;
  readonly slug: string;
  readonly title: string;
  readonly body: string;
}

interface ParsedDoc extends DocInput {
  readonly title: string;
  readonly body: string;
  readonly headings: readonly string[];
}

/** Splits the first H1 off a document and returns it as the page title. */
export function extractTitle(
  markdown: string,
  sourcePath = 'document',
): { title: string; body: string } {
  const lines = stripFrontmatter(markdown).split('\n');
  let titleIndex = -1;
  let title = '';

  forEachLineOutsideFences(lines.join('\n'), (line, index) => {
    const match = /^#\s+(.+?)\s*#*\s*$/.exec(line)?.[1];
    if (match === undefined) return;

    title = stripInlineMarkdown(match);
    titleIndex = index;
    return false;
  });

  if (titleIndex === -1) {
    throw new Error(`${sourcePath} has no H1 title.`);
  }

  const body = [...lines.slice(0, titleIndex), ...lines.slice(titleIndex + 1)].join('\n');
  return { title, body: body.replace(/^\n+/, '') };
}

function stripFrontmatter(markdown: string): string {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
}

export function buildGeneratedDocs(inputs: readonly DocInput[]): GeneratedDoc[] {
  const parsed = inputs.map((input) => parseDoc(input));
  const byPath = new Map(parsed.map((doc) => [normalisePath(doc.path), doc]));
  const adrByNumber = adrIndex(parsed);

  return parsed.map((doc) => {
    const body = rewriteLinks(doc, byPath);
    const content = isGuide(doc) ? `${body.trimEnd()}\n${referenceFooter(doc, adrByNumber)}` : body;

    return {
      sourcePath: doc.path,
      slug: doc.slug,
      title: doc.title,
      body: content,
    };
  });
}

export function renderGeneratedDoc(doc: GeneratedDoc): string {
  const frontmatter = [
    '---',
    `title: ${JSON.stringify(doc.title)}`,
    `editUrl: ${JSON.stringify(`${REPOSITORY_URL}/edit/${DEFAULT_BRANCH}/${doc.sourcePath}`)}`,
    '---',
    '',
  ].join('\n');

  return `${frontmatter}${doc.body.trimEnd()}\n`;
}

function parseDoc(input: DocInput): ParsedDoc {
  const { title, body } = extractTitle(input.markdown, input.path);
  const slugger = new GithubSlugger();
  const headings = headingsIn(body).map((heading) => slugger.slug(heading));

  return { ...input, title, body, headings };
}

function rewriteLinks(doc: ParsedDoc, byPath: ReadonlyMap<string, ParsedDoc>): string {
  return mapLinks(doc.body, (target) => {
    if (target.startsWith('#')) {
      assertAnchor(doc, doc, target.slice(1));
      return target;
    }
    if (!isMarkdownLink(target)) return target;

    const { path, fragment } = splitTarget(target);
    const resolved = resolveDocPath(doc.path, path, byPath);
    if (resolved === undefined) {
      throw new Error(`docs-site: broken link "${target}" in ${doc.path}`);
    }

    if (fragment !== undefined) assertAnchor(doc, resolved, fragment);
    return relativePageUrl(doc.slug, resolved.slug, fragment);
  });
}

function adrIndex(docs: readonly ParsedDoc[]): ReadonlyMap<string, ParsedDoc> {
  const byNumber = new Map<string, ParsedDoc>();

  for (const doc of docs) {
    const number = /^docs\/adr\/(\d{4})-[^/]+\.md$/.exec(doc.path)?.[1];
    if (number !== undefined) byNumber.set(number, doc);
  }

  return byNumber;
}

function referenceFooter(doc: ParsedDoc, adrByNumber: ReadonlyMap<string, ParsedDoc>): string {
  const lines = ['', '## Reference', '', `- [Glossary](${relativePageUrl(doc.slug, 'glossary')})`];

  for (const number of referencedAdrNumbers(doc.body)) {
    const adr = adrByNumber.get(number);
    if (adr === undefined) {
      throw new Error(`docs-site: ADR ${number} referenced in ${doc.path} does not exist`);
    }
    lines.push(`- [ADR ${number}: ${adr.title}](${relativePageUrl(doc.slug, adr.slug)})`);
  }

  return `${lines.join('\n')}\n`;
}

function referencedAdrNumbers(body: string): string[] {
  const numbers = new Set<string>();

  forEachLineOutsideFences(body, (line) => {
    for (const match of stripInlineCode(line).matchAll(/\bADR\s+(\d{4})\b/g)) {
      numbers.add(match[1]);
    }
  });

  return [...numbers];
}

function isGuide(doc: ParsedDoc): boolean {
  return !doc.slug.startsWith('adr/') && doc.slug !== 'glossary';
}

function headingsIn(body: string): string[] {
  const headings: string[] = [];

  forEachLineOutsideFences(body, (line) => {
    const heading = /^#{2,6}\s+(.+?)\s*#*\s*$/.exec(line)?.[1];
    if (heading !== undefined) headings.push(stripInlineMarkdown(heading));
  });

  return headings;
}

/**
 * Calls `callback` for every line outside fenced code blocks. Returning `false`
 * stops the walk.
 */
function forEachLineOutsideFences(
  markdown: string,
  callback: (line: string, index: number) => void | false,
): void {
  const lines = markdown.split('\n');
  let inFence = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (isFence(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (callback(line, index) === false) return;
  }
}

/**
 * Rewrites Markdown link targets outside fenced and inline code. The callback
 * receives the raw target (without surrounding angle brackets) and returns the
 * replacement target.
 */
function mapLinks(markdown: string, mapTarget: (target: string) => string): string {
  const lines = markdown.split('\n');
  let inFence = false;

  const mapped = lines.map((line) => {
    if (isFence(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;

    return replaceLinksInLine(line, mapTarget);
  });

  return mapped.join('\n');
}

function replaceLinksInLine(line: string, mapTarget: (target: string) => string): string {
  return line
    .split(/(`+[^`]*?`+)/g)
    .map((segment, index) =>
      index % 2 === 1 ? segment : replaceLinksInSegment(segment, mapTarget),
    )
    .join('');
}

function replaceLinksInSegment(segment: string, mapTarget: (target: string) => string): string {
  return segment.replace(
    /(!?\[[^\]\n]*\]\()(<[^>\n]+>|[^)\s]+)((?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\))/g,
    (_match, prefix: string, rawTarget: string, suffix: string) => {
      const angle = rawTarget.startsWith('<');
      const target = angle ? rawTarget.slice(1, -1) : rawTarget;
      const replacement = mapTarget(target);

      return `${prefix}${angle ? `<${replacement}>` : replacement}${suffix}`;
    },
  );
}

function assertAnchor(doc: ParsedDoc, target: ParsedDoc, fragment: string): void {
  if (fragment === '') return;
  if (target.headings.includes(decodeURIComponent(fragment))) return;

  throw new Error(
    `docs-site: missing anchor "#${fragment}" in ${target.path} (linked from ${doc.path})`,
  );
}

function resolveDocPath(
  sourcePath: string,
  targetPath: string,
  byPath: ReadonlyMap<string, ParsedDoc>,
): ParsedDoc | undefined {
  const resolved = targetPath.startsWith('/')
    ? normalisePath(targetPath.slice(1))
    : normalisePath(posix.join(posix.dirname(sourcePath), targetPath));

  return byPath.get(resolved);
}

function relativePageUrl(fromSlug: string, targetSlug: string, fragment?: string): string {
  const depth = fromSlug.split('/').length;
  const url = `${'../'.repeat(depth)}${targetSlug}/`;
  return fragment === undefined || fragment === '' ? url : `${url}#${fragment}`;
}

function isMarkdownLink(target: string): boolean {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) return false;
  if (target.startsWith('#')) return false;

  const [path] = target.split('#');
  return path.endsWith('.md');
}

function splitTarget(target: string): { path: string; fragment?: string } {
  const hash = target.indexOf('#');
  if (hash === -1) return { path: target };

  return {
    path: target.slice(0, hash),
    fragment: target.slice(hash + 1),
  };
}

function normalisePath(path: string): string {
  return posix.normalize(path.replace(/^\.\//, ''));
}

function isFence(line: string): boolean {
  return /^\s*(?:```|~~~)/.test(line);
}

function stripInlineCode(line: string): string {
  return line.replace(/`+[^`]*?`+/g, '');
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim();
}
