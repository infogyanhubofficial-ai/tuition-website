-- Isolated fixtures only. A sequence may advance even when rolled back.
begin;
do $$
declare
  c integer; c2 integer; old_row public.crm_leads; refreshed public.crm_leads; old_order public.orders_v2;
  phone1 text := '9800040041'; phone2 text := '9800040042'; phone3 text := '9800040043';
begin
  if current_database() not in ('ghpreview','release39test') then raise exception 'Use isolated fixtures'; end if;
  select min(id),max(id) into c,c2 from public.syllabi_v2;
  assert c<>c2;
  assert not has_function_privilege('anon','public.import_crm_040(integer,text[],boolean)','execute');
  assert not has_function_privilege('authenticated','public.change_order_operation_040(uuid,text,bigint)','execute');
  assert not has_table_privilege('authenticated','public.order_operations','select');
  assert (select result from public.import_crm_040(c,array[phone1],true))='ready';
  assert (select result from public.import_crm_040(c,array[phone1],false))='added';
  assert (select result from public.import_crm_040(c2,array[phone1],false))='added';
  update public.crm_leads set created_at=now()-interval '15 days',lead_status='interested',name='Protected',
    call_notes='[{"note":"original"}]',payment_status='paid',priority='high',follow_up_date=current_date
    where phone_number=phone1 and course_id=c returning * into old_row;
  assert (select result from public.import_crm_040(c,array['+977 '||phone1],false))='recent';
  assert (select to_jsonb(l) from public.crm_leads l where id=old_row.id)=to_jsonb(old_row);
  update public.crm_leads set created_at=now()-interval '16 days',phone_number='+977 '||phone1
    where id=old_row.id returning * into old_row;
  assert (select result from public.import_crm_040(c,array[phone1],true))='refresh';
  assert (select result from public.import_crm_040(c,array[phone1],false))='refreshed';
  assert (select result from public.import_crm_040(c,array[phone1],false))='recent';
  select * into refreshed from public.crm_leads where id=old_row.id;
  assert refreshed.created_at=old_row.created_at and refreshed.effective_import_at>old_row.created_at;
  assert refreshed.lead_status='new' and refreshed.name=old_row.name and refreshed.payment_status='paid';
  assert refreshed.priority=old_row.priority and refreshed.follow_up_date=old_row.follow_up_date;
  assert jsonb_array_length(refreshed.call_notes)=2 and refreshed.call_notes->0=old_row.call_notes->0;
  assert refreshed.call_notes->1->>'note' like '%Add Numbers%';
  assert refreshed.id in (select id from public.crm_leads where deleted_at is null order by effective_import_at desc,id desc limit 2000);
  insert into public.crm_leads(course_id,phone_number,deleted_at) values(c,phone2,now());
  assert (select result from public.import_crm_040(c,array[phone2],false))='protected';
  insert into public.crm_leads(course_id,phone_number) values(c,phone3),(c,'977'||phone3);
  assert (select result from public.import_crm_040(c,array[phone3],false))='protected';
  select * into old_order from public.orders_v2 where not deleted and id not in (select order_id from public.order_operations) limit 1;
  if found then
    assert public.change_order_operation_040(old_order.id,'confirmed',0)=1;
    assert public.change_order_operation_040(old_order.id,'pending',0) is null;
    assert public.change_order_operation_040(old_order.id,'pending',1)=2;
    assert (select to_jsonb(o) from public.orders_v2 o where id=old_order.id)=to_jsonb(old_order);
    assert (select jsonb_array_length(history) from public.order_operations where order_id=old_order.id)=2;
  end if;
  assert public.crm_moderation_040('all','all',null,0)->>'total' is not null;
  assert jsonb_typeof(public.crm_duplicates_040(0)->'rows')='array';
  raise notice 'PASS 040 imports, recency, permissions, order isolation and review';
end $$;
rollback;
