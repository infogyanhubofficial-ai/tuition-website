import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import {
  fail,
  headers,
  jsonObject,
  uuid,
  isText,
} from "@/lib/admissions-request";

function validMoney(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 99999999.99 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.00001
  );
}

function validSnapshot(kind: string, value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const s = value as Record<string, unknown>;

  const common = [
    "name", "email", "phone", "batch", "remarks", "confirmed"
  ];

  const required = kind === "online"
    ? [...common, "batch_id", "user_id"]
    : [...common, "course_id", "status", "updated_at"];

  if (
    Object.keys(s).length !== required.length ||
    !required.every((key) =>
      Object.prototype.hasOwnProperty.call(s, key)
    )
  ) {
    return false;
  }

  if (
    !isText(s.name, 254) ||
    !isText(s.phone, 40) ||
    !(s.email === null || isText(s.email, 254)) ||
    !(s.remarks === null || isText(s.remarks, 20000)) ||
    typeof s.confirmed !== "boolean" ||
    typeof s.batch !== "number" ||
    !Number.isSafeInteger(s.batch) ||
    s.batch < 1 ||
    s.batch > 2147483647
  ) {
    return false;
  }

  if (kind === "online") {
    return (
      typeof s.email === "string" &&
      uuid(s.batch_id) &&
      (s.user_id === null || uuid(s.user_id))
    );
  }

  return (
    uuid(s.course_id) &&
    isText(s.status, 40) &&
    typeof s.updated_at === "string" &&
    Number.isFinite(Date.parse(s.updated_at))
  );
}

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;

  if (req.headers.get("origin") !== req.nextUrl.origin)
    return fail(403, "Invalid origin");

  const input = await jsonObject(req, 131072);

  if (!input || Object.keys(input).length !== 10)
    return fail(400, "Invalid recovery request");

  const {
    kind,
    admission,
    fee,
    received,
    learner,
    address,
    phone,
    online_batch,
    physical_batch,
  } = input;

  if (
    !["online", "physical"].includes(kind) ||
    !uuid(admission) ||
    !validSnapshot(kind, input.expected) ||
    !validMoney(fee) || fee <= 0 ||
    !validMoney(received) ||
    received > fee ||
    !isText(learner, 254) ||
    !learner.trim() ||
    !isText(address, 254) ||
    !isText(phone, 40) ||
    !phone.trim() ||
    !(online_batch === null || uuid(online_batch)) ||
    !(
      physical_batch === null ||
      (
        Number.isInteger(physical_batch) &&
        physical_batch >= 1 &&
        physical_batch <= 2147483647
      )
    ) ||
    (kind === "online" && physical_batch !== null) ||
    (kind === "physical" && online_batch !== null)
  )
    return fail(400, "Invalid booking details");

  try {
    const { data, error } = await registryDatabase().rpc(
      "recover_desk_order_checked",
      {
        kind,
        admission,
        fee,
        received,
        learner,
        address,
        phone,
        online_batch,
        physical_batch,
        expected: input.expected,
      }
    );

    if (error || !uuid(data))
      return fail(
        409,
        "Recovery blocked. Refresh and review existing order history."
      );

    return NextResponse.json(
      { ok: true, order_id: data },
      { headers }
    );
  } catch {
    return fail(503, "Recovery service unavailable");
  }
}