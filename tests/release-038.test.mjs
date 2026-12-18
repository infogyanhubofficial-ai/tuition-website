import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync } from "fflate";
import { normalizePhone, pastedValues, classify, csvLine, createdWindow } from "../lib/crm-numbers.ts";
import { certificateZip } from "../lib/certificate-zip.ts";

test("Nepal midnight, inclusive presets and custom end dates", () => {
  const instant = Date.parse("2026-12-17T18:15:00Z");
  for (const n of [1, 7, 15, 20, 30]) {
    const result = createdWindow(n === 1 ? "today" : String(n), "", "", instant);
    assert.equal(Date.parse(result.until), instant + 86400000);
    assert.equal(Date.parse(result.from), instant - 86400000 * (n - 1));
  }
  assert.equal(createdWindow("today", "", "", instant - 1).until, new Date(instant).toISOString());
  assert.equal(createdWindow("all"), null);
  assert.deepEqual(createdWindow("custom", "2026-12-18", "2026-12-18"), createdWindow("today", "", "", instant));
  assert.throws(() => createdWindow("custom", "2026-02-30", "2026-03-20"));
  assert.throws(() => createdWindow("custom", "2026-12-19", "2026-12-18"));
});

test("CRM import validation, deduplication and safe CSV output", () => {
  const input = pastedValues("+977 980-000-0001\n009779800000001,9800000002 9800000003\tbad\n०१४१२३४५६");
  assert.deepEqual(classify(input).map(r => r.status), ["ready","duplicate","ready","ready","invalid","ready"]);
  assert.equal(normalizePhone("9779800000001"), "9800000001");
  for (const n of ["+919800000001", "980000000", "9e9", "1234567890", "=123", "98000000010"]) assert.equal(normalizePhone(n), "");
  assert.equal(csvLine(["014123456","=1+1",'a"b',"\t@f"]), '"014123456","\'=1+1","a""b","\'\t@f"\r\n');
});

test("ZIP parts preserve original bytes, bound concurrency and report missing images", async t => {
  const bytes = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  let pending = 0, peak = 0;
  t.mock.method(globalThis, "fetch", async url => {
    assert.ok(url.startsWith("/gh-command/certificate/image?code="));
    peak = Math.max(++pending, peak);
    await new Promise(resolve => setImmediate(resolve));
    pending--;
    return url.endsWith("missing") ? new Response(null, { status: 404 }) :
      new Response(bytes, { headers: { "content-type": "image/png" } });
  });
  const records = Array.from({length: 1001}, (_, i) => ({ name: "../CON:*", certificate_code: i ? "ABC" : "missing" }));
  let final;
  const names = new Set();
  await certificateZip(records, new AbortController().signal, v => { final = v; }, async blob => {
    for (const [name, data] of Object.entries(unzipSync(new Uint8Array(await blob.arrayBuffer())))) {
      assert.doesNotMatch(name, /[\\/:*?<>|]/);
      names.add(name);
      assert.deepEqual(data, bytes);
    }
  }, undefined, 3200);
  assert.equal(names.size, 1000);
  assert.equal(peak, 4);
  assert.equal(final.failures.length, 1);
  assert.ok(final.parts > 1);
  const written = [];
  let closed = false;
  await certificateZip(records.slice(1, 8), new AbortController().signal, () => {}, assert.fail, {
    async write(chunk) { written.push(chunk); }, async close() { closed = true; }, async abort() { assert.fail(); },
  });
  assert.equal(closed, true);
  assert.equal(Object.keys(unzipSync(Buffer.concat(written))).length, 7);
});
