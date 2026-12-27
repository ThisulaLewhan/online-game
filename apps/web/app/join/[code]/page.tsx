import type { Metadata } from "next";
import GameShell from "@/components/GameShell";
import { PREVIEW } from "@/lib/site";

export const metadata: Metadata = {
  title: "Join my room",
  description: "You have been invited to a private battle royale match. It runs in the browser, on a phone or a computer.",
  openGraph: { ...PREVIEW, title: "Join my DropZone room", description: "Private battle royale match. Tap to play, nothing to install." },
  // Rooms are private and close when everyone has left.
  robots: { index: false, follow: false },
};

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GameShell inviteCode={code.toUpperCase().slice(0, 8)} />;
}
