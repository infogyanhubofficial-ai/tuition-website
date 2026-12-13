-- Group counts overlap. VAT references are free text, so matches are leads only.
begin transaction read only;
with links as (
  select l.kind,l.parent,o.*,
    exists(select from public.guest_checkout_sessions s where s.order_id=o.id) guest_link,
    exists(select from public.vat_bills v where v.reference in (o.id::text,o.bill_no::text)) vat_hint
  from public.orders_v2 o cross join lateral
    (values ('online',o.enrollment_id),('physical',o.leads_id)) l(kind,parent)
  where not o.deleted and l.parent is not null
), grouped as (
  select kind,parent,count(*) orders,count(bill_no) bills,
    count(*) filter(where status='verified') verified,
    count(*) filter(where paid_amount>0) paid,
    count(*) filter(where pending_amount>0) reported,
    count(*) filter(where status='pending') pending,
    count(*) filter(where status='rejected') rejected,
    bool_or(cardinality(payment_screenshots)>0) proof,
    bool_or(guest_link) guest_link,bool_or(vat_hint) vat_hint,
    count(distinct locked_price)>1 prices_differ,
    count(distinct paid_amount)>1 payments_differ,
    count(distinct pending_amount)>1 reports_differ
  from links group by kind,parent having count(*)>1
)
select kind,count(*) groups,sum(orders) orders,sum(bills) bills,
  count(*) filter(where verified>1) multi_verified,
  count(*) filter(where paid>1) multi_paid,
  count(*) filter(where reported>1) multi_reported,
  count(*) filter(where proof) with_proof,
  count(*) filter(where pending>0) with_pending,
  count(*) filter(where pending=orders) all_pending,
  count(*) filter(where rejected>0) with_rejected,
  count(*) filter(where prices_differ) price_conflicts,
  count(*) filter(where payments_differ) paid_conflicts,
  count(*) filter(where reports_differ) pending_conflicts,
  count(*) filter(where guest_link) guest_links,
  count(*) filter(where vat_hint) possible_vat_links
from grouped group by kind order by kind;
rollback;
