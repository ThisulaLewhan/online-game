import type { Metadata } from "next";
import GameShell from "@/components/GameShell";
import { ABOUT, SITE_URL, jsonLd } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/** What search engines may show about the game. */
const game = {
  "@context": "https://schema.org", "@type": ["VideoGame", "WebApplication"], name: "DropZone", description: ABOUT, url: SITE_URL.href, image: new URL("/opengraph-image.jpg", SITE_URL).href,
  genre: ["Battle royale", "Third-person shooter"], playMode: ["MultiPlayer", "SinglePlayer"], gamePlatform: "Web browser", applicationCategory: "GameApplication", operatingSystem: "Any",
  numberOfPlayers: { "@type": "QuantitativeValue", minValue: 1, maxValue: 6 }, inLanguage: "en", isAccessibleForFree: true, offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
};

export default function Page() {
  return <><script {...jsonLd(game)} /><GameShell /></>;
}
