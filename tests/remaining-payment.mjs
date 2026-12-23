// Use a fresh disposable PostgreSQL cluster, never a shared database.
// initdb -D <empty-dir> -U postgres -A trust, start loopback-only on port 55441.
// Put psql on PATH. This creates a dedicated test database and cluster roles.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const run = promisify(execFile);
const db = "gh_remaining_" + process.pid;
async function sql(query, database = db) {
  const result = await run("psql", ["-XqAtw", "-h", "127.0.0.1", "-p", "55441", "-U", "postgres",
    "-d", database, "-v", "ON_ERROR_STOP=1", "-c", query], {timeout: 15000});
  return result.stdout.trim().replaceAll("\r\n", "\n");
}
const migration = name => readFileSync("supabase/migrations/" + name + ".sql", "utf8");
const id = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";
const version = "'2026-01-01T00:00:00Z'";
const proof = (account = "'" + owner + "'", amount = 800.25, stamp = version, hash = "null") =>
  "select public.submit_checkout_payment_proof('" + id + "'," + account + "," + hash + "," + amount + ",gen_random_uuid()," + stamp + ")";
const state = "select public.checkout_service_state('" + id + "'," + version + ")";
assert.equal(await sql("select inet_server_addr()='127.0.0.1'::inet and not exists(select from pg_database where not datistemplate and datname <> 'postgres')", "postgres"), "t");
await sql("create database " + db, "postgres");
try {
  await sql(`
    do $$ begin
      if not exists(select from pg_roles where rolname='anon') then
        create role anon; create role authenticated; create role service_role;
      end if;
    end $$;
    create schema auth;
    create table auth.users(id uuid,email text,email_confirmed_at timestamptz);
    create table orders_v2(id uuid primary key,bill_no integer default 10,user_id uuid,order_type text,order_name text default 'Synthetic',
      enrollment_id uuid,leads_id uuid,locked_price numeric(10,2) default 1000.25,paid_amount numeric(10,2) default 200,
      remaining_amount numeric(10,2) generated always as (locked_price-paid_amount) stored,
      pending_amount numeric default 0,status text default 'verified',deleted boolean default false,
      email text default 'qa@example.test',full_name text default 'Test Learner',whatsapp_number text default '9800000000',
      created_at timestamptz default now(),updated_at timestamptz default ${version},notes text,payment_screenshots text[] default '{old}');
    create table course_batches_v2(id uuid,start_datetime timestamptz);
    create table enrollments_v2(id uuid,user_id uuid,email text,batch_id uuid,is_confirmed boolean,deleted boolean);
    create table physicalcourses(id uuid);
    create table physical_leads(id uuid,course_id uuid,batch_no int,status text,email text,is_confirmed boolean,deleted boolean,updated_at timestamptz,discount_price numeric,booking_amount numeric);
    create table guest_checkout_sessions(order_id uuid,session_hash text,expires_at timestamptz,revoked_at timestamptz);
    create table desk_review_events(invoice uuid,resolution text);
    insert into orders_v2(id,user_id,order_type,enrollment_id) values ('${id}','${owner}','Online Course','${id}');
    insert into course_batches_v2 values ('${id}',now()+interval '1 day');
    insert into enrollments_v2 values ('${id}',null,'qa@example.test','${id}',true,false);
    insert into physicalcourses values ('${id}');
    insert into physical_leads values ('${id}','${id}',1,'deposit_paid','qa@example.test',true,false);
    insert into guest_checkout_sessions values ('${id}',repeat('a',64),now()+interval '1 hour',null);
    insert into auth.users values ('${owner}','qa@example.test',now());
  `);
  await sql(migration("202612100002_server_rpc_permissions").split("CREATE OR REPLACE FUNCTION public.my_checkout_orders")[0] + "commit;");
  await sql("CREATE OR REPLACE FUNCTION public.verify_guest_order_access" + migration("202612100003_guest_checkout").split("CREATE OR REPLACE FUNCTION public.verify_guest_order_access")[1].split("$function$;")[0] + "$function$;");
  await sql(migration("202612130020_crm_integrity").split("REVOKE ALL")[0] + "commit;");
  for (const file of ["202612100007_payment_policy_hardening","202612130011_registrar_verify","202612230042_remaining_payment_guard"]) await sql(migration(file));
  // Exercise the current Registrar wrapper, history formatter and physical balance trigger.
  const activity = migration("202612150031_desk_activity");
  const commission = migration("202612150032_commission");
  await sql(activity.slice(activity.indexOf("CREATE FUNCTION public.desk_fit_history"),activity.indexOf("-- Reception detail changes")));
  await sql(commission.slice(commission.indexOf("CREATE FUNCTION public.desk_invoice"),commission.indexOf("-- The definer of submit_desk_details")));
  await sql(commission.slice(commission.indexOf("CREATE FUNCTION public.require_closed_review"),commission.indexOf("ALTER FUNCTION public.edit_desk_order")));
  await sql(commission.slice(commission.indexOf("ALTER FUNCTION public.verify_desk_payment"),commission.lastIndexOf("NOTIFY pgrst")));
  const scenario = (changes, query = proof()) => sql("begin; " + changes + "; set local role service_role; " + query + "; rollback");
  assert.equal(await sql(state), "remaining");
  for (const change of [
    "update enrollments_v2 set deleted=true", "update enrollments_v2 set is_confirmed=false",
    "update orders_v2 set deleted=true", "update orders_v2 set pending_amount=20",
    "update orders_v2 set locked_price=1001", "update orders_v2 set paid_amount=locked_price",
    "update orders_v2 set email=null", "update orders_v2 set updated_at=now()",
    "update orders_v2 set leads_id=id", "update orders_v2 set enrollment_id=gen_random_uuid()",
    "insert into orders_v2(id,enrollment_id) select gen_random_uuid(),enrollment_id from orders_v2",
    "insert into desk_review_events select id,null from orders_v2",
    "update orders_v2 set notes='[Update Request]'",
  ]) assert.equal(await scenario(change), "", change);
  for (const q of [proof("gen_random_uuid()"),proof(undefined,100),proof(undefined,800.25,"null")]) assert.equal(await scenario("select 1 where false",q),"");
  const physical = "update orders_v2 set enrollment_id=null,leads_id=id,order_type='Physical Class'";
  assert.equal(await scenario(physical), "800.25");
  assert.equal(await scenario(physical+"; update physical_leads set status='cancelled'"), "");
  assert.equal(await sql("begin; "+physical+"; insert into desk_review_events select id,'approved' from orders_v2; "+
    proof()+"; select verify_desk_payment(id,pending_amount,updated_at,'verify') from orders_v2; "+
    "select count(*) from physical_leads where booking_amount=1000.25 and discount_price=1000.25; rollback"),
    "800.25\nt\n1");
  const guest = proof("null",800.25,version,"repeat('a',64)");
  const unown = "update orders_v2 set user_id=null";
  assert.equal(await scenario(unown,guest),"800.25");
  assert.equal(await scenario(unown),"800.25");
  assert.equal(await scenario(unown+"; update auth.users set email_confirmed_at=null"),"");
  for (const col of ["revoked_at","expires_at"]) assert.equal(await scenario(unown+"; update guest_checkout_sessions set "+col+"=now()",guest),"");
  for (const prefix of ["", physical+"; "]) assert.equal(await scenario(prefix+"update orders_v2 set paid_amount=0,status='pending'",proof(undefined,100,"null")),"100");
  assert.equal(await scenario("update orders_v2 set order_type='recording',enrollment_id=null,paid_amount=0",proof(undefined,1000.25,"null")),"1000.25");
  assert.equal(await sql("select has_function_privilege('anon','public.checkout_service_state(uuid,timestamptz)','execute') or has_function_privilege('service_role','public.submit_checkout_payment_proof_007(uuid,uuid,text,numeric,uuid)','execute') or has_function_privilege('authenticated','public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid,timestamptz)','execute')"),"f");
  const claim = () => sql("begin; set local role service_role; "+proof()+"; select pg_sleep(0.2); commit");
  assert.deepEqual((await Promise.all([claim(),claim()])).sort(),["","800.25"]);
  assert.equal(await sql("select count(*) from orders_v2 where paid_amount=200 and locked_price=1000.25 and pending_amount=800.25 and cardinality(payment_screenshots)=2 and payment_screenshots[1]='old'"),"1");
  const review = decision => sql("select verify_desk_payment(id,pending_amount,updated_at,'"+decision+"') from orders_v2");
  assert.equal(await review("reject"),"t");
  assert.equal(await sql(proof()),"");
  assert.equal(await sql(proof(undefined,800.25,"(select updated_at from orders_v2)")),"800.25");
  assert.equal(await review("verify"),"t");
  assert.equal(await sql("select count(*) from orders_v2 where remaining_amount=0 and pending_amount=0 and paid_amount=1000.25 and locked_price=1000.25"),"1");
  await sql("begin; drop function public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid,timestamptz); "+
    "alter function public.submit_checkout_payment_proof_007(uuid,uuid,text,numeric,uuid) rename to submit_checkout_payment_proof; "+
    "grant execute on function public.submit_checkout_payment_proof(uuid,uuid,text,numeric,uuid) to service_role; "+
    "drop function public.checkout_service_state(uuid,timestamptz); commit");
  assert.equal(await sql("select count(*) from orders_v2 where paid_amount=1000.25 and remaining_amount=0"),"1");
  console.log("Remaining payment SQL, authorization, race and verification passed");
} finally {
  await sql("drop database " + db, "postgres");
}
