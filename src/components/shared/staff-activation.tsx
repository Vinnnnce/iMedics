"use client";

import { useState } from "react";
import Link from "next/link";
import { UserProfile, useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

export function StaffActivation({ policyVersion }: { policyVersion: string }) {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [security, setSecurity] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function activate(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiClient.post("/facility-invitations/activate", { code, termsAccepted: terms, privacyAccepted: privacy, policyVersion });
      setCode("");
      router.replace("/lab/me");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not activate staff access");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mx-auto max-w-xl space-y-5 px-4 py-10">
    <h1 className="text-2xl font-bold">Activate staff access</h1>
    <p className="text-sm text-muted-foreground">Use the single-use code supplied directly by your facility. New codes have 8 letters or numbers and are not case-sensitive. Your facility email must be verified.</p>
    {!isLoaded ? <p role="status">Loading account…</p> : !user ? <div className="flex flex-wrap gap-3">
      <Link href="/staff/activate/sign-up" className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Create account</Link>
      <Link href="/staff/activate/sign-in" className="rounded-lg border px-4 py-2 text-sm">Sign in to an existing account</Link>
    </div> : <>
      <p className="text-sm">Signed in as {user.primaryEmailAddress?.emailAddress}</p>
      {!user.passwordEnabled && <div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm">Code activation requires a password. Add one in account security, or ask your facility for an email invitation if you use passwordless sign-in.</p>
        <Button type="button" variant="outline" onClick={() => setSecurity(!security)}>{security ? "Hide account security" : "Open account security"}</Button>
        {security && <UserProfile routing="hash" />}
      </div>}
      <form className="space-y-4" onSubmit={activate}>
        <label className="block space-y-2 text-sm">Activation code<Input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} required maxLength={64} /></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} required /> <span>I have reviewed the <Link className="underline" href="/legal/terms" target="_blank">terms</Link>.</span></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={privacy} onChange={(event) => setPrivacy(event.target.checked)} required /> <span>I have reviewed the <Link className="underline" href="/legal/privacy" target="_blank">privacy information</Link>.</span></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Activating…" : "Activate access"}</Button>
      </form>
    </>}
  </div>;
}
