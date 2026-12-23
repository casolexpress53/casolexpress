-- =====================================================================
-- Casol Express · Várias parceiras (JMS, AM, iMile…)  |  Rode depois de otimizacao.sql e ANTES de publicar o app (repetível)
-- 1) cada parceira tem o seu acerto: o mesmo motorista pode ter um por parceira na mesma quinzena
-- 2) o motorista recebe o NOME da parceira de cada parada. A tarifa que ela paga à Casol continua fora.
-- 3) funcionário com a aba Ajustes consegue salvar motoristas e parceiras.
-- =====================================================================
begin;

-- os acertos que já existem são da primeira parceira cadastrada
update public.acertos
   set extra = extra || jsonb_build_object('empresaId', (select id from public.empresas where not coalesce((extra->>'separada')::boolean, false) order by seq limit 1))
 where not (extra ? 'empresaId') and exists (select 1 from public.empresas where not coalesce((extra->>'separada')::boolean, false));

alter table public.acertos drop constraint if exists acertos_motorista_id_ini_key;
create unique index if not exists acertos_motorista_ini_parceira on public.acertos (motorista_id, ini, coalesce(extra->>'empresaId', ''));

create or replace function public.motorista_meus_dados() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare mid uuid; res jsonb;
        hoje date := (now() at time zone 'America/Sao_Paulo')::date;
        ini date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date;
begin
  select id into mid from public.motoristas where user_id = auth.uid() and ativo;
  if mid is null then return jsonb_build_object('erro','motorista_nao_vinculado'); end if;
  with ps as (
    select p.*, r.empresa_id as emp_id, r.data as rdata
      from public.paradas p join public.romaneios r on r.id = p.romaneio_id
     where p.motorista_id = mid
       and (p.status = 'pendente' or r.data >= ini or (p.baixa_em at time zone 'America/Sao_Paulo')::date = hoje)
  ), rs as (
    select distinct romaneio_id as id, rdata as data, emp_id as empresa_id from ps
  ), es as (
    select e.id, e.nome, e.prazo_dias, e.extra, e.seq from public.empresas e
     where e.id in (select empresa_id from rs)
        or e.id::text in (select a.extra->>'empresaId' from public.acertos a where a.motorista_id = mid)
  )
  select jsonb_build_object(
    'motorista', (select to_jsonb(m) - 'user_id' from public.motoristas m where m.id = mid),
    'valor_padrao', (select valor_padrao from public.ajustes where id = 1),
    'reducao_atraso', (select case when a.extra->'reducaoAtraso' is null then null else jsonb_set(a.extra->'reducaoAtraso', '{isencoes}',
         coalesce((select jsonb_agg(i) from jsonb_array_elements(coalesce(a.extra->'reducaoAtraso'->'isencoes', '[]'::jsonb)) i
                    where i->>'motoristaId' is null or i->>'motoristaId' = mid::text), '[]'::jsonb)) end from public.ajustes a where a.id = 1),
    'sla_padrao', (select sla from public.ajustes where id = 1),
    'fechamento', (select extra->'fechamento' from public.ajustes where id = 1),
    'prazos_cidade', (select extra->'prazosCidade' from public.ajustes where id = 1),
    -- paradas pendentes ou baixadas hoje vão completas; as antigas só com o que o SLA e o extrato usam (menos dados trafegados)
    'paradas', coalesce((select jsonb_agg(
        case when ps.status = 'pendente' or (ps.baixa_em at time zone 'America/Sao_Paulo')::date = hoje
          then jsonb_build_object('id',ps.id,'romaneio_id',ps.romaneio_id,'endereco',ps.endereco,'bairro',ps.bairro,'cidade',ps.cidade,'cliente',ps.cliente,'pacotes',ps.pacotes,'status',ps.status,'baixa_em',ps.baixa_em,'carregado_em',ps.extra->>'carregadoEm')
          else jsonb_build_object('id',ps.id,'romaneio_id',ps.romaneio_id,'cidade',ps.cidade,'pacotes',(select coalesce(jsonb_agg(0), '[]'::jsonb) from generate_series(1, cardinality(ps.pacotes))),'status',ps.status,'baixa_em',ps.baixa_em,'carregado_em',ps.extra->>'carregadoEm') end
        order by ps.seq) from ps), '[]'::jsonb),
    'acertos', coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'ini',a.ini,'fim',a.fim,'descontos',a.descontos,'aprovado_em',a.aprovado_em,'lancamento_id',a.lancamento_id,'extra',a.extra,
                'valor_pago',(select l.valor from public.lancamentos l where l.id = a.lancamento_id)) order by a.ini desc) from public.acertos a where a.motorista_id = mid), '[]'::jsonb),
    'romaneios', coalesce((select jsonb_agg(jsonb_build_object('id',rs.id,'data',rs.data,'empresa_id',rs.empresa_id)) from rs), '[]'::jsonb),
    'empresas', coalesce((select jsonb_agg(jsonb_build_object('id',es.id,'nome',es.nome,'prazo_dias',es.prazo_dias,'separada',es.extra->'separada','desconto_meta',es.extra->'descontoMeta') order by es.seq) from es), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- 3) funcionário com a aba Ajustes: antes ele via motoristas e parceiras, mas o banco recusava ao salvar
do $$
declare t text;
begin
  foreach t in array array['empresas','motoristas','paradas'] loop
    execute format('drop policy if exists operador_w on public.%I', t);
    execute format('create policy operador_w on public.%I for all to authenticated using ((select public.op_algum(array[''romaneio'',''entregas'',''motorista'',''ajustes'']))) with check ((select public.op_algum(array[''romaneio'',''entregas'',''motorista'',''ajustes''])))', t);
  end loop;
end $$;

commit;
