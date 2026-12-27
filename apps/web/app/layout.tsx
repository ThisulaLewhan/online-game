import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, Big_Shoulders_Stencil } from "next/font/google";
import { ABOUT, SITE_URL } from "@/lib/site";
import "./globals.css";

const text = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--f-text" });
const display = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--f-display" });
const stencil = Big_Shoulders_Stencil({ subsets: ["latin"], weight: ["800"], variable: "--f-stencil" });

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: { default: "DropZone: free browser battle royale for you and your friends", template: "%s | DropZone" },
  applicationName: "DropZone",
  description: ABOUT,
  category: "game",
  openGraph: { type: "website", siteName: "DropZone", locale: "en", title: "DropZone, a battle royale in your browser", description: ABOUT },
  twitter: { card: "summary_large_image" },
  // Lets iPhone players add the game to the home screen, the only way iOS drops the browser bars.
  appleWebApp: { capable: true, title: "DropZone", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#14170f", width: "device-width", initialScale: 1, maximumScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${display.variable} ${stencil.variable}`}>
      <body>{children}</body>
    </html>
  );
}
