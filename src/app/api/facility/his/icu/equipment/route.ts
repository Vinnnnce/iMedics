import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { requireIcuClinical } from "@/lib/icu/access";

const schema = z.object({ kind: z.enum(["VENTILATOR", "MONITOR", "INFUSION_PUMP", "DEFIBRILLATOR", "DIALYSIS", "ECMO", "OTHER"]), assetTag: z.string().trim().min(1).max(60), model: z.string().trim().max(120).nullish(), unitId: z.string().uuid().nullish(), nextMaintenanceAt: z.coerce.date().nullish() });

export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireIcuClinical(user, req);
  const unitId = new URL(req.url).searchParams.get("unitId");
  return NextResponse.json({ equipment: await prisma.icuEquipment.findMany({ where: { facilityId: access.facility.id, ...(unitId ? { unitId } : {}) }, orderBy: [{ kind: "asc" }, { assetTag: "asc" }] }) });
});

export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  const body = await parseBody(req, schema);
  if (body.unitId && !await prisma.icuUnit.findFirst({ where: { id: body.unitId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("ICU unit not found");
  try {
    const item = await prisma.icuEquipment.create({ data: { facilityId: access.facility.id, kind: body.kind, assetTag: body.assetTag, model: body.model ?? null, unitId: body.unitId ?? null, nextMaintenanceAt: body.nextMaintenanceAt ?? null } });
    await auditHis(access, "ICU_EQUIPMENT_ADDED", "IcuEquipment", item.id, req, { details: { kind: body.kind } });
    return NextResponse.json({ item }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("This asset tag already exists");
    throw e;
  }
});
