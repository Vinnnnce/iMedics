import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { searchFor } from "@/lib/search/service";
import { MAX_QUERY, MIN_QUERY } from "@/lib/search/types";

const schema = z.object({ q: z.string().trim().min(MIN_QUERY).max(MAX_QUERY) });

// POST /api/search — header search. POST keeps patient names out of URLs and access logs.
export const POST = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  const { q } = await parseBody(req, schema);
  return NextResponse.json({ results: await searchFor(user, q) });
}, { rateLimit: RATE_LIMITS.search });
