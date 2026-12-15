import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

// The site is deployed as a GitHub project site by default. Override SITE_URL and
// SITE_BASE to move to a custom domain: set SITE_URL to the origin and SITE_BASE to
// "/" (or another subpath). The deploy workflow passes these values automatically.
const site = process.env.SITE_URL ?? 'https://jonasgeschonke.github.io';
const base = process.env.SITE_BASE === undefined ? '/mtg-lib' : process.env.SITE_BASE || '/';

// https://astro.build/config
export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  integrations: [
    starlight({
      title: 'MTG Library',
      description: 'A self-hosted library for Magic: The Gathering.',
      customCss: ['./src/styles/custom.css'],
      // Starlight provides Pagefind search, Expressive Code syntax highlighting,
      // and code-copy buttons by default. Generated guides are indexed.
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/JonasGeschonke/mtg-lib',
        },
      ],
      sidebar: [
        {
          label: 'Start here',
          items: [
            { label: 'Fast setup', slug: 'fast-setup' },
            { label: 'Quick start', slug: 'getting-started' },
            { label: 'Features', slug: 'features' },
          ],
        },
        {
          label: 'Deployment',
          items: [
            { label: 'Deployment overview', slug: 'deployment' },
            { label: 'Self-hosted Supabase', slug: 'self-hosted' },
            { label: 'TrueNAS and home servers', slug: 'truenas' },
            { label: 'Supabase Cloud', slug: 'cloud' },
          ],
        },
        {
          label: 'Operations',
          items: [
            { label: 'Accounts and authentication', slug: 'auth' },
            { label: 'Future work', slug: 'future-work' },
          ],
        },
        {
          label: 'Development',
          items: [
            { label: 'Development guide', slug: 'development' },
            { label: 'Error presentation', slug: 'error-presentation' },
          ],
        },
        {
          label: 'Reference',
          items: [{ label: 'Glossary', slug: 'glossary' }],
        },
      ],
      editLink: {
        baseUrl: 'https://github.com/JonasGeschonke/mtg-lib/edit/main/website/',
      },
      expressiveCode: {
        shiki: {
          // Shiki has no bundled cron grammar; shell highlighting is the closest match.
          langAlias: { cron: 'bash' },
        },
      },
    }),
  ],
});
