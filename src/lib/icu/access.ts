import type { NextRequest } from "next/server";
import type { User } from "@prisma/client";
import { forbidden } from "../errors";
import { hasPermission, requireHisAccess } from "../his/access";

/** Clinical ICU access: hospital membership plus a bedside clinical permission. Configuration uses stricter permissions per route. */
export async function requireIcuClinical(user: User, req: NextRequest | Request) {
  const access = await requireHisAccess(user, null, req, ["HOSPITAL"]);
  if (!hasPermission(access, "RECORD_NURSING") && !hasPermission(access, "MANAGE_ENCOUNTERS")) throw forbidden("You do not have clinical access to the ICU");
  return access;
}
