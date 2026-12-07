create table if not exists public."WBPPushSubscriptions" (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  building_record_id uuid not null references public."WBPBuildingRecords"(id) on delete cascade,
  p256dh text not null,
  auth_secret text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  comfort_key text,
  comfort_since timestamptz,
  last_comfort_at timestamptz,
  last_heating_key text,
  last_heating_at timestamptz,
  check (length(endpoint) between 20 and 2048),
  check (length(p256dh) between 20 and 512),
  check (length(auth_secret) between 8 and 512)
);

create index if not exists wbp_push_subscriptions_building
  on public."WBPPushSubscriptions" (building_record_id) where enabled;

alter table public."WBPPushSubscriptions" enable row level security;
revoke all on public."WBPPushSubscriptions" from public, anon, authenticated;
grant select, insert, update, delete on public."WBPPushSubscriptions" to authenticated;
grant all on public."WBPPushSubscriptions" to service_role;

drop policy if exists "owners manage own push subscriptions" on public."WBPPushSubscriptions";
create policy "owners manage own push subscriptions"
  on public."WBPPushSubscriptions" for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public."WBPBuildingRecords" r
    where r.id = building_record_id and r.custodian_user_id = (select auth.uid())
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public."WBPBuildingRecords" r
    where r.id = building_record_id and r.custodian_user_id = (select auth.uid())
  ));
