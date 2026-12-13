import { NextRequest } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { fail } from "@/lib/admissions-request";
import { saveDeskEntry } from "@/lib/admissions-entry";

async function handle(req: NextRequest) {
  if (!hasAdmissionsSession(req)) return fail(401, "Admissions session required");
  return saveDeskEntry(req, false);
}

export { handle as POST, handle as PATCH };
