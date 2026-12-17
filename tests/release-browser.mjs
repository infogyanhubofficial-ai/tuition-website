// Run with a local production build on port 3217. Anonymous public GETs only.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import puppeteer from "puppeteer";

const base = "http://127.0.0.1:3217";
const browser = await puppeteer.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on("request", request => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) return request.abort();
    return request.continue();
  });
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(base, { waitUntil: "networkidle2" });
  await wait(10500);
  assert.equal(await page.$("dialog[open]"), null);
  const help = await page.waitForSelector("button::-p-text(Course help & offers)");
  await help.focus();
  await page.keyboard.press("Enter");
  const dialog = await page.waitForSelector("dialog[open]");
  for (const label of ["Online Courses", "Physical Classes", "Recordings", "View Certificate", "Contact Administration"]) {
    assert.ok((await dialog.evaluate(el => el.innerText)).includes(label), label);
  }
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert.ok(await help.evaluate(el => document.activeElement === el));

  await page.goto(base + "/onlinecourse", { waitUntil: "networkidle2" });
  const sort = await page.waitForSelector("select:has(option[value=price_low])");
  let ascending;
  for (const direction of ["price_low", "price_high"]) {
    await sort.select(direction);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const prices = await page.$$eval("article", cards => cards.map(card => {
      const fee = [...card.querySelectorAll("span:not(.line-through)")].find(
        el => /^NPR\s[\d,]+$/.test(el.textContent.trim())
      );
      return Number(fee?.textContent.replace(/\D/g, ""));
    }));
    assert.ok(prices.length >= 2 && prices.every(Number.isFinite));
    if (direction === "price_low") {
      ascending = prices;
      assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
    } else {
      assert.deepEqual(prices, [...ascending].reverse());
    }
  }
  assert.deepEqual(errors, []);
  console.log("Course help and catalogue checks passed.");
} finally {
  await browser.close();
}
