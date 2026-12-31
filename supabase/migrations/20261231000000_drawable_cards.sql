-- Seules les cartes complètes peuvent sortir des paquets : actives, avec une photo et au moins une famille.
create or replace function private.drawable(c public.cards) returns boolean
language sql immutable as $$
  select c.active and coalesce(c.photo_path, '') <> '' and coalesce(cardinality(c.families), 0) > 0;
$$;

create or replace function private.pick_card(r text, p uuid, only_new boolean) returns text
language plpgsql volatile as $$
declare c text;
begin
  if only_new then
    select id into c from public.cards
     where private.drawable(cards) and rarity = r
       and not exists (select 1 from public.collection x where x.player = p and x.card_id = cards.id and x.qty > 0)
     order by random() limit 1;
    if c is not null then return c; end if;
  end if;
  select id into c from public.cards where private.drawable(cards) and rarity = r order by random() limit 1;
  if c is not null then return c; end if;
  -- aucune carte de cette rareté : la rareté la plus proche (en dessous d'abord)
  select id into c from public.cards where private.drawable(cards)
   order by abs(private.rank(rarity) - private.rank(r)), private.rank(rarity) asc, random() limit 1;
  return c;
end $$;

create or replace function private.roll_pack(kind text, p uuid) returns text[]
language plpgsql volatile as $$
declare ids text[] := '{}'; i int;
begin
  if not exists (select 1 from public.cards where private.drawable(cards)) then return null; end if;
  if kind = 'standard' then
    for i in 1..5 loop
      ids := ids || private.pick_card(private.roll_rarity(i), p, false);
    end loop;
  else
    ids := array[private.pick_card(kind, p, true)];
  end if;
  return ids;
end $$;

-- open_pack : un contenu tiré à l'avance qui contient une carte devenue non piochable est retiré.
create or replace function public.open_pack(pack_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pk packs;
  ids text[];
  res jsonb := '[]';
  c text;
  first boolean;
begin
  select * into pk from packs where id = pack_id and owner = auth.uid() and opened_at is null for update;
  if not found then raise exception 'Paquet introuvable ou déjà ouvert'; end if;
  ids := pk.contents;
  if ids is null or array_length(ids, 1) is null
     or exists (select 1 from unnest(ids) x where not exists (select 1 from cards where id = x)) then
    ids := private.roll_pack(pk.kind, pk.owner);
  end if;
  if ids is null then raise exception 'Aucune carte dans le jeu pour l''instant'; end if;

  foreach c in array ids loop
    first := private.add_card(pk.owner, c, 1);
    res := res || jsonb_build_object('id', c, 'first', first);
  end loop;

  update packs set opened_at = now(), contents = ids where id = pk.id;
  return res;
end $$;

-- La fusion n'est possible que s'il reste une carte piochable de cette rareté à obtenir.
create or replace function public.can_fuse(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cards c where private.drawable(c) and c.rarity = r
                  and not exists (select 1 from collection x where x.player = auth.uid() and x.card_id = c.id and x.qty > 0));
$$;

-- Les paquets non ouverts déjà préparés avec une carte non piochable sont retirés.
update public.packs set contents = null
 where opened_at is null and contents is not null
   and exists (select 1 from unnest(contents) x join public.cards c on c.id = x where not private.drawable(c));
