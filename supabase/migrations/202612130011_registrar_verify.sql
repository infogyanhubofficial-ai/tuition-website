begin;
-- Both decisions must concern the exact pending claim the reviewer saw.
create function public.verify_desk_payment(target uuid, expected numeric, reviewed_at timestamptz, decision text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  payment public.orders_v2%rowtype;
begin
  select * into strict payment from public.orders_v2 o where o.id=target and not o.deleted for update;
  if decision is null or decision not in ('verify','reject')
     or reviewed_at is null or reviewed_at is distinct from coalesce(payment.updated_at,payment.created_at)
     or payment.status is distinct from 'pending'
     or expected is null or expected not between 0.01 and 99999999.99
     or payment.pending_amount<>expected or payment.paid_amount<0
     or payment.locked_price not between 0 and 99999999.99
     or payment.paid_amount+expected>payment.locked_price
     or ((payment.order_type in ('Online Course','enrollment')) <> (payment.enrollment_id is not null))
     or ((payment.order_type='Physical Class') <> (payment.leads_id is not null)) then
    raise exception 'Review payment again' using errcode='22023';
  end if;
  if decision='reject' then
    update public.orders_v2 set pending_amount=0,
      status=case when paid_amount>0 then 'verified' else 'rejected' end,
      updated_at=clock_timestamp() where id=target;
    return true;
  end if;
  if payment.order_type in ('Online Course','enrollment') then
    update public.enrollments_v2 set is_confirmed=true where id=payment.enrollment_id and not deleted;
    if not found then raise exception 'Inactive enrollment'; end if;
  elsif payment.order_type='Physical Class' and payment.leads_id is not null then
    update public.physical_leads set is_confirmed=true,
      status=case when status='enrolled' then status else 'deposit_paid' end
      where id=payment.leads_id and not deleted and status<>'cancelled';
    if not found then raise exception 'Inactive admission'; end if;
  end if;
  update public.orders_v2 set paid_amount=paid_amount+expected, pending_amount=0,
    status='verified',updated_at=clock_timestamp() where id=target;
  return true;
end $$;
revoke all on function public.verify_desk_payment(uuid,numeric,timestamptz,text) from public,anon,authenticated;
grant execute on function public.verify_desk_payment(uuid,numeric,timestamptz,text) to service_role;
notify pgrst, 'reload schema';
commit;
