import "server-only";
import { NextRequest, NextResponse } from "next/server";

export const headers = { "Cache-Control": "private, no-store" };
export const fail = (status: number, message: string) =>
  NextResponse.json({ error: message }, { status, headers });
export const uuid = (v: unknown) =>
  typeof v === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
export const isText = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max && !v.includes("\0");

export async function jsonObject(req: NextRequest, max = 32768) {
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    !req.body ||
    Number(req.headers.get("content-length")) > max
  )
    return null;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const obj = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}
