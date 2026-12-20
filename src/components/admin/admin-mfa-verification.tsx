"use client";

import { useState } from "react";
import { useClerk, useReverification } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type VerificationResult = { verified?: boolean; error?: string };

export function AdminMfaVerification({ returnToAdmin = false }: { returnToAdmin?: boolean }) {
  const { openUserProfile } = useClerk();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const verify = useReverification(async (): Promise<VerificationResult> => {
    const response = await fetch("/api/auth/mfa-verification", { cache: "no-store" });
    return response.json() as Promise<VerificationResult>;
  });

  async function handleVerify() {
    setPending(true);
    setMessage("");
    try {
      const result = await verify();
      if (!result?.verified) {
        setMessage(result?.error ?? "A fresh second factor could not be verified. Enable MFA in account security, then sign in again and retry.");
        return;
      }
      if (returnToAdmin) {
        router.push("/admin");
      } else {
        setMessage("Identity verified. Retry the action you were performing.");
        router.refresh();
      }
    } catch {
      setMessage("Verification was cancelled or could not be completed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-label="Administrator identity verification" className="rounded-lg border bg-card p-4">
      <p className="text-sm">Admin actions require recent verification of your sign-in and second factor.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" onClick={handleVerify} disabled={pending}>
          {pending ? "Verifying..." : "Verify identity"}
        </Button>
        <Button type="button" variant="outline" onClick={() => openUserProfile()}>Account security</Button>
      </div>
      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    </section>
  );
}
