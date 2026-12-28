// Where the app runs, for the install hint and the sign-in flow.

// Installed as a PWA (home screen / dock / app window).
export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

// How to install the PWA here. 'none' = this browser cannot install it (e.g. Firefox on desktop).
export type InstallPlatform = 'ios' | 'android' | 'mac-safari' | 'desktop' | 'none';

// maxTouchPoints tells an iPad (which reports a Mac user agent) apart from a Mac.
export const installPlatform = (userAgent: string, maxTouchPoints = 0): InstallPlatform => {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  if (/Firefox\//.test(userAgent)) return 'none';
  if (/Macintosh/.test(userAgent) && /Safari\//.test(userAgent) && !/Chrome|Chromium|Edg\/|OPR\//.test(userAgent))
    return 'mac-safari';
  return 'desktop';
};
