// Only same-origin paths, never "//evil.com" or absolute URLs.
export const safeReturnTo = (value: string | null | undefined, fallback = '/inventory') =>
  value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : fallback;
