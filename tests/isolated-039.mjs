// Request tests for the isolated production build. Never target hosted infrastructure.
import assert from "node:assert/strict";

const origin = "http://localhost:3218";
const headers = { origin, "Content-Type": "application/json" };
if (process.env.GH_PREVIEW_GATE) headers.cookie = "qa_gate=" + process.env.GH_PREVIEW_GATE;

const api = origin + "/api/certificate";
const id = crypto.randomUUID();
for (const [path, payload] of [
  ["", { students: [{ name: "QA", email: "qa@example.invalid", syllabus_id: 1 }] }],
  ["", { ids: [1] }],
  ["", { regenerate_code: "QA" }],
  ["/jobs"],
  ["/jobs?id=" + id],
  ["/jobs", { id, action: "work" }],
  ["/jobs", { id, action: "resume" }],
  ["/jobs", { id, action: "retry", position: 1 }],
  ["/worker", { id, key: crypto.randomUUID() }],
]) {
  const res = await fetch(api + path, {
    redirect: "manual", headers,
    ...(payload && { method: "POST", body: JSON.stringify(payload) }),
  });
  assert.ok([401, 403].includes(res.status), path + " returned " + res.status);
}
console.log("Passed all nine anonymous certificate request guards.");
