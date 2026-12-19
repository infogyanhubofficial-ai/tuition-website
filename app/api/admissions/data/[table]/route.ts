import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { deskFields } from "@/lib/admissions-fields";
import {
  fail,
  headers,
  isText,
  jsonObject,
  uuid,
} from "@/lib/admissions-request";
import { registryDatabase } from "@/lib/certificate-registry";

const statuses = [
  "new",
  "old",
  "contacted",
  "follow_up",
  "interested",
  "not_interested",
  "enrolled",
];
const priorities = ["high", "normal", "low"];
const modes = ["online", "physical"];
const date = /^\d{4}-\d\d-\d\d$/;
const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
function crmFilter(key: string, value: string) {
  const op = value.split(".", 1)[0];
  const arg = value.slice(op.length + 1);
  switch (key) {
    case "lead_status":
      return op === "eq" && statuses.includes(arg);
    case "priority":
      return op === "eq" && priorities.includes(arg);
    case "learning_mode":
      return op === "eq" && modes.includes(arg);
    case "follow_up_date":
      return ["eq", "lt"].includes(op) && date.test(arg);
    case "updated_at":
      return op === "gte" && iso.test(arg);
    case "last_contacted_at":
      return value === "is.null" || (op === "gte" && iso.test(arg));
    case "or":
      return (
        value === "(payment_status.neq.paid,payment_status.is.null)" ||
        (/^\(last_contacted_at\.is\.null,last_contacted_at\.gte\..+\)$/.test(
          value,
        ) &&
          iso.test(value.slice(value.indexOf("gte.") + 4, -1))) ||
        /^\(course_id\.in\.\((\d{1,10}(?:,\d{1,10})*)\),interested_course_ids\.ov\.\{\1\}\)$/.test(
          value,
        ) ||
        /^\(name\.ilike\.\*[^(),*\\\x00-\x1f]{1,100}\*,phone_number\.ilike\.\*[^(),*\\\x00-\x1f]{1,100}\*(?:,course_id\.in\.\(\d{1,10}(?:,\d{1,10})*\))?\)$/.test(
          value,
        )
      );
    default:
      return false;
  }
}

function validRead(
  table: keyof typeof deskFields,
  q: URLSearchParams,
  head: boolean,
) {
  const crm = table === "crm_leads";
  if (
    q.size > 20 ||
    q.toString().length > 8192 ||
    (head && !crm) ||
    q.getAll("select").length !== 1 ||
    q.get("select") !== (head ? "id" : deskFields[table])
  )
    return false;
  if (["orders_v2", "enrollments_v2", "physical_leads"].includes(table)) {
    if (q.getAll("deleted").length !== 1 || q.get("deleted") !== "eq.false")
      return false;
    q.delete("deleted");
  }
  if (!head) {
    const order = q.get("order");
    const expected =
      table === "syllabi_v2"
        ? "name.asc"
        : table === "course_batches_v2"
          ? "batch_no.desc"
          : "created_at.desc";
    if (
      q.getAll("order").length !== 1 ||
      (crm
        ? ![
            "created_at.desc",
            "created_at.desc.nullslast",
            "created_at.asc",
            "created_at.asc.nullsfirst",
            "last_contacted_at.asc.nullsfirst",
            "last_contacted_at.desc.nullslast",
          ].includes(order ?? "")
        : order !== expected)
    )
      return false;
    if (crm || table !== "syllabi_v2") {
      if (
        q.getAll("limit").length !== 1 ||
        q.get("limit") !== (crm ? "50" : "500") ||
        q.getAll("offset").length !== 1 ||
        !/^\d{1,8}$/.test(q.get("offset") ?? "")
      )
        return false;
      q.delete("offset");
      q.delete("limit");
    }
    q.delete("order");
  }
  q.delete("select");
  return [...q].every(([k, v]) => crm && crmFilter(k, v));
}

function validChange(row: Record<string, unknown>) {
  if (Object.keys(row).length !== 1) return false;
  const [key, value] = Object.entries(row)[0];
  switch (key) {
    case "name":
      return value === null || (isText(value, 150) && !!value.trim());
    case "course_id":
      return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;
    case "priority":
      return typeof value === "string" && priorities.includes(value);
    case "learning_mode":
      return typeof value === "string" && modes.includes(value);
    case "lead_status":
      return typeof value === "string" && statuses.includes(value);
    case "follow_up_date":
      return value === null || (typeof value === "string" && date.test(value));
    case "interested_course_ids":
      return (
        Array.isArray(value) &&
        value.length <= 500 &&
        value.every((id) => Number.isInteger(id) && id > 0 && id <= 2147483647)
      );
    default:
      return false;
  }
}

const DEFAULT_CRM_LEAD_LIMIT = 2000;

async function fetchCrmDefaultCutoff(
  supabaseUrl: string,
  key: string,
  excludePaid: boolean,
): Promise<{ effective_import_at: string; id: number; fullCount: number } | null> {
  const cutoffUrl = new URL("/rest/v1/crm_leads", supabaseUrl);
  cutoffUrl.searchParams.set("select", "id,effective_import_at");
  cutoffUrl.searchParams.set("deleted_at", "is.null");
  cutoffUrl.searchParams.set("order", "effective_import_at.desc,id.desc");
  cutoffUrl.searchParams.set("offset", String(DEFAULT_CRM_LEAD_LIMIT - 1));
  cutoffUrl.searchParams.set("limit", "1");
  if (excludePaid) {
    cutoffUrl.searchParams.set(
      "or",
      "(payment_status.neq.paid,payment_status.is.null)",
    );
  }
  const res = await fetch(cutoffUrl, {
    method: "GET",
    cache: "no-store",
    redirect: "error",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      Accept: "application/json",
      Prefer: "count=exact",
    },
  });
  // PostgREST returns 416 for a valid offset past the last eligible row.
  if (res.status === 416 && Number(res.headers.get("content-range")?.split("/")[1]) < DEFAULT_CRM_LEAD_LIMIT) return null;
  if (!res.ok) throw new Error("CRM window unavailable");
  const range = res.headers.get("content-range") ?? "";
  const totalStr = range.split("/")[1];
  const fullCount = totalStr && /^\d+$/.test(totalStr) ? Number(totalStr) : 0;
  const rows = (await res.json()) as { id: number; effective_import_at: string }[];
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }
  return {
    effective_import_at: rows[0].effective_import_at,
    id: rows[0].id,
    fullCount,
  };
}

async function handle(
  req: NextRequest,
  { params }: { params: Promise<{ table: string }> },
) {
  if (!hasAdmissionsSession(req))
    return fail(401, "Admissions session required");
  const { table } = await params;
  if (!Object.hasOwn(deskFields, table)) return fail(404, "Table unavailable");
  const method = req.method,
    read = method === "GET" || method === "HEAD";
  const origin = req.headers.get("origin");
  if ((!read || origin) && origin !== req.nextUrl.origin)
    return fail(403, "Invalid origin");
  if (!["*/*", "application/json"].includes(req.headers.get("accept") ?? "*/*"))
    return fail(406, "JSON required");
  const q = req.nextUrl.searchParams;
  let body: string | undefined;
  try {
    const isCrmSearchQuery =
      table === "crm_leads" &&
      q.getAll("or").some((v) => v.includes("name.ilike."));
    const showAllRequested = req.headers.get("x-crm-show-all") === "1";
    const applyCrmDefaultWindow =
      read && table === "crm_leads" && !isCrmSearchQuery && !showAllRequested;

    if (read) {
      if (
        !validRead(
          table as keyof typeof deskFields,
          new URLSearchParams(q),
          method === "HEAD",
        )
      )
        return fail(403, "Invalid query");
      // Server-side 2,000-lead default browsing cap for crm_leads unless searching or explicitly showing all
      if (applyCrmDefaultWindow && method === "GET") {
        const offsetNum = Number(q.get("offset") ?? "0");
        const limitNum = Number(q.get("limit") ?? "50");
        if (offsetNum + limitNum > DEFAULT_CRM_LEAD_LIMIT) {
          return fail(
            403,
            "Default CRM view is limited to the latest 2,000 leads.",
          );
        }
      }
    } else {
      const id = q.get("id") ?? "";
      if (
        table !== "crm_leads" ||
        method === "POST" ||
        q.size !== 1 ||
        !/^eq\.[1-9]\d{0,15}$/.test(id)
      )
        return fail(403, "Single CRM record required");
      if (method === "PATCH") {
        const row = await jsonObject(req);
        if (!row) return fail(400, "Invalid update");
        if (Object.hasOwn(row, "call_note")) {
          const n = row.call_note;
          if (
            Object.keys(row).length !== 2 ||
            typeof row.contacted !== "boolean" ||
            !uuid(n?.id) ||
            !isText(n.note, 4000) ||
            !n.note.trim()
          )
            return fail(400, "Invalid note");
          const { error } = await registryDatabase().rpc("append_desk_call", {
            lead: id.slice(3),
            note_id: n.id,
            addition: n.note,
            contacted: row.contacted,
          });
          return error
            ? fail(409, "Could not save note")
            : new NextResponse(null, { status: 204, headers });
        }
        if (!validChange(row)) return fail(403, "Invalid change");
        if (Array.isArray(row.interested_course_ids) && row.interested_course_ids.length) {
          const ids = [...new Set(row.interested_course_ids)];
          const { count, error } = await registryDatabase().from("syllabi_v2")
            .select("id", { head: true, count: "exact" }).in("id", ids);
          if (error || count !== ids.length) return fail(400, "Unknown course");
          row.interested_course_ids = ids;
        }
        body = JSON.stringify(row);
      }
    }
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) return fail(503, "Unavailable");
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const url = new URL("/rest/v1/" + table, supabaseUrl);
    const forwardParams = new URLSearchParams(q);
    if (table === "crm_leads") forwardParams.set("deleted_at", "is.null");
    if (!read) forwardParams.set("select", "id");
    let crmFullCount: number | null = null;
    if (applyCrmDefaultWindow) {
      const excludePaid = q
        .getAll("or")
        .includes("(payment_status.neq.paid,payment_status.is.null)");
      const cutoff = await fetchCrmDefaultCutoff(supabaseUrl, key, excludePaid);
      if (cutoff) {
        crmFullCount = cutoff.fullCount;
        // Restrict both GET and HEAD queries strictly to the latest 2,000 eligible leads
        forwardParams.append(
          "or",
          `(effective_import_at.gt.${cutoff.effective_import_at},and(effective_import_at.eq.${cutoff.effective_import_at},id.gte.${cutoff.id}))`,
        );
      }
    }
    const orClauses = forwardParams.getAll("or");
    if (orClauses.length > 1) {
      forwardParams.delete("or");
      forwardParams.set("and", `(${orClauses.map((o) => `or${o}`).join(",")})`);
    }
    url.search = forwardParams.toString().replace(/\+/g, "%20");
    if (read && table === "orders_v2")
      url.searchParams.set(
        "or",
        "(enrollment_id.not.is.null,leads_id.not.is.null)",
      );
    if (read && table !== "syllabi_v2" && method !== "HEAD") {
      const primaryOrder = q.get("order") ?? "";
      const secondaryDir = primaryOrder.includes(".desc") ? "desc" : "asc";
      url.searchParams.set(
        "order",
        primaryOrder +
          "," +
          (table === "online_courses_v2" ? "syllabus_id" : "id") +
          "." +
          secondaryDir,
      );
    }
    const res = await fetch(url, {
      method,
      body,
      cache: "no-store",
      redirect: "error",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        Accept: "application/json",
        "Content-Type": "application/json",
        Prefer: read ? "count=exact" : "return=representation",
      },
    });
    if (!res.ok) return fail(res.status >= 500 ? 503 : 400, "Request failed");
    if (!read) {
      if ((await res.json()).length !== 1) return fail(409, "Lead unavailable");
      return new NextResponse(null, { status: 204, headers });
    }
    if (
      method === "GET" &&
      res.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return fail(502, "Invalid response");
    const out = new Headers(headers);
    out.set("Content-Type", "application/json");
    const range = res.headers.get("content-range");
    if (range) out.set("Content-Range", range);
    if (crmFullCount !== null) {
      out.set("X-CRM-Full-Count", String(crmFullCount));
    }
    return new Response(res.body, { status: res.status, headers: out });
  } catch {
    return fail(503, "Admissions service unavailable");
  }
}
export {
  handle as GET,
  handle as HEAD,
  handle as POST,
  handle as PATCH,
  handle as DELETE,
};
