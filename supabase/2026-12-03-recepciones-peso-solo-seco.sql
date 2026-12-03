alter table public.recepciones_bigbags
  add column if not exists solo_seco boolean not null default false
  check (not solo_seco or peso_humedo is null);
