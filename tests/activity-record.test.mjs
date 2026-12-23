import test from "node:test";
import assert from "node:assert/strict";
import {
  describeRecord,
  recordDate,
  recordPath,
  npr,
} from "../lib/activity-record.ts";

const order = Object.freeze({
  id: crypto.randomUUID(),
  order_type: "Online Course",
  created_at: "2026-12-19T18:30:00Z",
  locked_price: 1000.25,
  remaining_amount: 1000.25,
  pending_amount: 0,
  paid_amount: 0,
  service: { confirmed: true },
});
test("Independent admission, verified amounts and pending submissions", () => {
  for (const [paid_amount, remaining_amount, pending_amount, payment] of [
    [0, 1000.25, 0, "Unpaid"],
    [0, 1000.25, 1000.25, "Unpaid"],
    [200, 800.25, 500, "Partially Paid"],
    [1000.25, 0, 0, "Fully Paid"],
  ]) {
    const record = describeRecord({
      ...order,
      paid_amount,
      remaining_amount,
      pending_amount,
    });
    assert.equal(record.status, "Confirmed");
    assert.equal(record.payment, payment);
  }
  assert.equal(
    describeRecord({
      ...order,
      bill_no: 2682,
      order_type: "recording",
      order_name: "Civil Engineering Bundle",
    }).category,
    "Course package",
  );
  assert.equal(npr(1000.25), "NPR 1,000.25");
  assert.equal(recordDate(order.created_at), "20 Dec 2026");
  assert.equal(
    describeRecord({ ...order, service: { cancelled: true, confirmed: true } })
      .status,
    "Cancelled",
  );
  assert.equal(
    describeRecord({ ...order, service: { confirmed: false } }).status,
    "Pending",
  );
});
test("Only known activity dates and applicable service fields", () => {
  for (const [order_type, mode] of [
    ["Physical Class", "In person"],
    ["recording", "Self-paced"],
    ["Package", null],
    ["Other", null],
  ]) {
    const r = describeRecord({ ...order, order_type, service: null });
    assert.equal(r.mode, mode);
    assert.equal(r.status, "Unavailable");
    assert.equal(r.history.length, 1);
    assert.equal(r.number, "GH-AR-" + order.id);
  }
});
test("Record links preserve desk context without granting access", () => {
  assert.equal(recordPath(order.id), "/customer-record/" + order.id);
  assert.equal(
    recordPath(order.id, "online", "abc", true),
    recordPath(order.id) + "?desk=online&booking=abc&source=admissions",
  );
});
