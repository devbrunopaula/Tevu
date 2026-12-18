/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    experimental: {
        serverComponentsExternalPackages: ['unpdf'],
        serverActions: {
            bodySizeLimit: '12mb',
        },
    },
};

module.exports = nextConfig;
