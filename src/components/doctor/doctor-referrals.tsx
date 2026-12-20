"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { allowedDoctorReferralActions, DOCTOR_REFERRAL_STATUS_LABELS, type DoctorReferralAction } from "@/lib/doctor-referrals";

interface Referral {
  id: string;
  status: keyof typeof DOCTOR_REFERRAL_STATUS_LABELS;
  note: string;
  responseNote: string | null;
  createdAt: string;
  handledAt: string | null;
  patient: { id: string; caseNumber: string; firstName: string; lastName: string };
  case: { id: string; caseNumber: string } | null;
  fromDoctor: { id: string; specialty: string | null; user: { name: string } };
  toDoctor: { id: string; specialty: string | null; user: { name: string } };
}

interface PatientOption {
  id: string;
  firstName: string;
  lastName: string;
  caseNumber: string;
}

interface DoctorOption {
  id: string;
  name: string;
  specialty: string | null;
  location: string | null;
}

type Direction = "incoming" | "outgoing";

const field = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";

/** Doctor-to-doctor referrals: send a patient to a colleague and manage incoming referrals. */
export function DoctorReferrals({
  initialDirection = "incoming",
  initialReferrals,
}: {
  initialDirection?: Direction;
  initialReferrals: Record<Direction, Referral[]>;
}) {
  const [direction, setDirection] = useState<Direction>(initialDirection);
  const [referrals, setReferrals] = useState<Referral[]>(initialReferrals[initialDirection]);
  const [loaded, setLoaded] = useState<Record<Direction, boolean>>({ incoming: true, outgoing: true });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [patientId, setPatientId] = useState("");
  const [doctorQuery, setDoctorQuery] = useState("");
  const [doctorResults, setDoctorResults] = useState<DoctorOption[]>([]);
  const [toDoctorId, setToDoctorId] = useState("");
  const [note, setNote] = useState("");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");

  const load = async (next: Direction) => {
    setLoading(true);
    setError("");
    try {
      const data = await apiClient.get<{ referrals: Referral[] }>(`/doctors/me/referrals?direction=${next}`);
      setReferrals(data.referrals);
      setLoaded((current) => ({ ...current, [next]: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load referrals");
    } finally {
      setLoading(false);
    }
  };

  const switchDirection = (next: Direction) => {
    setDirection(next);
    setMessage("");
    if (!loaded[next]) {
      void load(next);
      return;
    }
    // Already-loaded directions keep their last server state until an action refreshes them.
  };

  const toggleForm = () => {
    const next = !showForm;
    setShowForm(next);
    if (next && patients.length === 0) {
      apiClient
        .get<{ patients: PatientOption[] }>("/patients?limit=100")
        .then((data) => setPatients(data.patients))
        .catch((err) => setError(err instanceof Error ? err.message : "Could not load your patients"));
    }
  };

  const searchDoctors = async () => {
    setSearching(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "20" });
      if (doctorQuery.trim()) params.set("search", doctorQuery.trim());
      const data = await apiClient.get<{ doctors: DoctorOption[] }>(`/doctors?${params.toString()}`);
      setDoctorResults(data.doctors);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not search doctors");
    } finally {
      setSearching(false);
    }
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!patientId || !toDoctorId || note.trim().length < 10) {
      setError("Choose a patient and a doctor, and add a reason of at least 10 characters.");
      return;
    }
    setBusy(true);
    try {
      await apiClient.post("/doctors/me/referrals", { patientId, toDoctorId, note: note.trim() });
      setMessage("Referral sent.");
      setPatientId("");
      setToDoctorId("");
      setNote("");
      setDoctorResults([]);
      setDoctorQuery("");
      setShowForm(false);
      if (direction === "outgoing") {
        await load("outgoing");
      } else {
        setLoaded((current) => ({ ...current, outgoing: false }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the referral");
    } finally {
      setBusy(false);
    }
  };

  const act = async (id: string, action: DoctorReferralAction) => {
    setBusy(true);
    setError("");
    try {
      await apiClient.patch(`/doctors/me/referrals/${id}`, { action });
      await load(direction);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the referral");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="tablist" aria-label="Referral direction">
          {(["incoming", "outgoing"] as const).map((value) => (
            <Button
              key={value}
              type="button"
              role="tab"
              aria-selected={direction === value}
              variant={direction === value ? "default" : "outline"}
              size="sm"
              className="rounded-lg capitalize"
              onClick={() => switchDirection(value)}
            >
              {value}
            </Button>
          ))}
        </div>
        <Button type="button" className="rounded-lg bg-foreground text-background" onClick={toggleForm}>
          {showForm ? "Close referral form" : "Refer a patient"}
        </Button>
      </div>

      {showForm && (
        <Card className="beeline-card">
          <CardHeader>
            <CardTitle className="text-lg">Refer a patient to a colleague</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={send} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="referral-patient">Patient in your care</Label>
                <select id="referral-patient" className={field} value={patientId} onChange={(event) => setPatientId(event.target.value)}>
                  <option value="">Select a patient</option>
                  {patients.map((patient) => (
                    <option key={patient.id} value={patient.id}>
                      {patient.firstName} {patient.lastName} — {patient.caseNumber}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="referral-doctor-search">Doctor</Label>
                <div className="flex gap-2">
                  <Input
                    id="referral-doctor-search"
                    className="rounded-lg"
                    placeholder="Search by name, specialty or location"
                    value={doctorQuery}
                    onChange={(event) => setDoctorQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void searchDoctors();
                      }
                    }}
                  />
                  <Button type="button" variant="outline" className="rounded-lg" disabled={searching} onClick={() => void searchDoctors()}>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Search doctors</span>
                  </Button>
                </div>
                <select aria-label="Select doctor" className={field} value={toDoctorId} onChange={(event) => setToDoctorId(event.target.value)}>
                  <option value="">{doctorResults.length ? "Select a doctor" : "Search to see verified doctors"}</option>
                  {doctorResults.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      Dr. {doctor.name}
                      {doctor.specialty ? ` — ${doctor.specialty}` : ""}
                      {doctor.location ? ` — ${doctor.location}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="referral-note">Reason for referral</Label>
                <textarea
                  id="referral-note"
                  className="min-h-24 w-full rounded-lg border border-input bg-background p-2 text-sm"
                  maxLength={2000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Summarise the clinical question. The receiving doctor sees this note and the patient's identifiers only."
                />
                <p className="text-xs text-muted-foreground">Do not include details the patient has not consented to share.</p>
              </div>

              <Button type="submit" disabled={busy} className="rounded-lg bg-foreground text-background">
                Send referral
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading referrals…</p>
      ) : referrals.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {direction === "incoming" ? "No referrals have been sent to you yet." : "You have not sent any referrals yet."}
        </p>
      ) : (
        <div className="space-y-3">
          {referrals.map((referral) => {
            const actions = direction === "incoming" ? allowedDoctorReferralActions(referral.status) : [];
            return (
              <Card key={referral.id} className="beeline-card">
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {referral.patient.firstName} {referral.patient.lastName} · case {referral.patient.caseNumber}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {direction === "incoming"
                          ? `From Dr. ${referral.fromDoctor.user.name}${referral.fromDoctor.specialty ? ` (${referral.fromDoctor.specialty})` : ""}`
                          : `To Dr. ${referral.toDoctor.user.name}${referral.toDoctor.specialty ? ` (${referral.toDoctor.specialty})` : ""}`}{" "}
                        · {new Date(referral.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Badge variant={referral.status === "PENDING" ? "secondary" : "outline"} className="rounded-lg text-xs">
                      {DOCTOR_REFERRAL_STATUS_LABELS[referral.status]}
                    </Badge>
                  </div>
                  <p className="whitespace-pre-line text-sm text-muted-foreground">{referral.note}</p>
                  {referral.responseNote && <p className="text-sm">Response: {referral.responseNote}</p>}
                  {referral.case && <p className="text-xs text-muted-foreground">Care episode {referral.case.caseNumber}</p>}
                  {actions.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {actions.includes("ACCEPT") && (
                        <Button size="sm" className="rounded-lg" disabled={busy} onClick={() => void act(referral.id, "ACCEPT")}>
                          Accept referral
                        </Button>
                      )}
                      {actions.includes("DECLINE") && (
                        <Button size="sm" variant="outline" className="rounded-lg" disabled={busy} onClick={() => void act(referral.id, "DECLINE")}>
                          Decline
                        </Button>
                      )}
                      {actions.includes("FULFILL") && (
                        <Button size="sm" variant="outline" className="rounded-lg" disabled={busy} onClick={() => void act(referral.id, "FULFILL")}>
                          Mark completed
                        </Button>
                      )}
                    </div>
                  )}
                  {direction === "incoming" && referral.status === "PENDING" && (
                    <p className="text-xs text-muted-foreground">Accepting adds this patient to your care team.</p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
