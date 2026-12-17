import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { publicSyllabusQuery } from "../lib/public-syllabus.mjs";

// Inspect generated filters offline. No network requests.
const client = createClient("http://127.0.0.1:54321", "synthetic");

test("active-only filter applies to both numeric IDs and course codes", () => {
  for (const id of ["18", "STRU", "E-BID", "SUR_V"]) {
    const params = publicSyllabusQuery(client, id).url.searchParams;
    assert.equal(params.get("status"), "eq.active");
    assert.doesNotMatch(params.get("select"), /\*/);
    assert.match(params.get("select"), /online_tutors\(name,/);
    if (id === "18") assert.equal(params.get("or"), "(id.eq.18,course_code.ilike.18)");
    else assert.equal(params.get("course_code"), "ilike." + id.replace("_", "\\_"));
  }
});

test("rejects malformed and pattern inputs before building a query", () => {
  for (const id of ["", " ", "%", "%25", "*", "a,b", "a/b", "x".repeat(129), null]) {
    assert.equal(publicSyllabusQuery(client, id), null);
  }
});
