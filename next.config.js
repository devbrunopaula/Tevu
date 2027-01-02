/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    transpilePackages: ['@scalar/api-reference-react', '@scalar/api-reference'],
    experimental: {
        serverComponentsExternalPackages: ['unpdf', 'web-push'],
        serverActions: {
            bodySizeLimit: '12mb',
        },
        instrumentationHook: true,
    },
};

module.exports = nextConfig;
