// Run after an isolated build with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55442.
// Real Next routes, signed guest cookie and proof upload against synthetic HTTP fixtures.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import puppeteer from "puppeteer";
const origin = "http://localhost:3217";
const id = "11111111-1111-4111-8111-111111111111";
const order = {
  id, full_name: "Test Learner", email: "qa@example.test", whatsapp_number: "9800000000",
  bill_no: 14, order_name: "Synthetic Engineering", order_type: "Online Course",
  enrollment_id: id, leads_id: null, status: "verified", locked_price: 1000.25,
  paid_amount: 200, remaining_amount: 800.25, pending_amount: 0,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z",
};
let allowed = true, uploads = 0, submissions = 0, reservations = 0, state = "remaining";
const fixture = createServer(async (req,res) => {
  const path = new URL(req.url,origin).pathname;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const json = value => { res.setHeader("content-type","application/json"); res.end(JSON.stringify(value)); };
  if (path.endsWith("/consume_checkout_rate_limit")) return json(true);
  if (path.endsWith("/verify_guest_order_access")) return json(allowed);
  if (path.endsWith("/orders_v2")) return json([order]);
  if (path.endsWith("/enrollments_v2") || path.endsWith("/physical_leads"))
    return json([{is_confirmed:true,created_at:order.created_at,status:"deposit_paid",batch_no:4,course_batches_v2:{batch_no:4}}]);
  if (path.endsWith("/checkout_service_state")) return json(state);
  if (path.startsWith("/storage/v1/object/order-proofs/")) {
    assert.equal(body.toString("ascii",8,12),"WEBP");
    uploads++;
    return json({Key:path});
  }
  if (path.endsWith("/submit_checkout_payment_proof")) {
    const args = JSON.parse(body);
    assert.equal(args.target_order,id);
    assert.equal(args.quoted_amount,800.25);
    assert.equal(args.expected_version,order.updated_at);
    assert.equal(args.checkout_hash.length,64);
    submissions++;
    order.pending_amount = 800.25;
    return json(800.25);
  }
  if (path.includes("reserve_")) reservations++;
  return json([]);
});
fixture.listen(55442,"127.0.0.1");
await once(fixture,"listening");
const server = spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3217"],{
  windowsHide:true,stdio:"inherit",env:{...process.env,VERCEL:"1",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:55442",
    NEXT_PUBLIC_SUPABASE_ANON_KEY:"local-anon",SUPABASE_SERVICE_ROLE_KEY:"local-service",
    GUEST_CHECKOUT_SECRET:randomBytes(32).toString("hex"),NEXT_TELEMETRY_DISABLED:"1"},
});
let browser, page;
try {
  for (let i=0;i<60;i++) {
    if (server.exitCode!==null) throw Error("Test server exited");
    if (await fetch(origin+"/logo.png",{signal:AbortSignal.timeout(1500)}).catch(()=>null)) break;
    await delay(500);
  }
  browser = await puppeteer.launch();
  page = await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.setRequestInterception(true);
  page.on("request",r=>{
    if (r.url().startsWith(origin+"/")) {
      if (r.url().includes("/api/dashboard/checkout")) reservations++;
      return r.continue({headers:{...r.headers(),"x-vercel-forwarded-for":"127.0.0.1"}});
    }
    return /^(data|blob):/.test(r.url()) ? r.continue() : r.abort();
  });
  page.on("pageerror",e=>console.error(e.message));
  const go = path => page.goto(origin+path,{waitUntil:"domcontentloaded"});
  const record = "/customer-record/"+id;
  const checkout = "/order?order_id="+id+"&payment_mode=remaining";
  await go(record);
  await page.waitForSelector(".ar-message a");
  assert.equal(await page.evaluate(async()=> (await fetch("/api/guest-session",{method:"POST"})).status),200);
  await go("/invoice/"+id);
  await page.waitForSelector(".ar-payment a");
  assert.equal(await page.$eval(".ar-payment a",a=>a.getAttribute("href")),checkout);
  await page.emulateMediaType("print");
  assert.equal(await page.$eval(".ar-payment",a=>getComputedStyle(a).display),"none");
  await page.emulateMediaType("screen");
  await page.setViewport({width:375,height:812,isMobile:true});
  Object.assign(order,{order_type:"Physical Class",leads_id:id,enrollment_id:null});
  await go(record);
  await page.waitForSelector(".ar-payment a");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await page.click(".ar-payment a");
  await page.waitForSelector("#dropzone-file");
  for(const field of ["fullName","email","contactNumber"]) assert.ok(await page.$eval("#"+field,e=>e.readOnly));
  assert.match(await page.evaluate(()=>document.body.innerText),/800\.25/);
  const post = (quote,version) => page.evaluate(async (id,quote,version)=>
    (await fetch("/api/dashboard/order/proof?id="+id+"&quoted="+quote,{method:"POST",headers:{"X-Remaining-Version":version,"Content-Type":"image/webp"},body:"malformed"})).status,id,quote,version);
  assert.equal(await post(1,order.updated_at),409);
  assert.equal(await post(800.25,"old"),409);
  assert.equal(await post(800.25,order.updated_at),415);
  assert.equal(uploads,0);
  await (await page.$("#dropzone-file")).uploadFile("public/logo.png");
  await page.click("#agreeRefund");
  await page.click("#agreePrivacy");
  const proof = page.waitForResponse(r=>r.url().includes("/order/proof?"));
  await page.click("button:not(:disabled) ::-p-text(Submit payment proof)");
  assert.equal((await proof).status(),200);
  assert.equal(await post(800.25,order.updated_at),409);
  assert.deepEqual([uploads,submissions],[1,1]);
  await page.waitForSelector('a[href="' + record + '"]');
  await page.click('a[href="' + record + '"]');
  await page.waitForSelector(".ar > [role=status]");
  assert.equal(await page.$(".ar-payment"),null);
  order.pending_amount=0;
  state="contact";
  await go(record);
  await page.waitForSelector("::-p-text(correct your booking details)");
  state="blocked";
  await go(record);
  await page.waitForSelector(".ar-paper");
  assert.equal(await page.$(".ar-payment"),null);
  order.remaining_amount=0;
  order.paid_amount=1000.25;
  await go(checkout);
  await page.waitForSelector("::-p-text(already been fully paid)");
  await go(checkout+"&order_id="+id);
  await page.waitForSelector("::-p-text(Invalid order reference)");
  allowed=false;
  await go(checkout);
  await page.waitForSelector("::-p-text(Sign in with the booking account)");
  assert.equal(reservations,0);
  console.log("Browser, guest authorization, protected routes and proof submission passed");
} catch(error) {
  if(page) console.error((await page.evaluate(()=>document.body.innerText).catch(()=>"")).slice(0,400));
  throw error;
} finally {
  await browser?.close();
  server.kill();
  fixture.closeAllConnections();
  fixture.close();
}
