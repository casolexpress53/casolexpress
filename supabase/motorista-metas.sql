-- =====================================================================
-- Casol Express · Metas (SLA) na tela do motorista  |  Rode depois de sincronizacao.sql (repetível)
-- O motorista recebe as paradas do mês (com o romaneio) e só o PRAZO das empresas, para ver o próprio SLA.
-- Nome e tarifa das empresas NÃO vão para o motorista.
-- =====================================================================
create or replace function public.motorista_meus_dados() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare mid uuid; res jsonb;
        hoje date := (now() at time zone 'America/Sao_Paulo')::date;
        ini date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date;   -- mês passado + atual: dá para ver a quinzena anterior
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
    select e.id, e.prazo_dias from public.empresas e where e.id in (select empresa_id from rs)
  )
  select jsonb_build_object(
    'motorista', (select to_jsonb(m) - 'user_id' from public.motoristas m where m.id = mid),
    'valor_padrao', (select valor_padrao from public.ajustes where id = 1),
    -- as isenções (feriados) de OUTROS motoristas não vão para este motorista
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
    'empresas', coalesce((select jsonb_agg(jsonb_build_object('id',es.id,'prazo_dias',es.prazo_dias)) from es), '[]'::jsonb)
  ) into res;
  return res;
end $$;
