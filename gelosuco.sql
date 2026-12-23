-- Gelo e Suco de Laranja — rode UMA vez no Supabase: SQL Editor > New query > colar > Run
-- Cria as tabelas dos lançamentos e dos valores (galão e pacote) e as regras de acesso
-- (mesmo esquema de workspace compartilhado do Orçamento de Bebidas e do Malote NF).
-- Medidas fixas no sistema: suco de laranja = galão de 5 litros; gelo = pacote de 20 kg.

create table if not exists public.gs_lancamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  data date not null,
  produto text not null check (produto in ('SUCO','GELO')),   -- SUCO = suco de laranja (galões), GELO = gelo (pacotes)
  quantidade numeric(10,2) not null check (quantidade > 0),   -- nº de galões ou de pacotes
  valor_unitario numeric(12,2) not null check (valor_unitario >= 0),  -- valor do galão/pacote na data do lançamento
  valor_total numeric(12,2) not null check (valor_total >= 0),
  observacao text,
  created_at timestamptz not null default now()
);

create table if not exists public.gs_config (
  user_id uuid primary key,
  valor_galao numeric(12,2) not null default 0 check (valor_galao >= 0),
  valor_pacote numeric(12,2) not null default 0 check (valor_pacote >= 0),
  updated_at timestamptz
);

create index if not exists gs_lancamentos_user_data_idx on public.gs_lancamentos (user_id, data);

alter table public.gs_lancamentos enable row level security;
alter table public.gs_config enable row level security;

drop policy if exists "gs_lancamentos_workspace" on public.gs_lancamentos;
create policy "gs_lancamentos_workspace" on public.gs_lancamentos
  for all to authenticated
  using (user_id = coalesce(public.orc_workspace_id(), auth.uid()))
  with check (user_id = coalesce(public.orc_workspace_id(), auth.uid()));

drop policy if exists "gs_config_workspace" on public.gs_config;
create policy "gs_config_workspace" on public.gs_config
  for all to authenticated
  using (user_id = coalesce(public.orc_workspace_id(), auth.uid()))
  with check (user_id = coalesce(public.orc_workspace_id(), auth.uid()));

grant select, insert, update, delete on public.gs_lancamentos to authenticated;
grant select, insert, update, delete on public.gs_config to authenticated;
