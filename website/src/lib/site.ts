// Base-aware paths for the static site. `BASE_URL` ends with a slash and is `/` for a root site.
const basePath = import.meta.env.BASE_URL.replace(/\/+$/, '');

export function assetPath(file: string): string {
  return `${basePath}/screenshots/${file}`;
}

export function siteHref(href: string): string {
  if (/^https?:\/\//.test(href)) return href;
  return `${basePath}/${href.replace(/^\/+/, '')}`;
}
