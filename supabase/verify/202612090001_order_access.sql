begin transaction read only;
select to_regprocedure('public.reserve_learning_order(text,uuid,text,text,text,uuid,text)') as booking_function, to_regprocedure('public.student_learning_batches()') as student_batches;
select has_table_privilege('anon','public.orders_v2','TRUNCATE') as visitor_truncate, has_column_privilege('anon','public.recordings','recording_link','SELECT') as visitor_media, has_table_privilege('anon','public.orders_syllabus_15_export','SELECT') as visitor_export;
select rolname, has_function_privilege(rolname,'public.reserve_learning_order(text,uuid,text,text,text,uuid,text)','execute') as reserve_directly from pg_roles where rolname in ('anon','authenticated','service_role');
select tablename,policyname,cmd,permissive from pg_policies where tablename in ('orders_v2','enrollments_v2','physical_leads','crm_leads','objects') order by 1,2;
select id,public from storage.buckets where id in ('certificates','order-proofs','others','VATBILLS');
rollback;
