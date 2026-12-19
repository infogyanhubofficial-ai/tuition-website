import "server-only";
import type { NextRequest } from "next/server";
import { fail, headers, isText, jsonObject, uuid } from "./admissions-request";
import { commandAccess } from "./command-auth";
import { registryDatabase } from "./certificate-registry";
import { dispatch } from "./certificate-dispatch";
import { progress, workSlice } from "./certificate-worker";

async function guard(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.method !== "GET" && req.headers.get("origin") !== req.nextUrl.origin)
    return fail(403, "Same-origin submission required.");
}

const unavailable = () => fail(503, "Job service unavailable. Check saved jobs and resume when connected.");
const positive = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) > 0 && Number(n) <= 2147483647;

async function schedule(id: string) {
  const job = await progress(id);
  if (!job) return fail(404, "Job unavailable.");
  return Response.json({ job, background: await dispatch(job) }, { status: 202, headers });
}

export async function startJob(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  const body = await jsonObject(req, 4 * 1024 * 1024);
  if (!body) return fail(400, "Submit a valid JSON roster up to 4 MiB.");
  const requestId = body.requestId ?? crypto.randomUUID();
  if (!uuid(requestId)) return fail(400, "Invalid request identifier.");
  try {
    const db = registryDatabase();
    let ids: unknown = body.ids;
    if (isText(body.regenerate_code, 200)) {
      const result = await db.from("certificates").select("id")
        .eq("certificate_code", body.regenerate_code).eq("deleted", false).maybeSingle();
      if (result.error) return unavailable();
      if (!result.data) return fail(404, "Certificate unavailable.");
      ids = [result.data.id];
    }
    const rows: unknown[] = [];
    if (ids !== undefined) {
      if (!Array.isArray(ids) || !ids.every(positive) || body.students !== undefined)
        return fail(400, "Select existing certificates to regenerate.");
      for (const id of new Set(ids)) rows.push(id);
    } else {
      const students = body.students ?? [body];
      if (!Array.isArray(students)) return fail(400, "Expected a roster.");
      const today = new Date().toISOString().slice(0, 10);
      for (const [index, s] of students.entries()) {
        const date = s?.issue_date || today;
        if (!isText(s?.name, 500) || !s.name.trim() || !isText(s.email, 320) ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim()) || !positive(s.syllabus_id) ||
            !isText(date, 10) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
            new Date(date).toISOString().slice(0, 10) !== date) {
          return fail(400, "Check name, email, syllabus and date on row " + (index + 1) + ".");
        }
        rows.push({ name: s.name.trim(), email: s.email.trim().toLowerCase(),
          syllabus_id: s.syllabus_id, issue_date: date });
      }
    }
    if (!rows.length) return fail(400, "Select at least one certificate.");
    const { data, error } = await db.rpc("start_certificate_job", {
      p_id: requestId, p_kind: ids === undefined ? "issue" : "regenerate", p_rows: rows,
    });
    if (error?.code === "23505") return fail(409, "A selected certificate is already in progress. Check saved jobs.");
    if (error?.code === "P0001") return fail(409, "Check the selection, syllabus IDs and their course codes.");
    if (error || !data) return unavailable();
    return await schedule(data);
  } catch { return unavailable(); }
}

export async function inspectJobs(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  const q = req.nextUrl.searchParams;
  const id = q.get("id");
  const page = Number(q.get("page") ?? 1);
  if (!positive(page) || (id !== null && !uuid(id))) return fail(400, "Invalid job or page.");
  const from = (page - 1) * 20;
  const db = registryDatabase();
  try {
    if (!id) {
      const { data, error, count } = await db.from("certificate_jobs")
        .select("id,kind,created_at", { count: "exact" }).order("created_at", { ascending: false })
        .order("id").range(from, from + 19);
      return error ? unavailable() : Response.json({ jobs: data, count }, { headers });
    }
    const job = await progress(id);
    if (!job) return fail(404, "Job unavailable.");
    const query = db.from("certificate_job_items")
      .select("position,code,state,attempts,reason,name:snapshot->>name")
      .eq("job_id", id);
    if (q.get("failed") === "1") query.eq("state", "failed");
    const { data, error } = await query.order("position").range(from, from + 19);
    return error ? unavailable() : Response.json({ job, items: data }, { headers });
  } catch { return unavailable(); }
}

export async function controlJob(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  const body = await jsonObject(req);
  if (!body || !uuid(body.id)) return fail(400, "Invalid job.");
  try {
    if (body.action === "work") {
      const job = await workSlice(body.id);
      return job ? Response.json({ job }, { headers }) : fail(404, "Job unavailable.");
    }
    if (body.action === "retry") {
      if (body.position !== undefined && !positive(body.position)) return fail(400, "Invalid row.");
      const { error } = await registryDatabase().rpc("retry_certificate_items", {
        p_job: body.id, p_position: body.position ?? null,
      });
      if (error?.code === "23505") return fail(409, "Another replacement is in progress.");
      if (error) return unavailable();
    } else if (body.action !== "resume") return fail(400, "Unknown action.");
    return await schedule(body.id);
  } catch { return unavailable(); }
}
