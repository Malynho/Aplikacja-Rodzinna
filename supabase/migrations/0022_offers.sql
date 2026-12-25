-- 0022: store offers for the shopping list (Kitchen module).
-- offers: this week's offers matched to family products. offer_checks: what was already read this week.
-- Clients only read both tables; rows are written by claim_offer_checks() / save_offers(), called by the
-- Edge Function "offers" as the signed-in user.

-- Chains the family shops at (admins change it through families_update, like home_state).
alter table public.families
  add column offer_chains text[] not null
  default '{aldi_sued,edeka,globus,lidl,netto,penny,rewe,tegut}'
  check (offer_chains <@ array['aldi_sued', 'edeka', 'globus', 'kaufland', 'lidl', 'netto', 'norma', 'penny', 'rewe', 'tegut']);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  week date not null, -- Monday of the week the offer was read for (ALDI SÜD: also the next week, from Friday on)
  source text not null check (source in ('aldi_sued', 'kaufda')),
  product_id uuid not null,
  chain text not null check (chain in ('aldi_sued', 'edeka', 'globus', 'kaufland', 'lidl', 'netto', 'norma', 'penny', 'rewe', 'tegut')),
  title text not null check (char_length(title) between 1 and 120),
  price numeric(8, 2) not null check (price > 0),
  old_price numeric(8, 2) check (old_price > price),
  unit_price text check (char_length(unit_price) between 1 and 40),
  valid_from date,
  valid_to date,
  uncertain boolean not null,
  url text not null check (url like 'https://%' and char_length(url) <= 300),
  -- the product must belong to the same family
  foreign key (product_id, family_id) references public.products (id, family_id) on delete cascade
);

create index offers_family_week on public.offers (family_id, week);

-- item_key: a product id (kaufda), a page group or 'complete' (aldi_sued).
create table public.offer_checks (
  family_id uuid not null references public.families (id) on delete cascade,
  week date not null,
  source text not null check (source in ('aldi_sued', 'kaufda')),
  item_key text not null check (char_length(item_key) between 1 and 40),
  state text not null default 'claimed' check (state in ('claimed', 'done', 'blocked')),
  attempts int not null default 1,
  claimed_at timestamptz not null default now(),
  primary key (family_id, week, source, item_key)
);

-- Read-only for clients: a select policy and nothing else.
alter table public.offers enable row level security;
alter table public.offer_checks enable row level security;
create policy offers_select on public.offers
  for select using (public.has_module_access(family_id, 'kitchen', 'read'));
create policy offer_checks_select on public.offer_checks
  for select using (public.has_module_access(family_id, 'kitchen', 'read'));

create function public.offers_week() returns date
language sql stable set search_path = '' as $$
  select date_trunc('week', now() at time zone 'Europe/Berlin')::date;
$$;

-- Reserves up to `take` unread keys. Returns {status: ok | busy | blocked, keys}. wk: this or the next Monday.
-- busy: another read of the same source is running (one at a time, so the source never gets parallel requests).
-- blocked: the source refused a read for this week; nobody asks again for it.
-- A key is tried at most 3 times and a family reads at most 150 keys a week.
create function public.claim_offer_checks(fid uuid, src text, wk date, keys text[], take int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  this_week date := public.offers_week();
  used int;
  got text[];
begin
  if not public.has_module_access(fid, 'kitchen', 'write') then
    raise exception 'forbidden';
  end if;
  if src is null or src not in ('aldi_sued', 'kaufda') or wk is null or wk not in (this_week, this_week + 7) or keys is null or cardinality(keys) > 300
     or take is null or take < 1 or take > 5
     or exists (select 1 from unnest(keys) k where k is null or char_length(k) not between 1 and 40) then
    raise exception 'bad_request';
  end if;

  perform pg_advisory_xact_lock(hashtext('offer_checks:' || src));

  -- offers live until the end of their week
  delete from public.offers where family_id = fid and week < this_week;
  delete from public.offer_checks where family_id = fid and week < this_week;

  if exists (select 1 from public.offer_checks where week >= this_week and source = src and state = 'blocked') then
    return jsonb_build_object('status', 'blocked', 'keys', '[]'::jsonb);
  end if;
  if exists (
    select 1 from public.offer_checks
    where source = src and state = 'claimed' and claimed_at > now() - interval '3 minutes'
  ) then
    return jsonb_build_object('status', 'busy', 'keys', '[]'::jsonb);
  end if;

  select count(*) into used from public.offer_checks where family_id = fid and week = wk;

  with wanted as (
    select k, min(pos) as pos from unnest(keys) with ordinality as u(k, pos) group by k
  ), free as (
    select w.k from wanted w
    left join public.offer_checks c on c.family_id = fid and c.week = wk and c.source = src and c.item_key = w.k
    where c.item_key is null or (c.state = 'claimed' and c.attempts < 3)
    order by w.pos
    limit least(take, greatest(0, 150 - used))
  ), claimed as (
    insert into public.offer_checks as oc (family_id, week, source, item_key)
    select fid, wk, src, k from free
    on conflict (family_id, week, source, item_key)
    do update set attempts = oc.attempts + 1, claimed_at = now()
    returning oc.item_key
  )
  select coalesce(array_agg(item_key), '{}') into got from claimed;

  return jsonb_build_object('status', 'ok', 'keys', to_jsonb(got));
end;
$$;

-- Stores the offers of claimed keys and marks them done (or the source as blocked), in one transaction.
-- list = [{product_id, chain, title, price, old_price, unit_price, valid_from, valid_to, uncertain, url}]
create function public.save_offers(fid uuid, src text, wk date, keys text[], list jsonb, is_blocked boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not public.has_module_access(fid, 'kitchen', 'write') then
    raise exception 'forbidden';
  end if;
  if keys is null or cardinality(keys) = 0 or list is null or jsonb_typeof(list) <> 'array' or jsonb_array_length(list) > 200 then
    raise exception 'bad_request';
  end if;

  update public.offer_checks
  set state = case when is_blocked then 'blocked' else 'done' end
  where family_id = fid and week = wk and source = src and item_key = any (keys) and state = 'claimed';
  get diagnostics n = row_count;
  if n <> cardinality(keys) then
    raise exception 'not_claimed';
  end if;

  begin
    insert into public.offers
      (family_id, week, source, product_id, chain, title, price, old_price, unit_price, valid_from, valid_to, uncertain, url)
    select fid, wk, src, x.product_id, x.chain, x.title, x.price, x.old_price, x.unit_price, x.valid_from, x.valid_to,
           coalesce(x.uncertain, true), x.url
    from jsonb_to_recordset(list) as x(
      product_id uuid, chain text, title text, price numeric, old_price numeric, unit_price text,
      valid_from date, valid_to date, uncertain boolean, url text);
  exception when others then
    raise exception 'bad_request'; -- wrong types, a foreign product, a failed check
  end;
end;
$$;

revoke execute on function public.offers_week() from public, anon;
revoke execute on function public.claim_offer_checks(uuid, text, date, text[], int) from public, anon;
revoke execute on function public.save_offers(uuid, text, date, text[], jsonb, boolean) from public, anon;
grant execute on function public.offers_week() to authenticated;
grant execute on function public.claim_offer_checks(uuid, text, date, text[], int) to authenticated;
grant execute on function public.save_offers(uuid, text, date, text[], jsonb, boolean) to authenticated;
