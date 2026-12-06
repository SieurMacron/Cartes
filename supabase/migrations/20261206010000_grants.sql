-- Droits d'accès explicites aux tables (les nouveaux projets Supabase ne les donnent plus par défaut).
-- Les règles RLS restent le vrai contrôle : chaque joueur ne voit et ne modifie que ce qui est autorisé.
grant usage on schema public to authenticated, service_role;

grant select, update on public.players to authenticated;
grant select, insert, update, delete on public.allowed_emails to authenticated;
grant select, insert, update, delete on public.families to authenticated;
grant select, insert, update, delete on public.cards to authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;
grant select on public.packs to authenticated;
grant select on public.collection to authenticated;
grant select on public.trades to authenticated;
grant select, update on public.events to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
