-- =====================================================================
-- Jeu de cartes : schéma initial
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------- tables
create table public.allowed_emails (
  email text primary key,
  display_name text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.players (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  is_admin boolean not null default false,
  weekly_until timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.families (
  name text primary key,
  icon_path text,
  updated_at timestamptz not null default now()
);

create table public.cards (
  id text primary key,
  name text not null,
  description text not null default '',
  rarity text not null check (rarity in ('commune','rare','epique','legendaire')),
  families text[] not null default '{}',
  photo_path text,
  crop jsonb not null default '{"x":50,"y":50,"zoom":1}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.packs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.players(id) on delete cascade,
  kind text not null default 'standard' check (kind in ('standard','commune','rare','epique','legendaire')),
  source text not null check (source in ('bienvenue','hebdo','cadeau','don','fusion','admin')),
  from_player uuid references public.players(id) on delete set null,
  message text,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  contents text[]
);
create index packs_owner_unopened on public.packs(owner) where opened_at is null;

create table public.collection (
  player uuid not null references public.players(id) on delete cascade,
  card_id text not null references public.cards(id) on delete cascade,
  qty int not null default 0 check (qty >= 0),
  first_at timestamptz not null default now(),
  is_new boolean not null default true,
  primary key (player, card_id)
);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  from_player uuid not null references public.players(id) on delete cascade,
  to_player uuid not null references public.players(id) on delete cascade,
  offer jsonb not null default '[]',
  request jsonb not null default '[]',
  message text,
  status text not null default 'pending' check (status in ('pending','accepted','refused','cancelled','failed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.events (
  id bigserial primary key,
  player uuid not null references public.players(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  payload jsonb not null default '{}',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index events_player on public.events(player, created_at desc);

create table public.push_subscriptions (
  endpoint text primary key,
  player uuid not null references public.players(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table public.app_settings (
  key text primary key,
  value jsonb not null
);

-- secrets lus uniquement par les fonctions serveur (service role)
create table public.server_secrets (
  key text primary key,
  value text not null
);

insert into public.app_settings(key, value) values
  ('app_name', '"Cartes"'),
  ('weekly_start', '"2026-12-21T08:00:00+01:00"'),
  ('logo_path', 'null'),
  ('points', '{"commune":1,"rare":3,"epique":10,"legendaire":25}');

insert into public.allowed_emails(email, display_name, is_admin)
  values ('solal.marzouk@gmail.com', 'Solal', true);

insert into public.server_secrets(key, value)
  values ('push_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

-- --------------------------------------------------------------- helpers
create or replace function public.is_player() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from players where id = auth.uid());
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from players where id = auth.uid() and is_admin);
$$;

create or replace function private.rank(r text) returns int
language sql immutable as $$
  select case r when 'commune' then 1 when 'rare' then 2 when 'epique' then 3 when 'legendaire' then 4 end;
$$;

create or replace function private.label(r text) returns text
language sql immutable as $$
  select case r when 'commune' then 'commune' when 'rare' then 'rare' when 'epique' then 'épique' when 'legendaire' then 'légendaire' end;
$$;

create or replace function private.player_name(p uuid) returns text
language sql stable as $$
  select display_name from public.players where id = p;
$$;

create or replace function private.notify(p uuid, k text, t text, b text, pl jsonb default '{}')
returns void language sql as $$
  insert into public.events(player, kind, title, body, payload) values (p, k, t, b, coalesce(pl, '{}'));
$$;

-- ----------------------------------------------------- inscription
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare a allowed_emails;
begin
  select * into a from allowed_emails where lower(email) = lower(new.email);
  if not found then
    raise exception 'Adresse non autorisée : %', new.email;
  end if;
  insert into players(id, email, display_name, is_admin)
    values (new.id, lower(new.email), a.display_name, a.is_admin);
  insert into packs(owner, source)
    select new.id, 'bienvenue' from generate_series(1, 10);
  return new;
end $$;

grant usage on schema private to supabase_auth_admin;
grant execute on function private.handle_new_user() to supabase_auth_admin;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ----------------------------------------------------- paquets hebdo
create or replace function public.claim_weekly() returns int
language plpgsql security definer set search_path = public as $$
declare
  me players;
  start_at timestamptz;
  local_t timestamp;
  n int := 0;
  guard int := 0;
begin
  select * into me from players where id = auth.uid() for update;
  if not found then return 0; end if;
  start_at := coalesce((select (value #>> '{}')::timestamptz from app_settings where key = 'weekly_start'),
                       '2026-12-21T08:00:00+01:00'::timestamptz);
  -- prochain lundi 8:00 (heure de Paris) strictement après weekly_until
  local_t := date_trunc('week', me.weekly_until at time zone 'Europe/Paris') + interval '8 hours';
  if (local_t at time zone 'Europe/Paris') <= me.weekly_until then
    local_t := local_t + interval '7 days';
  end if;
  while (local_t at time zone 'Europe/Paris') <= now() and guard < 1000 loop
    if (local_t at time zone 'Europe/Paris') >= start_at then
      insert into packs(owner, source, created_at) values (me.id, 'hebdo', local_t at time zone 'Europe/Paris');
      n := n + 1;
    end if;
    local_t := local_t + interval '7 days';
    guard := guard + 1;
  end loop;
  update players set weekly_until = now() where id = me.id;
  return n;
end $$;

-- ----------------------------------------------------- tirage
create or replace function private.roll_rarity(slot int) returns text
language plpgsql volatile as $$
declare r double precision := random();
begin
  if slot <= 3 then return 'commune'; end if;
  if slot = 4 then
    return case when r < 0.65 then 'commune' when r < 0.90 then 'rare' when r < 0.98 then 'epique' else 'legendaire' end;
  end if;
  return case when r < 0.85 then 'rare' when r < 0.97 then 'epique' else 'legendaire' end;
end $$;

create or replace function private.pick_card(r text, p uuid, only_new boolean) returns text
language plpgsql volatile as $$
declare c text;
begin
  if only_new then
    select id into c from public.cards
     where active and rarity = r
       and not exists (select 1 from public.collection x where x.player = p and x.card_id = cards.id and x.qty > 0)
     order by random() limit 1;
    if c is not null then return c; end if;
  end if;
  select id into c from public.cards where active and rarity = r order by random() limit 1;
  if c is not null then return c; end if;
  -- aucune carte de cette rareté : la rareté la plus proche (en dessous d'abord)
  select id into c from public.cards where active
   order by abs(private.rank(rarity) - private.rank(r)), private.rank(rarity) asc, random() limit 1;
  return c;
end $$;

create or replace function private.add_card(p uuid, c text, q int) returns boolean
language plpgsql as $$
declare was_owned boolean;
begin
  select coalesce(qty, 0) > 0 into was_owned from public.collection where player = p and card_id = c;
  was_owned := coalesce(was_owned, false);
  insert into public.collection(player, card_id, qty, is_new) values (p, c, q, true)
  on conflict (player, card_id) do update
    set qty = collection.qty + excluded.qty,
        is_new = collection.is_new or collection.qty = 0;
  return not was_owned;
end $$;

create or replace function private.remove_card(p uuid, c text, q int) returns void
language plpgsql as $$
begin
  update public.collection set qty = qty - q where player = p and card_id = c and qty >= q;
  if not found then
    raise exception 'Pas assez d''exemplaires de la carte %', c;
  end if;
end $$;

create or replace function public.open_pack(pack_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pk packs;
  ids text[] := '{}';
  res jsonb := '[]';
  c text;
  i int;
  first boolean;
begin
  select * into pk from packs where id = pack_id and owner = auth.uid() and opened_at is null for update;
  if not found then raise exception 'Paquet introuvable ou déjà ouvert'; end if;
  if not exists (select 1 from cards where active) then raise exception 'Aucune carte dans le jeu pour l''instant'; end if;

  if pk.kind = 'standard' then
    for i in 1..5 loop
      c := private.pick_card(private.roll_rarity(i), pk.owner, false);
      ids := ids || c;
    end loop;
  else
    ids := array[private.pick_card(pk.kind, pk.owner, true)];
  end if;

  foreach c in array ids loop
    first := private.add_card(pk.owner, c, 1);
    res := res || jsonb_build_object('id', c, 'first', first);
  end loop;

  update packs set opened_at = now(), contents = ids where id = pk.id;
  return res;
end $$;

-- ----------------------------------------------------- dons et cadeaux
create or replace function private.check_other(p uuid) returns void
language plpgsql as $$
begin
  if p is null or p = auth.uid() or not exists (select 1 from public.players where id = p) then
    raise exception 'Destinataire invalide';
  end if;
end $$;

create or replace function public.gift_packs(to_player uuid, n int, msg text default null) returns int
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_other(to_player);
  if n < 1 or n > 100 then raise exception 'Entre 1 et 100 paquets'; end if;
  insert into packs(owner, source, from_player, message)
    select to_player, 'cadeau', auth.uid(), nullif(trim(msg), '') from generate_series(1, n);
  perform private.notify(to_player, 'cadeau',
    private.player_name(auth.uid()) || ' vous a offert ' || n || case when n > 1 then ' paquets' else ' paquet' end,
    nullif(trim(msg), ''), jsonb_build_object('n', n));
  return n;
end $$;

create or replace function public.give_pack(pack_id uuid, to_player uuid, msg text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_other(to_player);
  update packs set owner = to_player, source = 'don', from_player = auth.uid(), message = nullif(trim(msg), '')
   where id = pack_id and owner = auth.uid() and opened_at is null;
  if not found then raise exception 'Paquet introuvable'; end if;
  perform private.notify(to_player, 'cadeau',
    private.player_name(auth.uid()) || ' vous a donné un de ses paquets', nullif(trim(msg), ''), '{}');
end $$;

create or replace function public.give_card(to_player uuid, card text, n int default 1, msg text default null) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  perform private.check_other(to_player);
  if n < 1 then raise exception 'Quantité invalide'; end if;
  perform private.remove_card(auth.uid(), card, n);
  perform private.add_card(to_player, card, n);
  select name into nm from cards where id = card;
  perform private.notify(to_player, 'carte',
    private.player_name(auth.uid()) || ' vous a donné « ' || nm || ' »' || case when n > 1 then ' ×' || n else '' end,
    nullif(trim(msg), ''), jsonb_build_object('card', card));
end $$;

-- ----------------------------------------------------- fusion
create or replace function public.can_fuse(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cards c where c.active and c.rarity = r
                  and not exists (select 1 from collection x where x.player = auth.uid() and x.card_id = c.id and x.qty > 0));
$$;

create or replace function public.fuse(card text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r text; pid uuid;
begin
  select rarity into r from cards where id = card;
  if r is null then raise exception 'Carte inconnue'; end if;
  if not public.can_fuse(r) then
    raise exception 'Vous possédez déjà toutes les cartes %s', private.label(r);
  end if;
  perform private.remove_card(auth.uid(), card, 10);
  insert into packs(owner, kind, source) values (auth.uid(), r, 'fusion') returning id into pid;
  return pid;
end $$;

-- ----------------------------------------------------- échanges
create or replace function private.check_items(p uuid, items jsonb) returns void
language plpgsql as $$
declare it jsonb;
begin
  for it in select * from jsonb_array_elements(coalesce(items, '[]')) loop
    if (it->>'qty')::int < 1 then raise exception 'Quantité invalide'; end if;
    if not exists (select 1 from public.collection where player = p and card_id = it->>'card_id' and qty >= (it->>'qty')::int) then
      raise exception 'Exemplaires insuffisants pour la carte %', it->>'card_id';
    end if;
  end loop;
end $$;

create or replace function public.propose_trade(to_player uuid, offer jsonb, request jsonb, msg text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  perform private.check_other(to_player);
  if jsonb_array_length(coalesce(offer, '[]')) = 0 and jsonb_array_length(coalesce(request, '[]')) = 0 then
    raise exception 'Échange vide';
  end if;
  perform private.check_items(auth.uid(), offer);
  perform private.check_items(to_player, request);
  insert into trades(from_player, to_player, offer, request, message)
    values (auth.uid(), to_player, coalesce(offer, '[]'), coalesce(request, '[]'), nullif(trim(msg), ''))
    returning id into tid;
  perform private.notify(to_player, 'echange',
    private.player_name(auth.uid()) || ' vous propose un échange', nullif(trim(msg), ''), jsonb_build_object('trade', tid));
  return tid;
end $$;

create or replace function public.respond_trade(trade_id uuid, accept boolean) returns text
language plpgsql security definer set search_path = public as $$
declare t trades; it jsonb;
begin
  select * into t from trades where id = trade_id and status = 'pending' for update;
  if not found then raise exception 'Échange introuvable ou déjà traité'; end if;

  if t.from_player = auth.uid() then
    update trades set status = 'cancelled', resolved_at = now() where id = t.id;
    return 'cancelled';
  end if;
  if t.to_player <> auth.uid() then raise exception 'Échange introuvable'; end if;

  if not accept then
    update trades set status = 'refused', resolved_at = now() where id = t.id;
    perform private.notify(t.from_player, 'echange', private.player_name(t.to_player) || ' a refusé votre échange', null, jsonb_build_object('trade', t.id));
    return 'refused';
  end if;

  begin
    perform private.check_items(t.from_player, t.offer);
    perform private.check_items(t.to_player, t.request);
  exception when others then
    update trades set status = 'failed', resolved_at = now() where id = t.id;
    return 'failed';
  end;

  for it in select * from jsonb_array_elements(t.offer) loop
    perform private.remove_card(t.from_player, it->>'card_id', (it->>'qty')::int);
    perform private.add_card(t.to_player, it->>'card_id', (it->>'qty')::int);
  end loop;
  for it in select * from jsonb_array_elements(t.request) loop
    perform private.remove_card(t.to_player, it->>'card_id', (it->>'qty')::int);
    perform private.add_card(t.from_player, it->>'card_id', (it->>'qty')::int);
  end loop;
  update trades set status = 'accepted', resolved_at = now() where id = t.id;
  perform private.notify(t.from_player, 'echange', private.player_name(t.to_player) || ' a accepté votre échange', null, jsonb_build_object('trade', t.id));
  return 'accepted';
end $$;

create or replace function public.mark_seen(card_ids text[]) returns void
language sql security definer set search_path = public as $$
  update collection set is_new = false where player = auth.uid() and card_id = any(card_ids);
$$;

-- ----------------------------------------------------- administration
create or replace function private.require_admin() returns void
language plpgsql as $$
begin
  if not public.is_admin() then raise exception 'Réservé à l''administrateur'; end if;
end $$;

create or replace function public.admin_simulate(n int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i int; s int; r text; counts jsonb := '{"commune":0,"rare":0,"epique":0,"legendaire":0}';
begin
  perform private.require_admin();
  for i in 1..least(n, 100000) loop
    for s in 1..5 loop
      r := private.roll_rarity(s);
      counts := jsonb_set(counts, array[r], to_jsonb((counts->>r)::int + 1));
    end loop;
  end loop;
  return counts;
end $$;

create or replace function public.admin_give_packs(p uuid, n int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  insert into packs(owner, source) select p, 'admin' from generate_series(1, greatest(1, least(n, 100)));
end $$;

create or replace function public.admin_give_card(p uuid, card text, n int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  perform private.add_card(p, card, greatest(1, n));
end $$;

create or replace function public.admin_reset_player(p uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  delete from collection where player = p;
  delete from packs where owner = p;
  delete from trades where from_player = p or to_player = p;
  delete from events where player = p;
  insert into packs(owner, source) select p, 'bienvenue' from generate_series(1, 10);
  update players set weekly_until = now() where id = p;
end $$;

-- ----------------------------------------------------- notifications push
-- Chaque événement déclenche l'envoi d'une notification par la fonction serveur « push ».
create or replace function private.on_event() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare secret text;
begin
  select value into secret from server_secrets where key = 'push_secret';
  begin
    perform net.http_post(
      url := 'https://edwqltpkmfvzghndjyze.supabase.co/functions/v1/push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
      body := jsonb_build_object('event_id', new.id)
    );
  exception when others then
    raise warning 'push non envoyé : %', sqlerrm;
  end;
  return new;
end $$;

create trigger events_push after insert on public.events
  for each row execute function private.on_event();

-- Le lundi à 8:00 (heure de Paris), prévenir que le paquet de la semaine est arrivé.
create or replace function private.weekly_notify() returns void
language plpgsql security definer set search_path = public as $$
declare start_at timestamptz; p record;
begin
  if extract(isodow from now() at time zone 'Europe/Paris') <> 1
     or extract(hour from now() at time zone 'Europe/Paris') <> 8 then
    return;
  end if;
  start_at := (select (value #>> '{}')::timestamptz from app_settings where key = 'weekly_start');
  if now() < coalesce(start_at, now()) - interval '5 minutes' then return; end if;
  for p in select id from players loop
    perform private.notify(p.id, 'hebdo', 'Votre paquet de la semaine est arrivé !', 'Venez l''ouvrir.', '{}');
  end loop;
end $$;

select cron.schedule('paquet-hebdo', '1 6,7 * * 1', 'select private.weekly_notify()');

-- ----------------------------------------------------- sécurité (RLS)
alter table public.allowed_emails enable row level security;
alter table public.players enable row level security;
alter table public.families enable row level security;
alter table public.cards enable row level security;
alter table public.packs enable row level security;
alter table public.collection enable row level security;
alter table public.trades enable row level security;
alter table public.events enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.app_settings enable row level security;
alter table public.server_secrets enable row level security;

create policy admin_all on public.allowed_emails for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy read_players on public.players for select to authenticated using (public.is_player());
create policy admin_players on public.players for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy read_families on public.families for select to authenticated using (public.is_player());
create policy admin_families on public.families for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy read_cards on public.cards for select to authenticated using (public.is_player());
create policy admin_cards on public.cards for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy read_settings on public.app_settings for select to authenticated using (public.is_player());
create policy admin_settings on public.app_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy read_packs on public.packs for select to authenticated using (public.is_player());
create policy read_collection on public.collection for select to authenticated using (public.is_player());
create policy read_trades on public.trades for select to authenticated using (from_player = auth.uid() or to_player = auth.uid());

create policy own_events_read on public.events for select to authenticated using (player = auth.uid());
create policy own_events_update on public.events for update to authenticated using (player = auth.uid()) with check (player = auth.uid());

create policy own_push on public.push_subscriptions for all to authenticated using (player = auth.uid()) with check (player = auth.uid());

revoke all on public.server_secrets from anon, authenticated;

-- Les fonctions publiques ne sont accessibles qu'aux personnes connectées.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- ----------------------------------------------------- stockage des images (privé)
insert into storage.buckets (id, name, public) values ('images', 'images', false)
  on conflict (id) do nothing;

create policy images_read on storage.objects for select to authenticated
  using (bucket_id = 'images' and public.is_player());
create policy images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and public.is_admin());
create policy images_update on storage.objects for update to authenticated
  using (bucket_id = 'images' and public.is_admin());
create policy images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'images' and public.is_admin());

-- ----------------------------------------------------- temps réel
alter publication supabase_realtime add table public.packs, public.trades, public.events, public.collection;
