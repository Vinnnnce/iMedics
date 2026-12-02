import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";

const schema = z.object({ name: z.string().trim().min(2).max(120), kind: z.enum(["PHARMACY", "STORE", "WARD", "BRANCH", "QUARANTINE"]), code: z.string().trim().max(40).nullish(), wardId: z.string().uuid().nullish(), parentId: z.string().uuid().nullish() });

export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, null, req, ["HOSPITAL", "PHARMACY"]);
  return NextResponse.json({ locations: await prisma.stockLocation.findMany({ where: { facilityId: access.facility.id, active: true }, orderBy: { name: "asc" } }) });
});

export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const body = await parseBody(req, schema);
  if (body.parentId && !await prisma.stockLocation.findFirst({ where: { id: body.parentId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("Parent location not found");
  if (body.wardId && !await prisma.ward.findFirst({ where: { id: body.wardId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("Ward not found");
  try {
    const location = await prisma.stockLocation.create({ data: { facilityId: access.facility.id, name: body.name, kind: body.kind, code: body.code ?? null, wardId: body.wardId ?? null, parentId: body.parentId ?? null } });
    await auditHis(access, "STOCK_LOCATION_CREATED", "StockLocation", location.id, req, { details: { kind: body.kind } });
    return NextResponse.json({ location }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("A location with this name already exists");
    throw e;
  }
});
