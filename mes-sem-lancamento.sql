alter table public.orc_orcamento_mes
  add column if not exists sem_lancamento boolean not null default false;
