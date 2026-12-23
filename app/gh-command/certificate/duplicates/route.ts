import type { NextRequest } from "next/server";
import { fail, headers, jsonObject } from "@/lib/admissions-request";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { certificateFile } from "@/lib/certificate-file";
import sharp from "sharp";

export const maxDuration = 90;

async function verifyImages(paths: string[]) {
  if (!paths.length) throw new Error("No keeper images");
  for (let i = 0; i < paths.length; i += 3) {
    await Promise.all(paths.slice(i, i + 3).map(async path => {
      let file = await certificateFile(path);
      if (file.status >= 500) {
        await new Promise(resolve => setTimeout(resolve, 500));
        file = await certificateFile(path);
      }
      if (!file.ok) throw new Error("Image unavailable");
      await sharp(Buffer.from(await file.arrayBuffer()), { failOn: "warning" })
        .resize(1, 1).toBuffer();
    }));
  }
}

export async function GET(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;

  const { data, error } = await registryDatabase().rpc("certificate_duplicate_preview");
  if (error || !data) return fail(503, "Duplicate check unavailable.");
  const { ids, version, reviewIds, reviewGroups } = data;
  return Response.json({ ids, version, reviewIds, reviewGroups }, { headers });
}

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin.");

  const body = await jsonObject(req, 512);
  if (!body || body.confirm !== true || !Number.isSafeInteger(body.count) ||
      body.count < 1 || body.count > 2147483647 ||
      typeof body.version !== "string" || !/^[a-f0-9]{64}$/.test(body.version) ||
      Object.keys(body).some(key => !["confirm", "count", "version"].includes(key))) {
    return fail(400, "Confirm a current duplicate count.");
  }

  const db = registryDatabase();
  const { data: preview, error: unavailable } = await db.rpc("certificate_duplicate_preview");
  if (unavailable || !preview) return fail(503, "Duplicate check unavailable.");
  if (preview.version !== body.version || preview.ids.length !== body.count) {
    return fail(409, "Duplicates changed. Review the updated list.");
  }
  // A catalog entry alone cannot prove the stored file is still readable.
  // Do this before the short database lock. The RPC rechecks the object versions.
  try {
    await verifyImages(preview.keeperImages);
  } catch {
    return fail(422, "A retained image could not be verified. Review the certificates manually.");
  }

  // The database computes the entire deletion set. Never accept IDs from a client.
  const { data, error } = await db.rpc("trash_older_certificate_duplicates", {
    p_version: body.version, p_count: body.count,
  });
  if (error?.code === "55P03" || (!error && data === null)) {
    return fail(409, "The registry changed or is busy. Review the refreshed duplicates.");
  }
  if (error || data !== body.count) return fail(503, "Unable to confirm duplicate cleanup.");
  return Response.json({ moved: data }, { headers });
}
