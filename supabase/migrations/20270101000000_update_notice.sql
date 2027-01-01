-- Import des cartes en une seule opération, avec notification de mise à jour aux joueurs.
-- Une carte qui passe à une rareté supérieure est retirée des collections (elle devra être obtenue à nouveau).
create or replace function public.admin_import_cards(rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  old cards;
  fams text[];
  was_drawable boolean;
  added text[] := '{}';
  changed text[] := '{}';
  upgraded text[] := '{}';
  p record;
  lost_cards int;
  lost_copies int;
  parts text[];
  body text;
  notified int := 0;
begin
  perform private.require_admin();
  for r in select * from jsonb_array_elements(rows) loop
    fams := array(select jsonb_array_elements_text(coalesce(r->'families', '[]')));
    select * into old from cards where id = r->>'id';
    if found then
      was_drawable := private.drawable(old);
      if old.rarity <> r->>'rarity' or old.families is distinct from fams then
        changed := changed || (r->>'id');
      end if;
      if private.rank(r->>'rarity') > private.rank(old.rarity) then
        upgraded := upgraded || (r->>'id');
      end if;
      update cards set name = r->>'name', description = coalesce(r->>'description', ''), rarity = r->>'rarity',
        families = fams, photo_path = nullif(r->>'photo_path', ''), active = true, updated_at = now()
       where id = r->>'id';
    else
      was_drawable := false;
      insert into cards(id, name, description, rarity, families, photo_path, active)
        values (r->>'id', r->>'name', coalesce(r->>'description', ''), r->>'rarity', fams, nullif(r->>'photo_path', ''), true);
    end if;
    -- « ajoutée » : carte qui devient disponible dans les paquets (nouvelle ou enfin complète)
    if not was_drawable and (select private.drawable(c) from cards c where c.id = r->>'id') then
      added := added || (r->>'id');
    end if;
  end loop;

  -- les paquets pas encore ouverts sont retirés pour pouvoir contenir les nouvelles cartes
  update packs set contents = null where opened_at is null;

  -- notifications
  for p in select id from players loop
    select count(*), coalesce(sum(qty), 0) into lost_cards, lost_copies
      from collection where player = p.id and card_id = any(upgraded) and qty > 0;
    update collection set qty = 0 where player = p.id and card_id = any(upgraded) and qty > 0;
    parts := '{}';
    if cardinality(added) > 0 then
      parts := parts || (cardinality(added) || case when cardinality(added) > 1 then ' nouvelles cartes' else ' nouvelle carte' end);
    end if;
    if cardinality(changed) > 0 then
      parts := parts || (cardinality(changed) || case when cardinality(changed) > 1 then ' cartes changent' else ' carte change' end || ' de rareté ou de famille');
    end if;
    if lost_cards > 0 then
      parts := parts || ('vous perdez ' || lost_cards || case when lost_cards > 1 then ' cartes' else ' carte' end
        || case when lost_copies > lost_cards then ' (' || lost_copies || ' exemplaires)' else '' end
        || ', passée' || case when lost_cards > 1 then 's' else '' end || ' à une rareté supérieure');
    end if;
    if cardinality(parts) > 0 then
      body := array_to_string(parts, ' · ');
      body := upper(left(body, 1)) || substr(body, 2) || '.';
      perform private.notify(p.id, 'maj', 'Mise à jour du jeu', body,
        jsonb_build_object('added', cardinality(added), 'changed', cardinality(changed), 'lost', lost_cards, 'lost_copies', lost_copies));
      notified := notified + 1;
    end if;
  end loop;

  return jsonb_build_object('added', cardinality(added), 'changed', cardinality(changed), 'upgraded', cardinality(upgraded), 'notified', notified);
end $$;

revoke execute on function public.admin_import_cards(jsonb) from public, anon;
grant execute on function public.admin_import_cards(jsonb) to authenticated;
