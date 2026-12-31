-- 3 paquets de bienvenue (au lieu de 10), à l'inscription comme après une remise à zéro.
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
    select new.id, 'bienvenue' from generate_series(1, 3);
  return new;
end $$;

create or replace function public.admin_reset_player(p uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.require_admin();
  delete from collection where player = p;
  delete from packs where owner = p;
  delete from trades where from_player = p or to_player = p;
  delete from events where player = p;
  insert into packs(owner, source) select p, 'bienvenue' from generate_series(1, 3);
  update players set weekly_until = now() where id = p;
end $$;
