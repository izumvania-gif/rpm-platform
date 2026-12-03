/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ['playwright', 'playwright-core'],
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
}

module.exports = nextConfig
