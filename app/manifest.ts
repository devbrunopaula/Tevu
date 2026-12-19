import type { MetadataRoute } from 'next';

export const TEVU_MANIFEST_ICON_192 = '/brand/tevu-logo/tevu-tab-icon-192.png';
export const TEVU_MANIFEST_ICON_512 = '/brand/tevu-logo/tevu-app-icon-light-512-transparent.png';

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'Tevu',
        short_name: 'Tevu',
        description: 'Manage every mile. Independent multi-tenant TMS for owner-operators and BCOs.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#fafafa',
        theme_color: '#4361ee',
        icons: [
            { src: TEVU_MANIFEST_ICON_192, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: TEVU_MANIFEST_ICON_512, sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
    };
}
