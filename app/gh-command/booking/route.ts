import { NextRequest } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { saveDeskEntry } from "@/lib/admissions-entry";

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  return saveDeskEntry(req, true);
}
