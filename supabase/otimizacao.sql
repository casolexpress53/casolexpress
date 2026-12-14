-- =====================================================================
-- Casol Express · Otimização de tráfego (plano Free)  |  repetível
-- O app NÃO baixa mais tudo a cada 30 s: pergunta um resumo minúsculo e só baixa o que mudou.
-- =====================================================================

-- 1) quando cada parada mudou (para baixar só as alteradas)
alter table public.paradas add column if not exists atualizado_em timestamptz not null default now();
create index if not exists paradas_atualizado_em on public.paradas (atualizado_em);
create or replace function public.toca_atualizado_em() returns trigger
language plpgsql set search_path = public as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists toca_atualizado_em on public.paradas;
create trigger toca_atualizado_em before insert or update on public.paradas for each row execute function public.toca_atualizado_em();

-- 2) resumo para dono/equipe: por tabela, quantas linhas e a soma das versões (qualquer mudança altera). Respeita as permissões (RLS).
create or replace function public.resumo_dados() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  return jsonb_build_object(
    'empresas',    (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.empresas),
    'motoristas',  (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.motoristas),
    'romaneios',   (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.romaneios),
    'paradas',     (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.paradas),
    'lancamentos', (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.lancamentos),
    'acertos',     (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.acertos),
    'veiculos',    (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.veiculos),
    'ajustes',     (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.ajustes));
end $$;
revoke all on function public.resumo_dados() from public, anon;
grant execute on function public.resumo_dados() to authenticated;

-- 3) resumo para o motorista (só do que é dele)
create or replace function public.motorista_resumo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare mid uuid;
begin
  select id into mid from public.motoristas where user_id = auth.uid() and ativo;
  if mid is null then return jsonb_build_object('erro', 'motorista_nao_vinculado'); end if;
  return jsonb_build_object(
    'p', (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.paradas where motorista_id = mid),
    'a', (select jsonb_build_array(count(*), coalesce(sum(versao), 0)) from public.acertos where motorista_id = mid),
    'm', (select versao from public.motoristas where id = mid),
    'j', (select versao from public.ajustes where id = 1),
    'e', (select coalesce(sum(versao), 0) from public.empresas));
end $$;
revoke all on function public.motorista_resumo() from public, anon;
grant execute on function public.motorista_resumo() to authenticated;
