// Synthetic preview only. Exercises request guards without modifying a record.
// Run with Node 24 and GH_PREVIEW_GATE if the local preview is password protected.
import assert from "node:assert/strict";

const origin = "http://localhost:3218";
const headers = { origin, "Content-Type": "application/json" };
if (process.env.GH_PREVIEW_GATE) headers.cookie = "qa_gate=" + process.env.GH_PREVIEW_GATE;

async function submit(path, body, source = origin) {
  const response = await fetch(origin + path, {
    method: "POST", redirect: "manual", headers: { ...headers, origin: source },
    body: JSON.stringify(body),
  });
  return response.status;
}

const route = "/api/reviews/course";
const base = { syllabusId: 1, anonymous: true, id: crypto.randomUUID() };
for (const rating of [undefined, null, 0, -1, 6, 1.1, "4"]) {
  assert.equal(await submit(route, { ...base, overallRating: rating }), 400);
}
assert.equal(await submit(route, { ...base, overallRating: 4, materialsRating: 8 }), 400);
assert.equal(await submit(route, { ...base, overallRating: 4, anonymous: false }), 401);
assert.equal(await submit(route, { ...base, overallRating: 4 }, "https://example.invalid"), 403);
for (const action of ["preview", "count", "export", "insert"]) {
  assert.ok([401, 403, 307].includes(await submit("/gh-command/crm/numbers", { action })));
}
const image = await fetch(origin + "/gh-command/certificate/image?code=QA", { headers, redirect: "manual" });
assert.ok([401, 403, 307].includes(image.status));
console.log("Passed isolated review, CRM and certificate request guards.");
