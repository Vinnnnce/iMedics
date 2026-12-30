import type { Metadata } from "next";
import { GuestCall } from "@/components/call/guest-call";

export const metadata: Metadata = { title: "Join call", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function GuestJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestCall token={token} />;
}
