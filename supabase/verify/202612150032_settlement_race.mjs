import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";

const exec = promisify(execFile);
const psql = process.platform === "win32" ? "C:/Program Files/PostgreSQL/19/bin/psql.exe" : "psql";
const env = { ...process.env };
for (const key of Object.keys(env)) if (key.startsWith("PG")) delete env[key];

async function sql(query) {
  const { stdout } = await exec(psql, [
    "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
    "-h", "127.0.0.1", "-p", "55481", "-U", "postgres", "-d", "gyanhub_upgrade_32",
    "-c", query,
  ], { env, windowsHide: true });
  return stdout.trim();
}

const batch = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const course = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
assert.equal(await sql("select inet_server_addr()='127.0.0.1' and inet_server_port()=55481 and exists " +
  "(select from public.course_batches_v2 where id='" + batch + "' and course_name='Synthetic')"), "t");


const key = randomUUID();
await sql(`select public.create_desk_admission('${key}','online','1',1,'${batch}',
  '${key}','0123456789','${key}@example.org',1000,100,'',false)`);
const [id, admission] = (await sql(`select o.id,e.id from public.orders_v2 o
  join public.enrollments_v2 e on o.enrollment_id=e.id where e.full_name='${key}'`)).split('|');
const race = async (query) => {
  const attempts = await Promise.allSettled([sql(query), sql(query)]);
  assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
  assert.match(attempts.find(a => a.status === "rejected").reason.stderr, /40001/);
};
const stamp = async () => sql(`select updated_at from public.orders_v2 where id='${id}'`);
const retry = `begin; set local role service_role; select public.report_desk_payment(
 'online','${admission}','${id}','${await stamp()}','${randomUUID()}',50);select pg_sleep(0.2);commit`;
await Promise.all([sql(retry),sql(retry)]);
assert.equal(await sql(`select pending_amount=150 from public.orders_v2 where id='${id}'`),"t");
console.log("PASS same-key concurrent retries counted once");
await race(`begin; set local role service_role; select public.report_desk_payment(
 'online','${admission}','${id}','${await stamp()}',gen_random_uuid(),150);select pg_sleep(0.2);commit`);
console.log("PASS concurrent payment reports");
await race(`begin; set local role service_role; select public.moderate_desk_admission('${id}','${await stamp()}',
 '{"id":"${admission}","name":"${key}","email":"${key}@example.org","phone":"0123456789","batch":"${batch}","confirmed":false}',
 0,300,true,'verify','confirm',1000,null,'${key}','${key}@example.org','0123456789',null,null,'Synthetic');
 select pg_sleep(0.2);commit`);
console.log("PASS concurrent approvals");
await race(`begin; set local role service_role; select public.settle_desk_commissions(
 '[{"id":"${admission}","version":"${await stamp()}"}]');select pg_sleep(0.2);commit`);
assert.equal(await sql(`select paid_amount=300 and pending_amount=0
 and regexp_count(notes,'Commission paid to Priya Mam')=1
 from public.orders_v2 where id='${id}'`),"t");
console.log("PASS concurrent settlement and student totals");
