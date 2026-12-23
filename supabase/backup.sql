-- Casol Express · cópia de segurança diária no Google Drive da Casol (rode depois de parceiras.sql). Pode rodar de novo sem efeito colateral.
-- Quem copia é um script na conta Google da própria Casol (docs/BACKUP-DRIVE.md). Ele se identifica com um código secreto
-- que o dono gera em Ajustes → Dados; aqui fica só o resumo (hash) do código, nunca o código. Gerar outro invalida o anterior.
-- O código só LÊ: não altera nem apaga nenhum dado da operação.
begin;

create table if not exists public.backup_config (
  id int primary key default 1 check (id = 1),
  hash bytea,
  gerado_em timestamptz,
  ultimo_em timestamptz,
  ultimo jsonb
);
alter table public.backup_config enable row level security;      -- sem política: ninguém acessa direto, só pelas funções abaixo
revoke all on public.backup_config from public, anon, authenticated;

create or replace function public.backup_gerar_codigo() returns text
language plpgsql security definer set search_path = public as $$
declare cod text;
begin
  if not public.eh_dono() then raise exception 'sem_permissao'; end if;
  cod := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.backup_config (id, hash, gerado_em) values (1, sha256(convert_to(cod, 'UTF8')), now())
    on conflict (id) do update set hash = excluded.hash, gerado_em = excluded.gerado_em;
  return cod;
end $$;

create or replace function public.backup_situacao() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_dono() then raise exception 'sem_permissao'; end if;
  return coalesce((select jsonb_build_object('gerado_em', gerado_em, 'ultimo_em', ultimo_em, 'ultimo', ultimo) from public.backup_config where id = 1), '{}'::jsonb);
end $$;

create or replace function public.backup_confere(p_codigo text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_codigo is null or length(p_codigo) <> 64
     or not exists (select 1 from public.backup_config where id = 1 and hash = sha256(convert_to(p_codigo, 'UTF8'))) then
    raise exception 'codigo_invalido';
  end if;
end $$;

-- quantas linhas tem cada tabela (o script confere se copiou tudo)
create or replace function public.backup_contagem(p_codigo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text; n bigint; r jsonb := '{}';
begin
  perform public.backup_confere(p_codigo);
  foreach t in array array['perfis','empresas','motoristas','romaneios','paradas','lancamentos','acertos','veiculos','ajustes','colaboradores','pontos','pedidos_ponto','notas_fiscais'] loop
    execute format('select count(*) from public.%I', t) into n;
    r := r || jsonb_build_object(t, n);
  end loop;
  return r;
end $$;

-- uma página de uma tabela. As grandes andam pelo `seq`; as pequenas vêm inteiras. Devolve { linhas, proximo } (proximo nulo = acabou).
create or replace function public.backup_pagina(p_codigo text, p_tabela text, p_depois bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb; lim constant int := 5000;
begin
  perform public.backup_confere(p_codigo);
  if p_tabela in ('empresas','motoristas','romaneios','paradas','lancamentos','acertos','veiculos') then
    execute format('select jsonb_build_object(''linhas'', coalesce(jsonb_agg(to_jsonb(x) order by x.seq), ''[]''::jsonb), ''proximo'', case when count(*) = %s then max(x.seq) end) from (select * from public.%I where seq > $1 order by seq limit %s) x', lim, p_tabela, lim)
      into r using coalesce(p_depois, 0);
  elsif p_tabela in ('perfis','ajustes','colaboradores','pontos','pedidos_ponto','notas_fiscais') then
    execute format('select jsonb_build_object(''linhas'', coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb), ''proximo'', null) from public.%I x', p_tabela) into r;
  else
    raise exception 'tabela_invalida';
  end if;
  return r;
end $$;

create or replace function public.backup_concluir(p_codigo text, p_resumo jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.backup_confere(p_codigo);
  if length(p_resumo::text) > 4000 then raise exception 'resumo_grande'; end if;
  update public.backup_config set ultimo_em = now(), ultimo = p_resumo where id = 1;
end $$;

revoke all on function public.backup_gerar_codigo(), public.backup_situacao(), public.backup_confere(text), public.backup_contagem(text), public.backup_pagina(text, text, bigint), public.backup_concluir(text, jsonb) from public, anon, authenticated;
grant execute on function public.backup_gerar_codigo(), public.backup_situacao() to authenticated;
grant execute on function public.backup_contagem(text), public.backup_pagina(text, text, bigint), public.backup_concluir(text, jsonb) to anon;

commit;
