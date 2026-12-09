-- Cadrage des icônes de familles.
alter table public.families add column if not exists crop jsonb not null default '{"x":50,"y":50,"zoom":1}';
