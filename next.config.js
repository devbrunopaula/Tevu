/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    experimental: {
        serverComponentsExternalPackages: ['unpdf', 'web-push'],
        serverActions: {
            bodySizeLimit: '12mb',
        },
    },
};

module.exports = nextConfig;
