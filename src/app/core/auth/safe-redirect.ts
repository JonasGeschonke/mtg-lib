/**
 * Returns a safe in-app path for post-sign-in navigation.
 *
 * Guards put the attempted URL in `redirectTo`; anything that is not a single
 * leading slash could navigate off-site (for example `//evil.example`), so it is
 * rejected in favour of the dashboard.
 */
export function safeRedirectPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/dashboard';
  }

  return value;
}
