import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { conflict } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";

const schema = z.object({
  genericName: z.string().trim().min(2).max(160), brandName: z.string().trim().max(160).nullish(), activeIngredient: z.string().trim().max(160).nullish(),
  strength: z.string().trim().max(60).nullish(), dosageForm: z.string().trim().max(60).nullish(), route: z.string().trim().max(40).nullish(),
  packSize: z.string().trim().max(60).nullish(), manufacturer: z.string().trim().max(120).nullish(), gtin: z.string().trim().regex(/^\d{8,14}$/).nullish(),
  regulatoryId: z.string().trim().max(60).nullish(), storage: z.string().trim().max(120).nullish(), controlled: z.boolean().default(false),
  formularyStatus: z.enum(["FORMULARY", "RESTRICTED", "NON_FORMULARY"]).default("FORMULARY"),
  minStock: z.number().int().min(0).nullish(), maxStock: z.number().int().min(0).nullish(), reorderPoint: z.number().int().min(0).nullish(), safetyStock: z.number().int().min(0).nullish(), leadTimeDays: z.number().int().min(0).max(365).nullish(),
}).refine((v) => v.minStock == null || v.maxStock == null || v.minStock <= v.maxStock, { message: "minStock cannot exceed maxStock", path: ["minStock"] });

export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, null, req, ["HOSPITAL", "PHARMACY"]);
  const q = new URL(req.url).searchParams.get("q")?.trim();
  const products = await prisma.pharmacyProduct.findMany({ where: { facilityId: access.facility.id, active: true, ...(q ? { OR: [{ genericName: { contains: q, mode: "insensitive" } }, { brandName: { contains: q, mode: "insensitive" } }] } : {}) }, orderBy: { genericName: "asc" }, take: 200 });
  return NextResponse.json({ products });
});

export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const body = await parseBody(req, schema);
  try {
    const product = await prisma.pharmacyProduct.create({ data: { facilityId: access.facility.id, ...body } });
    await auditHis(access, "PHARMACY_PRODUCT_CREATED", "PharmacyProduct", product.id, req, { details: { genericName: body.genericName } });
    return NextResponse.json({ product }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("This product (name, strength, form, brand) already exists");
    throw e;
  }
});
