-- Only use a disposable schema with synthetic syllabi. Sequences advance.
begin;
do $$
declare
  batch uuid; enrollment uuid; course uuid; lead uuid; online_order uuid; physical_order uuid;
  snapshot jsonb; doc jsonb; tax_total numeric;
begin
  if inet_server_addr() <> '127.0.0.1'::inet or current_database() <> 'ghpreview'
    then raise exception 'isolated fixture required'; end if;
  assert not has_function_privilege('anon','public.desk_invoice(uuid,uuid,text)','execute');
  assert not has_function_privilege('authenticated','public.desk_invoice(uuid,uuid,text)','execute');
  insert into online_courses_v2(syllabus_id,name) select min(id),'Synthetic' from syllabi_v2 on conflict do nothing;
  insert into course_batches_v2(batch_no,course_name,syllabus_id)
    values(81,'Synthetic',(select min(id) from syllabi_v2)) returning id into batch;
  insert into enrollments_v2(batch_id,full_name,whatsapp_number,is_confirmed)
    values(batch,'Example','9800000000',true) returning id into enrollment;
  insert into orders_v2(order_type,order_name,locked_price,paid_amount,pending_amount,enrollment_id)
    values('Online Course','Synthetic',24500.75,10000.25,2000,enrollment) returning id into online_order;
  select to_jsonb(o) into snapshot from orders_v2 o where id=online_order;
  doc := desk_invoice(online_order,enrollment,'online');
  assert doc->>'bill_no'=snapshot->>'bill_no';
  assert (doc->>'remaining_amount')::numeric=14500.50 and (doc->>'paid_amount')::numeric=10000.25;
  assert (doc->>'pending_amount')::numeric=2000;
  assert desk_invoice(online_order,gen_random_uuid(),'online') is null;
  assert desk_invoice(online_order,enrollment,'physical') is null;
  insert into physicalcourses(price,title,category) values(500,'Synthetic','Professional Training') returning id into course;
  insert into physical_leads(course_id,course_price,category,full_name,phone,course_code,course_title)
    values(course,500,'Professional Training','Test','9800000001','TA','Synthetic') returning id into lead;
  select id into physical_order from orders_v2 where leads_id=lead and not deleted;
  assert desk_invoice(physical_order,lead,'physical') is not null;
  update physical_leads set status='cancelled' where id=lead;
  assert desk_invoice(physical_order,lead,'physical') is null;
  insert into vat_bills(customer_name,description,type,unit_price)
    values('Synthetic','Test','Services',100) returning grand_total into tax_total;
  assert tax_total=113;
  assert (select to_jsonb(o) from orders_v2 o where id=online_order)=snapshot;
  insert into orders_v2(order_type,order_name,enrollment_id,deleted) values('Online Course','Archived',enrollment,true) returning id into online_order;
  assert desk_invoice(online_order,enrollment,'online') is null;
end $$;
rollback;
