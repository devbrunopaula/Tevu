/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    transpilePackages: ['@scalar/api-reference-react', '@scalar/api-reference'],
};

module.exports = nextConfig;