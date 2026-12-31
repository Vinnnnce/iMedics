import type { Prisma } from "@prisma/client";
import { conflict } from "@/lib/errors";
import { touch } from "./db";
import { recordStatus, refreshOrderStatus } from "./service";

/** Requested tests the patient is arranging with an outside provider. */
export const openExternalItems = (patientIds: string[]) =>
  ({
    status: "REFERRAL_PENDING",
    performing_facility_id: null,
    investigation_orders: { patient_id: { in: patientIds }, authorised_at: { not: null }, status: { not: "CANCELLED" } },
  }) satisfies Prisma.investigation_order_itemsWhereInput;

/** Closes an outside test once a doctor has verified its result. */
export async function closeExternalItem(tx: Prisma.TransactionClient, itemId: string, patientId: string, userId: string) {
  const item = await tx.investigation_order_items.findFirst({ where: { AND: [{ id: itemId }, openExternalItems([patientId])] } });
  if (!item) throw conflict("That test request is no longer open");
  await tx.investigation_order_items.update({ where: { id: item.id }, data: { status: "DELIVERED", status_changed_at: new Date(), ...touch() } });
  await recordStatus(tx, item.id, item.status, "DELIVERED", { userId }, "Outside result verified by a doctor");
  await refreshOrderStatus(tx, item.order_id);
}
