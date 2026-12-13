import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const COOKIE = "gh_admissions_session";
const MAX_AGE = 8 * 60 * 60;

const headers = {
  "Cache-Control": "private, no-store",
};

function config() {
  const pin = process.env.GH_ADMISSIONS_PIN;
  const secret = process.env.GH_ADMISSIONS_SESSION_SECRET;

  if (!pin || !/^\d{6}$/.test(pin) ||
      !secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("Admissions authentication not configured");
  }

  return { pin, secret };
}

function equal(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function sign(exp: string) {
  const { pin, secret } = config();

  return createHmac("sha256", Buffer.from(secret, "hex"))
    .update(`gyanhub:admissions:v1:${pin}:${exp}`)
    .digest("hex");
}

export function verifyAdmissionsPin(pin: string) {
  return /^\d{6}$/.test(pin) && equal(pin, config().pin);
}

export function hasAdmissionsSession(req: NextRequest) {
  try {
    const raw = req.cookies.get(COOKIE)?.value;
    if (!raw) return false;

    const parts = raw.split(".");
    if (parts.length !== 2) return false;

    const [exp, signature] = parts;
    const expiry = Number(exp);

    if (!/^\d{13}$/.test(exp) ||
        !/^[a-f0-9]{64}$/.test(signature) ||
        !Number.isSafeInteger(expiry) ||
        expiry <= Date.now() ||
        expiry > Date.now() + MAX_AGE * 1000) {
      return false;
    }

    return equal(signature, sign(exp));
  } catch {
    return false;
  }
}

export function createAdmissionsSession() {
  const exp = String(Date.now() + MAX_AGE * 1000);

  const response = NextResponse.json({ ok: true, lifetime: MAX_AGE * 1000 }, { headers });

  response.cookies.set(COOKIE, `${exp}.${sign(exp)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/admissions",
    maxAge: MAX_AGE,
  });

  return response;
}

export function clearAdmissionsSession() {
  const response = NextResponse.json({ ok: true }, { headers });

  response.cookies.set(COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/admissions",
    maxAge: 0,
    expires: new Date(0),
  });

  return response;
}
