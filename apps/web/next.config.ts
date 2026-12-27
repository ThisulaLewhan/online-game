import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@dropzone/shared"],
  // The 3D scene owns long-lived GPU resources; double-mounting it in dev only wastes them.
  reactStrictMode: false,
  // Private network ranges, so a phone on the same Wi-Fi can open the dev server.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`)],
  async headers() {
    // Pictures and music change rarely. After a week browsers show the copy they have and look for a new one meanwhile.
    const keep = [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }];
    return [
      { source: "/textures/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=31536000" }] },
      ...["maps", "modes", "items", "music"].map((dir) => ({ source: `/${dir}/:path*`, headers: keep })), { source: "/:icon(icon-\\d+\\.png)", headers: keep },
    ];
  },
};
export default config;
