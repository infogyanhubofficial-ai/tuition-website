import { NextRequest } from 'next/server';
import { commandAccess } from '@/lib/command-auth';
// app/api/finance/route.ts
import { NextResponse } from "next/server";
import { registryDatabase } from '@/lib/certificate-registry';

export async function GET(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  try {
    // Query the real data from the public.finance table
    const { data, error } = await registryDatabase()
      .from("gyanhub_accounting")
      .select("*")
      .order("transaction_date", { ascending: false });

    if (error) {
      console.error("Database Error:", error);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Return the data to the client
    return NextResponse.json(data, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  } catch (error: any) {
    console.error("Server Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}