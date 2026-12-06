import type { NextConfig } from "next";

// Public hostnames of dev tunnels / proxies (e.g. VS Code port forwarding), comma-separated in TUNNEL_HOSTS.
// They forward to localhost, so Next's CSRF check sees Origin != Host and rejects forms (Server Actions) without this.
const tunnelHosts = (process.env.TUNNEL_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  cacheComponents: true,
  async redirects() {
    return [{ source: "/", destination: "/businesses", permanent: false }];
  },
  // LAN access to `next dev` (dev only, no effect on builds)
  allowedDevOrigins: ["192.168.30.254", ...tunnelHosts],
  experimental: {
    // VS Code dev tunnels send x-forwarded-host = the tunnel host but rewrite Origin to localhost, so allow both.
    serverActions: { allowedOrigins: tunnelHosts.length ? [...tunnelHosts, `localhost:${process.env.PORT ?? 3000}`] : [] },
  },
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
