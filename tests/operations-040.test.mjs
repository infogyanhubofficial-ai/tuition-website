import test from "node:test";
import assert from "node:assert/strict";
import { report, emptyFilters } from "../lib/manual-reports.ts";
import { classSchedules, nepalDay } from "../lib/nepal-schedule.ts";

const day = "2026-12-19";
const line = (category, amount, extra={}) => Object.freeze({
  category, amount, transaction_date: day, accounting_status: "CURRENT",
  syllabus_id: 1, batch_name: "Mangsir", is_accounting:true, ...extra,
});
const open = {accounting_status:"OUTSTANDING"};
const entries = Object.freeze([
  line("COURSE_INCOME",69250),line("COURSE_INCOME",13000,open),
  line("TUTOR_PAYMENT",10000),line("TUTOR_PAYMENT",25000,open),
  line("MARKETING",25280,{is_accounting:false}),line("MARKETING",100),
  line("RENT",800),line("SALARY",350),line("OFFICE_EXPENSE",50),
  line("MISCELLANEOUS",200,open),
  line("COURSE_INCOME",30750,{syllabus_id:2,batch_name:"Mangsir7"}),
  line("OWNER_WITHDRAWAL",5,{transaction_date:"2026-10-20"}),
]);
const view = (id,f={},sales=[],purchases=[]) => report(id,entries,[],{...emptyFilters,...f},day,
  d=>d.slice(0,7),sales,purchases);

test("04 carries prior CURRENT owner flow without accrued costs or ad allocations",()=>{
  const result=view("04",{from:day});
  assert.equal(result.metrics.Opening,"-5");
  assert.equal(result.metrics.Closing,"88,695");
  assert.equal(view("04").metrics["Dates below zero"],"1");
});
test("07 includes unpaid tutor commitments and excludes outstanding income",()=>{
  const result=view("07",{focus:"OUTSTANDING"});
  assert.equal(result.metrics["Cost / fees"],"50.54%");
  assert.equal(result.metrics["Unpaid share"],"71.43%");
});
test("08 uses settled book overhead and income",()=>{
  assert.equal(view("08").metrics["Share of income"],"1.20%");
  assert.equal(view("08",{focus:"RENT"}).metrics.Overhead,"800");
});
test("11 includes all settled fees and ranks course concentration",()=>{
  assert.equal(view("11").metrics["Leading share"],"69.25%");
  assert.equal(view("11").metrics["Top three"],"100.00%");
});
test("12 and 13 preserve distinct references, flag gaps and use ratios of sums",()=>{
  assert.equal(view("12",{focus:"Missing tutor"}).rows[0][1],"Mangsir7");
  assert.equal(view("13",{reference:"Mangsir"}).metrics.Return,"0.35x");
  assert.equal(view("13",{reference:"Mangsir7"}).metrics.Return,"—");
  assert.equal(view("13").metrics.Return,"1.57x");
});
const sales = [0,30,31,60,61,90,91].map(age=>({
  date:new Date(Date.parse(day)-age*86400000).toISOString().slice(0,10),
  payment_status:"unpaid",grand_total:113,verified_paid_amount:13,
  unverified_payment_amount:50,taxable_amount:100,vat_paid:false,
}));
test("15 uses verified money only and includes exact age boundaries",()=>{
  assert.deepEqual(view("15",{},sales).series.map(a=>a[1]),[200,200,200,100]);
  assert.equal(view("15",{subtype:"31–60"},sales).metrics.Balance,"200");
});
test("16 uses purchase flag and warns when empty",()=>{
  assert.match(view("16",{},sales).note,/No purchase/);
  const result=view("16",{},sales,[{date:day,total_amount:113,vat_amount:13,vat_paid:true}]);
  assert.equal(result.metrics.Difference,"78");
  assert.equal(result.metrics["Unmarked bills"],"7");
});
test("Nepal date rollover, active pointer, sequence fallback and absent schedule",()=>{
  const start_datetime="2026-12-19T18:15:00.000Z";
  assert.equal(nepalDay(new Date(start_datetime)),"2026-12-20");
  const a={syllabus_id:1,is_active:true};
  const batches=[{...a,batch_no:1,start_datetime:null},{...a,batch_no:2,start_datetime},
    {...a,batch_no:3,is_active:false,start_datetime:null}];
  assert.equal(classSchedules([a],batches).get(1),"Poush 5");
  assert.equal(classSchedules([{...a,active_batch_no:1}],batches).size,0);
  assert.equal(classSchedules([{...a,is_active:false}],batches).size,0);
});
