-- Newly inserted leads remain standard CRM rows. Never discard recorded transitions.
begin;
set local lock_timeout='5s';
lock table public.crm_leads,public.order_operations in access exclusive mode;
do $$ begin
  if exists(select from public.order_operations) or
     exists(select from public.crm_leads where reimported_at is not null) then
    raise exception 'Operations recorded. Retain history and roll forward.';
  end if;
end $$;
drop index public.crm_identity_040;
drop index public.crm_review_active_040;
drop function public.crm_moderation_040(text,text,integer,integer);
drop function public.crm_duplicates_040(integer);
drop function public.change_order_operation_040(uuid,text,bigint);
drop function public.import_crm_040(integer,text[],boolean);
drop function public.review_digits_040(text);
drop function public.crm_phone_040(text);
drop table public.order_operations;
alter table public.crm_leads drop column effective_import_at, drop column reimported_at;
notify pgrst,'reload schema';
commit;
