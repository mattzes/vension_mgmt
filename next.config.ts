import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // dev only: allow opening `next dev` from a phone in the local network (comma-separated hosts in DEV_ORIGINS)
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? '').split(',').filter(Boolean),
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
