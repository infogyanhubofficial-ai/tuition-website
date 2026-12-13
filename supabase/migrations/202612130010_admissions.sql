begin;

-- No student details in the replay ledger. A failed transaction leaves no key.
create table public.admission_requests (
  request_id uuid primary key,
  fingerprint bytea not null,
  created_at timestamptz not null default now()
);
alter table public.admission_requests enable row level security;
revoke all on public.admission_requests from public, anon, authenticated, service_role;

create function public.create_desk_admission(
  request_id uuid, kind text, course text, batch_no integer, batch_id uuid,
  learner text, phone text, address text, fee numeric, reported numeric, note text,
  registrar boolean default false
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  physical public.physicalcourses%rowtype;
  item uuid;
  admission uuid;
  title text;
  digits text;
  digest_value bytea;
  linked public.orders_v2%rowtype;
begin
  address := lower(nullif(btrim(address),''));
  learner := btrim(learner);
  phone := btrim(phone);
  digits := regexp_replace(phone,'[^0-9]','','g');
  note := btrim(coalesce(note,''));
  if registrar is null or request_id is null or kind is null or kind not in ('online','physical')
    or course is null or batch_no is null or batch_no < 1
    or learner is null or learner !~ '[^[:space:]]' or length(learner)>254
    or phone is null or phone !~ '^[+]?[0-9 ().-]+$' or length(phone)>40
    or length(digits) not between 7 and 15
    or (kind='online' and (address is null or batch_id is null))
    or (kind='physical' and batch_id is not null)
    or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or address in ('unknown@gmail.com','student@example.com') or length(address)>254
    or fee is null or reported is null or fee not between 0 and 99999999.99
    or reported not between 0 and fee or fee<>round(fee,2) or reported<>round(reported,2)
    or length(note)>2000 then
    raise exception 'Invalid admission' using errcode='22023';
  end if;

  digest_value := sha256(convert_to(jsonb_build_array(kind,course,batch_no,batch_id,
      learner,phone,address,fee,reported,note,registrar)::text,'UTF8'));
  insert into public.admission_requests values(request_id,digest_value,now())
    on conflict do nothing;
  if not found then
    if exists(select from public.admission_requests r where r.request_id=create_desk_admission.request_id
      and r.fingerprint=digest_value) then return true; end if;
    raise exception 'Conflicting retry' using errcode='23505';
  end if;

  note := case when registrar then null
               when note='' then 'Added by Priya Mam'
               else 'Added by Priya Mam — '||note end;
  item := case when kind='online' then batch_id else course::uuid end;
  -- Share the website reservation lock for email owners. Also serialize walk-ins
  -- with and without email for the same normalized phone + name.
  if address is not null then
    perform pg_advisory_xact_lock(hashtextextended(kind||item::text||address,0));
  end if;
  if kind='online' then
    select c.name into strict title from public.online_courses_v2 c
      join public.course_batches_v2 b on b.syllabus_id=c.syllabus_id
      where b.id=item and b.batch_no=create_desk_admission.batch_no
        and c.syllabus_id=course::integer for share of b,c;
    if exists(select from public.enrollments_v2 e where not e.deleted and e.batch_id=item
      and lower(btrim(e.email))=address) then
      raise exception 'Existing enrollment' using errcode='23505';
    end if;
    insert into public.enrollments_v2(batch_id,full_name,email,whatsapp_number,is_confirmed)
      values(item,learner,address,phone,false) returning id into admission;
    insert into public.orders_v2(enrollment_id,order_type,order_name,full_name,email,
        whatsapp_number,locked_price,paid_amount,pending_amount,status,notes)
      values(admission,'Online Course',title,learner,address,phone,fee,0,reported,'pending',note);
    select * into strict linked from public.orders_v2 o where o.enrollment_id=admission;
  else
    select * into strict physical from public.physicalcourses c where c.id=item for share;
    if physical.batch_no is distinct from batch_no and not exists(
        select from public.physical_leads p where p.course_id=item and not p.deleted
          and p.batch_no=create_desk_admission.batch_no) then
      raise exception 'Unknown batch' using errcode='22023';
    end if;
    digits := regexp_replace(digits,'^977([0-9]{10})$','\1');
    perform pg_advisory_xact_lock(hashtextextended(item::text||digits||lower(learner),1));
    if exists(select from public.physical_leads p where not p.deleted and p.course_id=item
      and p.batch_no=create_desk_admission.batch_no and
      (lower(btrim(p.email))=address or (lower(btrim(p.full_name))=lower(learner)
        and regexp_replace(regexp_replace(p.phone,'[^0-9]','','g'),'^977([0-9]{10})$','\1')=digits))) then
      raise exception 'Existing lead' using errcode='23505';
    end if;
    insert into public.physical_leads(course_id,course_code,course_title,category,full_name,
        phone,email,office_location,course_price,discount_price,booking_amount,source,status,
        batch_no,remarks,is_confirmed)
      values(item,coalesce(physical.course_code,''),physical.title,physical.category,learner,
        phone,address,coalesce(physical.location,'Kathmandu'),physical.price,fee,reported,
        'Walk-in','booked',batch_no,note,false) returning id into admission;
    -- Missing or extra trigger output must abort the entire request.
    select * into strict linked from public.orders_v2 o where o.leads_id=admission for update;
    if linked.status is distinct from 'pending' or linked.paid_amount<>0 or linked.pending_amount<>0 then
      raise exception 'Unexpected initial order';
    end if;
    update public.orders_v2 set locked_price=fee,pending_amount=reported,notes=note
      where id=linked.id returning * into strict linked;
  end if;
  if linked.deleted or linked.status is distinct from 'pending' or linked.paid_amount<>0
    or linked.user_id is not null or linked.email is distinct from address
    or linked.whatsapp_number is distinct from phone or linked.full_name is distinct from learner
    or linked.pending_amount<>reported or linked.locked_price<>fee
    or (kind='online' and (linked.leads_id is not null or linked.order_type<>'Online Course'))
    or (kind='physical' and (linked.enrollment_id is not null or linked.order_type<>'Physical Class'
      or linked.leads_id is distinct from admission)) then
    raise exception 'Unexpected order';
  end if;
  -- The authenticated Registrar route alone opts into manual verification.
  if registrar then
    update public.orders_v2 set paid_amount=reported,pending_amount=0,status='verified'
      where id=linked.id returning * into strict linked;
    if linked.status is distinct from 'verified' or linked.paid_amount<>reported or linked.pending_amount<>0 then
      raise exception 'Manual verification failed';
    end if;
    if kind='online' then
      update public.enrollments_v2 set is_confirmed=true where id=admission;
    else
      update public.physical_leads set is_confirmed=true,remarks='Manually added by Admin' where id=admission;
    end if;
    if not found then raise exception 'Missing admission'; end if;
  end if;
  return true;
end $$;

-- Append under a row lock. For a legacy admission without an order, keep the
-- note on the admission itself rather than manufacturing an invoice.
create function public.append_desk_note(kind text, admission uuid, target uuid, addition text)
returns text language plpgsql security definer set search_path='' as $$
declare
  result text;
begin
  addition := btrim(addition);
  if addition is null or length(addition) not between 1 and 4000 then
    raise exception 'Invalid note' using errcode='22023';
  end if;
  if target is not null then
    update public.orders_v2 o set notes=concat_ws(' || ',nullif(btrim(o.notes),''),addition),updated_at=now()
      where o.id=target and not o.deleted and (
        (kind='online' and o.enrollment_id=admission and o.leads_id is null
          and exists(select from public.enrollments_v2 e where e.id=admission and not e.deleted))
        or (kind='physical' and o.leads_id=admission and o.enrollment_id is null
          and exists(select from public.physical_leads p where p.id=admission and not p.deleted)))
      returning notes into strict result;
  elsif kind='online' then
    update public.enrollments_v2 e set remarks=concat_ws(' || ',nullif(btrim(e.remarks),''),addition)
      where e.id=admission and not e.deleted and not exists(
        select from public.orders_v2 o where o.enrollment_id=admission and not o.deleted)
      returning remarks into strict result;
  elsif kind='physical' then
    update public.physical_leads p set remarks=concat_ws(' || ',nullif(btrim(p.remarks),''),addition)
      where p.id=admission and not p.deleted and not exists(
        select from public.orders_v2 o where o.leads_id=admission and not o.deleted)
      returning remarks into strict result;
  else
    raise exception 'Invalid kind' using errcode='22023';
  end if;
  return result;
end $$;

revoke all on function public.create_desk_admission(uuid,text,text,integer,uuid,text,text,text,numeric,numeric,text,boolean),
  public.append_desk_note(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.create_desk_admission(uuid,text,text,integer,uuid,text,text,text,numeric,numeric,text,boolean),
  public.append_desk_note(text,uuid,uuid,text) to service_role;
create function public.append_desk_call(lead bigint, note_id uuid, addition text, contacted boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if note_id is null or addition is null or length(btrim(addition)) not between 1 and 4000
    or contacted is null then raise exception 'Invalid call'; end if;
  update public.crm_leads c set
    call_notes=c.call_notes || jsonb_build_array(jsonb_build_object(
      'id',note_id,'note',addition,'created_at',now())),
    last_contacted_at=case when contacted then now() else c.last_contacted_at end,
    lead_status=case when contacted and c.lead_status='new' then 'contacted' else c.lead_status end
    where c.id=lead and not (c.call_notes @> jsonb_build_array(jsonb_build_object('id',note_id)));
  if not found and not exists(select from public.crm_leads where id=lead) then
    raise exception 'Unknown lead';
  end if;
end $$;
revoke all on function public.append_desk_call(bigint,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.append_desk_call(bigint,uuid,text,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
