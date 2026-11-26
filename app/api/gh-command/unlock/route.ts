import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { username, password } = await req.json().catch(() => ({}));
  const u = String(username ?? "").trim();
  const p = String(password ?? "");

  const validPairs = [
    [process.env.NEXT_PUBLIC_ADMIN_USER, process.env.NEXT_PUBLIC_ADMIN_PASS],
    [process.env.GH_COMMAND_USER, process.env.GH_COMMAND_PASS],
  ].filter(([user, pass]) => Boolean(user && pass));

  const matched = validPairs.some(([user, pass]) => user === u && pass === p);

  if (!matched) {
    return NextResponse.json(
      { ok: false, error: "Invalid username or password" },
      { status: 401 }
    );
  }

  return NextResponse.json({ ok: true });
}