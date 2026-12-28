import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DropZone", short_name: "DropZone", description: "A private battle royale for up to ten friends.",
    start_url: "/", display: "fullscreen", orientation: "any", background_color: "#14170f", theme_color: "#14170f",
    icons: [192, 512].flatMap((s) => (["any", "maskable"] as const).map((purpose) => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: "image/png", purpose }))),
  };
}
