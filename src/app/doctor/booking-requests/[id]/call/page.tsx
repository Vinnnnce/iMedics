import { CallRoom } from "@/components/call/call-room";
import { requirePageRole } from "@/lib/guards";

export default async function CallPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageRole("DOCTOR");
  const { id } = await params;
  return <CallRoom appointmentId={id} backHref="/doctor/booking-requests" isDoctor={true} />;
}
