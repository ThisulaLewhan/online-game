import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, Big_Shoulders_Stencil } from "next/font/google";
import "./globals.css";

const text = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--f-text" });
const display = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--f-display" });
const stencil = Big_Shoulders_Stencil({ subsets: ["latin"], weight: ["800"], variable: "--f-stencil" });

export const metadata: Metadata = {
  title: "DropZone",
  applicationName: "DropZone",
  description: "A private battle royale for up to six friends. Runs in the browser, nothing to install.",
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
