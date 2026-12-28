/** The public address of the site. Vercel fills in the second one by itself, with the project's own domain if it has one. */
const raw = (process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim(), full = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
export const SITE_URL = new URL(raw && URL.canParse(full) ? full : "http://localhost:3000");

export const ABOUT = "Free 3D battle royale for one to ten friends, right in the browser. Share a link and play on a phone or a computer. No account, nothing to install.";

/** Link preview. Pages that write their own preview text have to name the picture again. */
export const PREVIEW = { siteName: "DropZone", images: [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: "A DropZone soldier on the island, with the name of the game" }] };

/** Structured data as a script tag. A closing tag inside a text must not end it early. */
export const jsonLd = (data: object) => ({ type: "application/ld+json", dangerouslySetInnerHTML: { __html: JSON.stringify(data).replace(/</g, "\\u003c") } });
