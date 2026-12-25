export function buildClinicalWorkspaceHref(patientId: string, appointmentId?: string): string {
  const base = `/doctor/workspace/${encodeURIComponent(patientId)}`;
  return appointmentId ? `${base}?appointmentId=${encodeURIComponent(appointmentId)}` : base;
}
