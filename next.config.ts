import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // dev only: allow opening `next dev` from a phone in the local network (comma-separated hosts in DEV_ORIGINS)
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? '').split(',').filter(Boolean),
  // Firebase Auth helper pages served from our own domain (set NEXT_PUBLIC_AUTH_DOMAIN to this domain).
  // Safari blocks storage on the third-party firebaseapp.com domain, which breaks the redirect sign-in
  // used by the installed iOS app.
  async rewrites() {
    const firebaseHost = `https://${process.env.NEXT_PUBLIC_PROJECT_ID}.firebaseapp.com`;
    return [
      { source: '/__/auth/:path*', destination: `${firebaseHost}/__/auth/:path*` },
      { source: '/__/firebase/:path*', destination: `${firebaseHost}/__/firebase/:path*` },
    ];
  },
  async redirects() {
    return [
      { source: '/', destination: '/inventory', permanent: false },
      // v1 URLs (bookmarks, installed PWAs)
      { source: '/pricing', destination: '/prices', permanent: true },
      { source: '/freezer', destination: '/freezers', permanent: true },
    ];
  },
};

export default nextConfig;
