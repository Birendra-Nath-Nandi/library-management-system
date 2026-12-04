/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Native/WASM server packages must not be bundled by webpack
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["@electric-sql/pglite", "pg", "bcryptjs"],
  },
  images: { remotePatterns: [{ protocol: "https", hostname: "**" }] },
};

export default nextConfig;
