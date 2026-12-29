create table public.sky_shop_settings(key text primary key, value text not null);
create table public.sky_shop_products(post bigint primary key, items jsonb not null, updated_at timestamptz not null default now());
create table public.sky_shop_orders(id text primary key, request_id uuid not null unique, payload text not null, created bigint not null, sent bigint, message_id bigint);
create index sky_shop_pending_idx on public.sky_shop_orders(created) where sent is null;
alter table public.sky_shop_settings enable row level security;
alter table public.sky_shop_products enable row level security;
alter table public.sky_shop_orders enable row level security;
revoke all on public.sky_shop_settings,public.sky_shop_products,public.sky_shop_orders from public,anon,authenticated;
grant select,insert,update on public.sky_shop_settings,public.sky_shop_products,public.sky_shop_orders to service_role;
