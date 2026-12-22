-- Ouverture des paquets hors connexion.
-- Le contenu de chaque paquet est tiré à l'avance par le serveur (quand le téléphone est connecté).
-- Le téléphone peut alors révéler les cartes sans réseau ; l'ouverture est validée au retour du réseau,
-- avec exactement les cartes déjà montrées.

create or replace function private.roll_pack(kind text, p uuid) returns text[]
language plpgsql volatile as $$
declare ids text[] := '{}'; i int;
begin
  if not exists (select 1 from public.cards where active) then return null; end if;
  if kind = 'standard' then
    for i in 1..5 loop
      ids := ids || private.pick_card(private.roll_rarity(i), p, false);
    end loop;
  else
    ids := array[private.pick_card(kind, p, true)];
  end if;
  return ids;
end $$;

-- Tire à l'avance le contenu des paquets non ouverts du joueur connecté.
create or replace function public.preroll_packs() returns int
language plpgsql security definer set search_path = public as $$
declare pk packs; n int := 0;
begin
  for pk in select * from packs where owner = auth.uid() and opened_at is null and contents is null for update loop
    update packs set contents = private.roll_pack(pk.kind, pk.owner) where id = pk.id;
    n := n + 1;
  end loop;
  return n;
end $$;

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
  -- contenu déjà tiré (éventuellement déjà montré hors connexion) : on le garde tel quel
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

-- Après un import de cartes, les paquets non ouverts sont retirés pour inclure les nouvelles cartes.
create or replace function public.admin_reroll_unopened() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform private.require_admin();
  update packs set contents = null where opened_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.preroll_packs() from public, anon;
revoke execute on function public.admin_reroll_unopened() from public, anon;
grant execute on function public.preroll_packs() to authenticated;
grant execute on function public.admin_reroll_unopened() to authenticated;
