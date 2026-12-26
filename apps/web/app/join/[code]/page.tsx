import type { Metadata } from "next";
import GameShell from "@/components/GameShell";

export const metadata: Metadata = {
  title: "Join a DROPZONE room",
  description: "You have been invited to a private battle royale match.",
};

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GameShell inviteCode={code.toUpperCase().slice(0, 8)} />;
}
