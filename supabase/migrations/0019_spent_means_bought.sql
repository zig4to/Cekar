-- Trgovina, pri kateri vnesen znesek pomeni "kupljeno" (Domače meso, Domača
-- jajca): neodkljukani izdelki obiska z zneskom se ob zaključku nakupa /
-- novem tednu ne prenesejo naprej. Nastavlja se zaenkrat samo v bazi.
alter table public.cekar_stores
  add column if not exists spent_means_bought boolean not null default false;

update public.cekar_stores set spent_means_bought = true
where lower(name) in ('domače meso', 'domača jajca');
