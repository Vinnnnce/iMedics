"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

interface Invite { id: string; name: string; role: "CAREGIVER" | "INTERPRETER"; status: "PENDING" | "APPROVED"; usedAt: string | null }
const POLL_MS = 5000;

/** Doctor requests one guest; the patient approves; either can remove them. */
export function GuestPanel({ appointmentId, isDoctor }: { appointmentId: string; isDoctor: boolean }) {
  const base = `/appointments/${appointmentId}/call/invites`;
  const [invites, setInvites] = useState<Invite[]>([]);
  const [form, setForm] = useState({ name: "", phone: "", role: "CAREGIVER" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => apiClient.get<{ invites: Invite[] }>(base).then((data) => setInvites(data.invites ?? [])).catch(() => {}), [base]);
  useEffect(() => {
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }
  const answer = (id: string, action: "approve" | "decline" | "remove") => run(() => apiClient.patch(`${base}/${id}`, { action }));
  const invite = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await apiClient.post(base, form);
      setForm({ name: "", phone: "", role: "CAREGIVER" });
    });
  };

  if (!isDoctor && invites.length === 0) return null;

  return (
    <section aria-labelledby="guest-heading" className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 id="guest-heading" className="text-sm font-semibold">Caregiver or interpreter</h2>
      {invites.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            {i.name} ({i.role.toLowerCase()}) ·{" "}
            {i.status === "PENDING" ? (isDoctor ? "waiting for the patient" : "your doctor would like them to join. They will hear the consultation.") : i.usedAt ? "joined" : "link sent"}
          </span>
          {i.status === "PENDING" && !isDoctor ? (
            <>
              <Button size="touch" disabled={busy} onClick={() => answer(i.id, "approve")}>Allow</Button>
              <Button size="touch" variant="outline" disabled={busy} onClick={() => answer(i.id, "decline")}>Decline</Button>
            </>
          ) : (
            <Button size="touch" variant="outline" disabled={busy} onClick={() => answer(i.id, "remove")}>Remove</Button>
          )}
        </div>
      ))}
      {isDoctor && invites.length === 0 && (
        <form onSubmit={invite} className="flex flex-wrap gap-2">
          <Input required aria-label="Guest name" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-40" />
          <Input required aria-label="Guest phone number" type="tel" placeholder="0803 000 0000" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-44" />
          <select aria-label="Guest role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="h-9 rounded-md border bg-background px-2 text-sm">
            <option value="CAREGIVER">Caregiver</option>
            <option value="INTERPRETER">Interpreter</option>
          </select>
          <Button size="touch" type="submit" disabled={busy}>Ask patient</Button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
