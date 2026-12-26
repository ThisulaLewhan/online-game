import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DROPZONE", short_name: "DROPZONE", description: "A private battle royale for up to six friends.",
    start_url: "/", display: "fullscreen", orientation: "any", background_color: "#14170f", theme_color: "#14170f",
    icons: [192, 512].map((s) => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: "image/png" })),
  };
}
