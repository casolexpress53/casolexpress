import { useMemo, useState } from 'react';
import { horaBR, hojeBRT, reporteHxH } from '../hxh.js';
import { brl, dataBR, num, PERIODOS, periodo } from '../lib.js';
import { descontoAtraso, regraAtraso, resumoMeta } from '../atraso.js';
import { avaliarSla, METRICAS_SLA, STATUS_SLA, temAlgumaMeta } from '../sla.js';
import { act, souDono, useHistorico, useParceira } from '../store.js';
import { Aviso, Chips, Icon, Vazio } from '../ui.jsx';
import FiltroPeriodo, { useFiltroPeriodo } from '../components/FiltroPeriodo.jsx';
import AtrasoDias from '../components/AtrasoDias.jsx';
import { gerarPdf } from '../pdf.js';
import { COLUNAS_DESCONTO, linhasDescontosDe } from '../relatorio-meta.js';
import { avisosPeriodo, textoAvisos } from '../relatorios.js';
import { isencoesDe } from '../atraso.js';
import { H2 } from '../components/Recolher.jsx';

/* resultado de uma meta: valor real (colorido) e a meta ao lado */
export const CelulaSla = ({ r }) => (r ? (
  <div><span className={`tag ${r.ok == null ? '' : r.ok ? 'ok' : 'bad'}`}>{r.texto}</span><div className="small muted">meta {r.alvoTexto}</div></div>
) : <span className="muted">—</span>);

const pctFmt = (v) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;
const ddmm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);

/* Quem entregou depois do horário limite no período: ranking de "ofensores", com o detalhe por dia e a opção de isentar (feriado). */
function Ofensores({ S, Ss, linhas, pont, P }) {
  const [aberto, setAberto] = useState('');
  const [f, setF] = useState({ data: '', motivo: 'feriado' });
  const podeEditar = souDono();
  const lista = linhas.map((l) => ({ q: pont.por[l.motoristaId], m: S.motoristas.find((x) => x.id === l.motoristaId) })).filter((x) => x.m && x.q?.abaixo > 0).sort((a, b) => b.q.abaixo - a.q.abaixo || b.q.desconto - a.q.desconto);
  const regraLigada = !!S.ajustes.reducaoAtraso?.ativo || Object.values(pont.por).some((q) => q?.regra);
  const isencoes = isencoesDe(S).slice().sort((a, b) => b.data.localeCompare(a.data));
  return (
    <div className="card">
      <H2 id="ofensores">Quem não bateu a meta do dia (ofensores)</H2>
      <p className="sub">Motoristas que, em algum dia do período, entregaram até o horário de corte menos que a meta. Abra o motorista para ver os dias, a performance de cada um e isentar um dia (feriado, exceção). Dia isento não desconta. O dia só aparece depois do horário de corte.</p>
      {!regraLigada ? <p className="muted small">A regra está desligada. Ligue em Ajustes → Desconto por meta do dia.</p> : !lista.length ? <p className="muted">Ninguém ficou abaixo da meta neste período.</p> : (
        <div className="list">
          {lista.map(({ q, m }, i) => (
            <div key={m.id}>
              <button className="item" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left' }} onClick={() => setAberto(aberto === m.id ? '' : m.id)} aria-expanded={aberto === m.id}>
                <span><b>{i + 1}. {m.nome}</b><br /><span className="muted small">{num(q.abaixo)} de {num(q.fechados)} dia(s) abaixo da meta de {q.regra.meta}%</span></span>
                <span className="row">{q.desconto > 0 ? <span className="tag bad">− {brl(q.desconto)}</span> : <span className="muted small">sem desconto</span>}</span>
              </button>
              {aberto === m.id && <div style={{ padding: '0 4px 14px' }}>{Ss.map((E) => { const mE = E.motoristas.find((x) => x.id === m.id); return mE && resumoMeta(E, mE, P.ini, P.fim).dias.length > 0 && <div key={E.escopo || 'u'}>{Ss.length > 1 && <h3 className="alvo">{E.empresas[0].nome}</h3>}<AtrasoDias S={E} m={mE} ini={P.ini} fim={P.fim} editavel={podeEditar} /></div>; })}</div>}
            </div>
          ))}
        </div>
      )}
      <h3 style={{ font: 'italic 700 16px var(--f1)', textTransform: 'uppercase', margin: '18px 0 6px' }}>Dias sem desconto (feriados e exceções)</h3>
      {isencoes.length === 0 ? <p className="small muted">Nenhum dia cadastrado.</p> : (
        <div className="list small">{isencoes.map((i) => (
          <div className="item" key={i.id}><span><b>{dataBR(i.data)}</b>{i.motivo ? ` · ${i.motivo}` : ''} · {i.motoristaId ? `só ${S.motoristas.find((x) => x.id === i.motoristaId)?.nome || '—'}` : 'todos os motoristas'}</span>
            {podeEditar && <button className="btn sm" onClick={() => act.removerIsencao(i.id)}>Remover</button>}</div>
        ))}</div>
      )}
      {podeEditar && (
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end', marginTop: 10 }}>
          <label className="f">Dia<input className="inp" type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
          <label className="f" style={{ flex: '1 1 160px' }}>Motivo<input className="inp" maxLength={80} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></label>
          <button className="btn ac" disabled={!f.data} onClick={() => { act.isentarDia(f.data, null, f.motivo); setF({ data: '', motivo: 'feriado' }); }}>Isentar o dia para todos</button>
        </div>
      )}
    </div>
  );
}

/* Reporte Hora a Hora por motorista, no mesmo formato da planilha de controle da Casol */
function Reporte({ ir }) {
  const { G, S, Ss, todas } = useParceira();
  const parc = todas ? 'Todas' : G.empresas.length > 1 ? S.empresas[0]?.nome : '';
  const hoje = hojeBRT();
  const ultimo = useMemo(() => {   // abre no último dia em que alguém carregou; pacote ainda sem motorista (na base) não conta como dia carregado
    const com = new Set(); for (const p of S.paradas) if (p.motoristaId) com.add(p.romaneioId);
    const dias = S.romaneios.filter((r) => r.data <= hoje), ult = (l) => l.reduce((m, r) => (r.data > m ? r.data : m), '');
    return ult(dias.filter((r) => com.has(r.id))) || ult(dias) || hoje;
  }, [S.romaneios, S.paradas, hoje]);
  const naBase = useMemo(() => { const ids = new Set(S.romaneios.filter((r) => r.data > ultimo && r.data <= hoje).map((r) => r.id)); return S.paradas.reduce((t, p) => t + (!p.motoristaId && ids.has(p.romaneioId) ? p.pacotes.length : 0), 0); }, [S.romaneios, S.paradas, ultimo, hoje]);
  const [modo, setModo] = useState('dia');
  const [dia, setDia] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const P = modo === 'dia' ? { ini: dia || ultimo, fim: dia || ultimo } : modo === 'datas' ? { ini: de || ultimo, fim: ate || hoje } : periodo(modo);
  useHistorico(P.ini);
  const { linhas, tot } = useMemo(() => reporteHxH(S, P.ini, P.fim, hoje), [S, P.ini, P.fim, hoje]);
  const pont = useMemo(() => { const o = {}; let ab = 0, desc = 0, fech = 0; for (const E of Ss) { const ms = new Map(E.motoristas.map((x) => [x.id, x])); for (const l of linhas) { const m = ms.get(l.motoristaId); if (!m) continue; const q = resumoMeta(E, m, P.ini, P.fim), t = (o[l.motoristaId] ||= { regra: null, abaixo: 0, fechados: 0, desconto: 0 }); t.regra ||= q.regra; for (const k of ['abaixo', 'fechados', 'desconto']) t[k] += q[k]; ab += q.abaixo; fech += q.fechados; desc += q.desconto; } } return { por: o, ab, fech, desc }; }, [S, linhas, P.ini, P.fim]); // eslint-disable-line react-hooks/exhaustive-deps
  const regraG = S.ajustes.reducaoAtraso?.ativo ? S.ajustes.reducaoAtraso : null;
  const sub = `${dataBR(P.ini)} a ${dataBR(P.fim)}${parc ? ` · ${parc}` : ''}`;
  /* PDFs: TODOS os motoristas (os sem pacotes no período aparecem zerados) e avisos do que ficou de fora. */
  const avisos = avisosPeriodo(S, P.ini, P.fim);
  const pdfSla = () => gerarPdf({
    titulo: 'SLA dos motoristas', subtitulo: sub, arquivo: `sla-${parc ? `${parc}-` : ''}${P.ini}-${P.fim}.pdf`,
    colunas: ['Motorista', 'Carregados', 'Entregue', 'Vence hoje', 'No prazo', 'Fora do prazo', 'Performance', 'Dias abaixo da meta', 'Desconto'],
    linhas: S.motoristas.map((m) => {
      const l = linhas.find((x) => x.motoristaId === m.id), q = pont.por[m.id], nome = m.nome + (m.ativo === false ? ' (desligado)' : '');
      if (!l) return [nome, '0', '0', '0', '0', '0', '—', q?.regra ? `0 de ${num(q.fechados)}` : '—', '—'];
      return [nome, num(l.carregados), num(l.ent), num(l.vence), num(l.prazo), num(l.fora), pctFmt(l.performance), q?.regra ? `${num(q.abaixo)} de ${num(q.fechados)}` : '—', q?.desconto > 0 ? `− ${brl(q.desconto)}` : '—'];
    }),
    resumo: [['Motoristas no relatório', num(S.motoristas.length)], ['Performance geral', tot.carregados ? pctFmt(tot.performance) : '—'], ['Carregados', num(tot.carregados)], ['Entregues', num(tot.ent)], ['Total descontado', brl(pont.desc)]],
    nota: [textoAvisos(avisos), 'Performance = entregues ÷ carregados. Dias abaixo da meta: pacotes entregues até o horário de corte ÷ carregados no dia, abaixo da meta definida em Ajustes.'].filter(Boolean).join('\n\n'),
  });
  const pdfDescontos = () => { const lista = S.motoristas.filter((m) => m.tipo !== 'fixo'); const r = linhasDescontosDe(Ss, (m) => m.tipo !== 'fixo')(P.ini, P.fim); return gerarPdf({ titulo: 'Descontos por meta do dia', subtitulo: sub, arquivo: `descontos-${parc ? `${parc}-` : ''}${P.ini}-${P.fim}.pdf`, colunas: COLUNAS_DESCONTO, linhas: r.linhas, resumo: [['Motoristas no relatório', num(lista.length)], ['Dias analisados', num(r.dias)], ['Dias abaixo da meta', num(r.abaixo)], ['Total descontado', brl(r.total)]], nota: [textoAvisos(avisos), 'Abaixo da meta: desconto em todos os pacotes carregados no dia. Dias isentos não descontam.'].filter(Boolean).join('\n\n') }); };
  const semPrazo = !S.ajustes.prazosCidade || !Object.keys(S.ajustes.prazosCidade).length;
  return (
    <>
    <div className="card">
      <H2 id="reporte-hxh">Reporte hora a hora</H2>
      <p className="sub">Igual à planilha de controle: pacotes <b>carregados</b> de cada motorista e quantos já foram <b>entregues</b>, <b>vencem hoje</b>, estão <b>no prazo</b> ou <b>fora do prazo</b>. Performance = entregues ÷ carregados.</p>
      <div className="row between" style={{ margin: '8px 0 12px', flexWrap: 'wrap', gap: 8 }}>
        <Chips opcoes={[['dia', 'Um dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['datas', 'Escolher datas']]} valor={modo} onChange={setModo} />
        {modo === 'datas' && <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}><label className="f">De<input className="inp" type="date" value={de || P.ini} max={ate || hoje} onChange={(e) => setDe(e.target.value)} /></label><label className="f">Até<input className="inp" type="date" value={ate || P.fim} min={de || undefined} max={hoje} onChange={(e) => setAte(e.target.value)} /></label></div>}
        {modo === 'dia' && <label className="row" style={{ gap: 8 }}><span className="small muted">Dia carregado</span><input className="inp" type="date" value={dia || ultimo} max={hoje} onChange={(e) => setDia(e.target.value)} /></label>}
      </div>
      {naBase > 0 && modo === 'dia' && P.ini === ultimo && <p className="small" role="status" style={{ marginBottom: 12 }}><b>{num(naBase)} pacote(s) mais recentes ainda estão sem motorista</b> e não entram aqui até alguém carregar. <button className="btn sm" onClick={() => ir?.('romaneio')}>Distribuir</button></p>}
      {avisos.length > 0 && <div className="card" role="status" style={{ padding: 12, borderColor: 'var(--ac)', marginBottom: 12 }}><b className="small">Atenção: o que está fora dos números</b><ul className="small" style={{ margin: '6px 0 0 18px', padding: 0 }}>{avisos.map((x) => <Aviso key={x} texto={x} />)}</ul></div>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '0 0 12px' }}><button className="btn sm" onClick={pdfSla}><Icon n="print" size={16} /> SLA do período (PDF)</button><button className="btn sm" onClick={pdfDescontos}><Icon n="print" size={16} /> Descontos por dia (PDF)</button></div>
      {S.ajustes.reducaoAtraso?.ativo ? null : <p className="small muted">O desconto por meta do dia está <b>desligado</b>{parc && !todas ? ` para ${parc}` : ''}. Ligue em Ajustes{parc && !todas ? ' → Parceiras' : ' → Desconto por meta do dia'}.</p>}
      {semPrazo && <p className="small muted">Prazo por cidade ainda não cadastrado: todas as cidades contam como D + 0 (vence no dia do carregamento). <button className="btn sm" onClick={() => ir?.('ajustes')}>Cadastrar prazos</button></p>}
      <div className="grid g3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', margin: '10px 0' }}>
        <div className="card"><div className="k-l">Performance</div><div className="k-v">{tot.carregados ? pctFmt(tot.performance) : '—'}</div></div>
        <div className="card"><div className="k-l">Carregados</div><div className="k-v">{num(tot.carregados)}</div></div>
        <div className="card"><div className="k-l">✅ Entregue</div><div className="k-v">{num(tot.ent)}</div></div>
        <div className="card"><div className="k-l">⚠️ Vence hoje</div><div className="k-v">{num(tot.vence)}</div></div>
        <div className="card"><div className="k-l">🕒 No prazo</div><div className="k-v">{num(tot.prazo)}</div></div>
        <div className="card"><div className="k-l">🚨 Fora do prazo</div><div className="k-v" style={tot.fora ? { color: 'var(--bad)' } : undefined}>{num(tot.fora)}</div></div>
        <div className="card"><div className="k-l">🎯 Meta do dia{regraG ? ` (${regraG.metaPct ?? 95}% até ${regraG.hora})` : ''}</div><div className="k-v">{regraG ? num(pont.ab) : '—'}</div><div className="k-s">{regraG ? `dia(s) abaixo da meta${pont.desc > 0 ? ` · − ${brl(pont.desc)}` : ''}` : 'regra desligada'}</div></div>
      </div>
      {linhas.length > 0 && S.motoristas.some((m) => !linhas.find((l) => l.motoristaId === m.id)) && <p className="small muted">Sem pacotes neste período (aparecem zerados nos PDFs): {S.motoristas.filter((m) => !linhas.find((l) => l.motoristaId === m.id)).map((m) => m.nome + (m.ativo === false ? ' (desligado)' : '')).join(', ')}.</p>}
      {!linhas.length ? <Vazio titulo="Nada carregado neste período" texto={S.paradas.some((p) => p.motoristaId) ? `O último dia com pacotes carregados por motorista foi ${dataBR(ultimo)}. Escolha essa data, a semana ou o mês.` : 'Importe o relatório da plataforma em Romaneio para ver o reporte deste período.'} /> : (
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Turno</th><th>Carregamento</th><th>1ª entrega</th><th>Última</th><th>Motorista</th><th className="r">Carregados</th><th className="r">✅ Entregue</th><th className="r">⚠️ Vence hoje</th><th className="r">🕒 No prazo</th><th className="r">🚨 Fora do prazo</th><th className="r">Performance</th><th className="r">🎯 Dias abaixo da meta</th><th className="r">Desconto</th><th>Cidade</th><th>Tempo de entrega</th><th>Dia carregado</th></tr></thead>
          <tbody>{linhas.map((l) => (
            <tr key={l.motoristaId}>
              <td>{l.turno || '—'}</td>
              <td>{l.carga ? horaBR(l.carga) : '—'}</td>
              <td>{l.primeira ? horaBR(l.primeira) : 'Não iniciada'}</td>
              <td>{l.ultima ? horaBR(l.ultima) : 'Não iniciada'}</td>
              <td><b>{l.nome}</b></td>
              <td className="r">{num(l.carregados)}</td>
              <td className="r">{num(l.ent)}</td>
              <td className="r">{l.vence ? <span className="tag warn">{num(l.vence)}</span> : 0}</td>
              <td className="r">{num(l.prazo)}</td>
              <td className="r">{l.fora ? <span className="tag bad">{num(l.fora)}</span> : 0}</td>
              <td className="r"><span className={`tag ${l.performance >= 0.9 ? 'ok' : l.performance >= 0.7 ? 'warn' : 'bad'}`}>{pctFmt(l.performance)}</span></td>
              {(() => { const q = pont.por[l.motoristaId]; return (<>
                <td className="r">{!q?.regra ? <span className="muted">—</span> : q.abaixo ? <span className="tag bad">{num(q.abaixo)} de {num(q.fechados)}</span> : <span className="tag ok">{q.fechados ? `0 de ${num(q.fechados)}` : 'em andamento'}</span>}</td>
                <td className="r">{q?.desconto > 0 ? <span className="tag bad">− {brl(q.desconto)}</span> : <span className="muted">—</span>}</td>
              </>); })()}
              <td>{l.cidade || '—'}</td>
              <td>D + {l.prazoCidade}</td>
              <td>{ddmm(l.diaCarga)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
    <Ofensores S={S} Ss={Ss} linhas={linhas} pont={pont} P={P} />
    </>
  );
}

/* Gestão: reporte igual ao controle da Casol e, abaixo, as metas acordadas (definidas em Ajustes). */
export default function Sla({ ir }) {
  const { S, Ss } = useParceira();
  const per = useFiltroPeriodo('mes', { tudo: false });
  const P = useMemo(() => per.P, [per.P.ini, per.P.fim]); // eslint-disable-line react-hooks/exhaustive-deps
  const linhas = useMemo(() => {
    const ordem = { abaixo: 0, ok: 1, sem_dados: 2, sem_meta: 3 };
    return S.motoristas.filter((m) => m.ativo !== false).map((m) => ({ m, r: avaliarSla(S, m, P.ini, P.fim) })).sort((a, b) => ordem[a.r.status] - ordem[b.r.status] || a.m.nome.localeCompare(b.m.nome));
  }, [S, P.ini, P.fim]);
  const cont = (st) => linhas.filter((l) => l.r.status === st).length;

  if (!S.motoristas.length) return <div className="card"><Vazio titulo="Sem motoristas" texto="Cadastre motoristas em Ajustes para acompanhar o SLA." /></div>;

  return (
    <div className="stack">
      <Reporte ir={ir} />
      {!temAlgumaMeta(S) ? (
        <div className="card"><H2>Metas por motorista</H2><p className="sub">Opcional: defina metas (taxa de entrega, ocorrências, prazo, pacotes por dia) e a regra de cada motorista em Ajustes.</p>
          <button className="btn" onClick={() => ir?.('ajustes')}><Icon n="sliders" size={18} /> Configurar metas</button></div>
      ) : (<>
        <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}><FiltroPeriodo f={per} /><button className="btn sm" onClick={() => ir?.('ajustes')}><Icon n="sliders" size={16} /> Editar metas</button></div>
        <div className="grid g3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <div className="card"><div className="k-l">Cumprindo as metas</div><div className="k-v">{cont('ok')}</div></div>
          <div className="card"><div className="k-l">Abaixo da meta</div><div className="k-v" style={cont('abaixo') ? { color: 'var(--bad)' } : undefined}>{cont('abaixo')}</div></div>
          <div className="card"><div className="k-l">Sem dados ou sem meta</div><div className="k-v">{cont('sem_dados') + cont('sem_meta')}</div></div>
        </div>
        <div className="card">
          <H2>Metas por motorista</H2>
          <p className="sub">Só entram pacotes com baixa (entregue ou ocorrência). Quem está abaixo aparece primeiro.</p>
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Motorista</th><th>Situação</th>{METRICAS_SLA.map((x) => <th key={x.k}>{x.rotulo}</th>)}<th>Atraso no pagamento</th><th className="r">Pacotes</th></tr></thead>
            <tbody>{linhas.map(({ m, r }) => {
              const [cls, rot] = STATUS_SLA[r.status];
              return (
                <tr key={m.id}>
                  <td><b>{m.nome}</b></td>
                  <td><span className={`tag ${cls}`}>{rot}{r.status === 'abaixo' ? ` (${r.abaixo})` : ''}</span></td>
                  {METRICAS_SLA.map((x) => <td key={x.k}><CelulaSla r={r.regras.find((g) => g.k === x.k)} /></td>)}
                  <td className="small">{(() => { const e = { total: 0, pacotes: 0 }; for (const E of Ss) { const mE = E.motoristas.find((x) => x.id === m.id); if (!mE) continue; const d = descontoAtraso(E, mE, P.ini, P.fim); e.total += d.total; e.pacotes += d.pacotes; } return e.total > 0 ? <span className="tag bad">− {brl(e.total)} ({num(e.pacotes)} pacote(s) fora do horário)</span> : regraAtraso(S, m) ? <span className="muted">sem atraso</span> : <span className="muted">—</span>; })()}</td>
                  <td className="r">{num(r.entregues)}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </div>
      </>)}
    </div>
  );
}
