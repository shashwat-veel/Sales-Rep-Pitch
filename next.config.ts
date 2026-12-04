import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  async redirects() {
    return [{ source: "/", destination: "/businesses", permanent: false }];
  },
  // LAN access to `next dev` (dev only, no effect on builds)
  allowedDevOrigins: ["192.168.30.254"],
  partialPrefetching: true,
  images: {
    // Instagram profile pictures
    remotePatterns: [
      { protocol: "https", hostname: "**.cdninstagram.com" },
      { protocol: "https", hostname: "**.fbcdn.net" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
