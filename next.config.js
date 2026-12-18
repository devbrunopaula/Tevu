/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    experimental: {
        serverComponentsExternalPackages: ['unpdf'],
        serverActions: {
            bodySizeLimit: '12mb',
        },
    },
    async rewrites() {
        return [{ source: '/favicon.ico', destination: '/icon.svg' }];
    },
};

module.exports = nextConfig;
