import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Vension Management System',
    short_name: 'Vension',
    description: 'Verwalte dein Wildfleisch in deinen Gefriertruhen',
    start_url: '/inventory',
    display: 'standalone',
    background_color: '#f4f2ee',
    theme_color: '#2f5d3a',
    lang: 'de',
    icons: [
      { src: '/app_logo.png', sizes: '192x192', type: 'image/png' },
      { src: '/app_logo.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
