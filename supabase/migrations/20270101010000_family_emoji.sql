-- Emoji (ou image fournie avec l'application, « img:chemin ») affiché à la place de l'icône d'une famille.
alter table public.families add column if not exists emoji text;

update public.families f set emoji = m.e
  from (values
    ('france', '🇫🇷'), ('doudou', '🧸'), ('slovénie', '🇸🇮'), ('slovenie', '🇸🇮'), ('relique', '🏺'),
    ('corée', '🇰🇷'), ('coree', '🇰🇷'), ('suède', '🇸🇪'), ('suede', '🇸🇪'),
    ('ensta', 'img:familles/ensta.png'), ('le tzatz', '🐑'), ('venise', 'img:familles/venise.png'),
    ('bouffe', '🍖'), ('berlin', '🇩🇪'), ('prague', '🇨🇿'), ('cadeau', '🎁'), ('jeu', '🎲'),
    ('londres', '🇬🇧'), ('lisbonne', '🇵🇹'), ('lucca', '🇮🇹')
  ) as m(n, e)
 where lower(trim(f.name)) = m.n;
