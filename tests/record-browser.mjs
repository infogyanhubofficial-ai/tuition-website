import puppeteer from "puppeteer";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const before = process.argv.includes("--before");
const base = process.env.RECORD_TEST_ORIGIN || "http://localhost:3217";
const id = "11111111-1111-4111-8111-111111111111";
const booking = "22222222-2222-4222-8222-222222222222";
const order = {
  id,
  bill_no: 2682,
  full_name: "Asha Example",
  email: "asha@example.test",
  whatsapp_number: "+977 0000000000",
  order_type: "Online Course",
  order_name: "Structural Analysis and Design",
  locked_price: 24500.75,
  paid_amount: 10000.25,
  pending_amount: 2000,
  remaining_amount: 14500.5,
  status: "pending",
  created_at: "2026-12-07T06:00:00Z",
  service: { confirmed: true, batch: 37, created: "2026-12-06T04:00:00Z" },
};
const dir = resolve(process.env.RECORD_TEST_OUTPUT || "../gh-samples");
await (await import("node:fs/promises")).mkdir(dir, { recursive: true });
const browser = await puppeteer.launch();
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1350 });
  await page.setRequestInterception(true);
  let endpoint;
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (
      [
        "/api/dashboard/order",
        "/api/admissions/invoice",
        "/gh-command/invoice",
      ].includes(u.pathname)
    ) {
      endpoint = u.pathname;
      return r.respond({
        contentType: "application/json",
        body: JSON.stringify(order),
      });
    }
    if (r.method() !== "GET") return r.abort();
    return r.continue();
  });
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto(base + "/invoice/" + id + "?desk=online&booking=" + booking, {
    waitUntil: "networkidle2",
    timeout: 90000,
  });
  await page.waitForSelector("::-p-text(Asha Example)");
  await page.screenshot({
    path: dir + (before ? "/before.png" : "/after.png"),
    fullPage: true,
  });
  if (!before) {
    assert.equal(endpoint, "/gh-command/invoice");
    const client = await page.createCDPSession();
    await client.send("Page.setDownloadBehavior", {
      behavior: "allow",
      downloadPath: dir,
    });
    await page.pdf({
      path: dir + "/print.pdf",
      printBackground: true,
      preferCSSPageSize: true,
    });
    await page.setViewport({
      width: 375,
      height: 812,
      isMobile: true,
      deviceScaleFactor: 1,
    });
    await page.goto(base + "/customer-record/" + id, {
      waitUntil: "networkidle2",
    });
    assert.equal(endpoint, "/api/dashboard/order");
    await page.waitForSelector(".ar-paper");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      375,
    );
    await page.screenshot({ path: dir + "/mobile.png", fullPage: true });
    const content = await page.$eval("article", (e) => e.innerText);
    for (const term of [
      "Partially Paid",
      "Confirmed",
      "Payment Under Verification",
      "14,500.50",
      "10,000.25",
      "24,500.75",
      "2,000.00",
      "not a tax invoice",
    ])
      assert.ok(content.includes(term), term);
    await page.click(".ar nav button:last-child");
    await page.waitForFunction(
      () => !document.querySelector(".ar nav button:last-child").disabled,
    );
    assert.deepEqual(
      await page.$$eval(".ar [role=status]", nodes => nodes.map(node => node.textContent)),
      ["Payment under review. Please do not pay again."],
    );
    assert.equal(await page.$(".ar-payment"), null);
    const { stat } = await import("node:fs/promises");
    await new Promise((r) => setTimeout(r, 800));
    assert.ok(
      (await stat(dir + "/GyanHub-Activity-Record-GH-AR-2682.pdf")).size >
        20000,
    );
    order.email = null;
    order.order_name = "Engineering ".repeat(15);
    order.full_name = "LongName".repeat(13);
    order.order_type = "Physical Class";
    await page.goto(
      base +
        "/customer-record/" +
        id +
        "?desk=physical&booking=" +
        booking +
        "&source=admissions",
      { waitUntil: "networkidle2" },
    );
    assert.equal(endpoint, "/api/admissions/invoice");
    await page.waitForSelector(".ar-paper");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      375,
    );
    await page.screenshot({ path: dir + "/long.png", fullPage: true });
    for (const [type, paid, pending, label] of [
      ["recording", 24500.75, 0, "Fully Paid"],
      ["Package", 0, 0, "Unpaid"],
      ["Online Course", 0, 500, "Payment Under Verification"],
    ]) {
      Object.assign(order, {
        order_type: type,
        paid_amount: paid,
        pending_amount: pending,
        remaining_amount: 24500.75 - paid,
        service: null,
      });
      await page.goto(base + "/customer-record/" + id, {
        waitUntil: "networkidle2",
      });
      await page.waitForSelector(".ar-paper");
      assert.ok(
        (await page.$eval("article", (e) => e.innerText)).includes(label),
      );
    }
    console.log("Record browser checks passed");
  }
} finally {
  await browser.close();
}
