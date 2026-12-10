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
      logo: {
        src: './src/assets/logo.svg',
        alt: 'MTG Library',
      },
      favicon: '/favicon.svg',
      customCss: ['./src/styles/custom.css'],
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
          items: [{ label: 'Getting started', slug: 'getting-started' }],
        },
        {
          label: 'Self-hosting',
          items: [{ label: 'Deployment overview', slug: 'self-hosting' }],
        },
      ],
      editLink: {
        baseUrl: 'https://github.com/JonasGeschonke/mtg-lib/edit/master/website/',
      },
    }),
  ],
});
