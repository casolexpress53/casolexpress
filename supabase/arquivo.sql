-- Casol Express · histórico arquivado (rode depois de backup.sql). Pode rodar de novo sem efeito colateral.
-- NADA é apagado nem movido: "arquivado" quer dizer só que o app não carrega aquele período ao abrir, e busca quando alguém precisa.
-- Aqui ficam o apoio para achar pacotes antigos na importação e o índice que mantém leve a conferência a cada 30 s.
begin;
create index if not exists paradas_pacotes on public.paradas using gin (pacotes);
create index if not exists paradas_versao on public.paradas (versao);
-- dia mais antigo (até p_ate) em que algum destes pacotes já está no sistema; nulo = nenhum. Respeita as permissões (RLS).
create or replace function public.pacotes_arquivados(p_codigos text[], p_ate date) returns date
language sql stable security invoker set search_path = public as $$
  select min(r.data) from public.paradas p join public.romaneios r on r.id = p.romaneio_id where p.pacotes && p_codigos and r.data <= p_ate;
$$;
revoke all on function public.pacotes_arquivados(text[], date) from public, anon;
grant execute on function public.pacotes_arquivados(text[], date) to authenticated;
commit;
