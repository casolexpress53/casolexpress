import { useEffect, useMemo, useState } from 'react';
import { addDias, brl, comissoesAbertas, custoMotoristas, dataBR, fluxoPeriodo, hoje, metricas, num, PERIODOS, pct, periodo, rotuloMes, saldoHoje, saldoPrevisto, valorMotorista } from '../lib.js';
import { gerarPdf } from '../pdf.js';
import { definirParceira, useParceira } from '../store.js';
import { escopos, nomeParceira } from '../parceiras.js';
import { Delta, Icon, Vazio } from '../ui.jsx';
import FiltroPeriodo, { useFiltroPeriodo } from '../components/FiltroPeriodo.jsx';
import { CartaoAtrasos } from '../components/Atrasos.jsx';
import { H2 } from '../components/Recolher.jsx';
import { useNotasNovas } from '../notas.js';
import { avisosPeriodo, textoAvisos } from '../relatorios.js';

export default function Painel({ ir }) {
  const { G, S, emp } = useParceira();          // G: tudo (saldo e caixa são um só) · S: a parceira escolhida no topo, ou todas
  const per = useFiltroPeriodo((() => { try { const v = localStorage.getItem('casol_per'); return v && v !== 'datas' && v !== 'tudo' && v !== 'mespick' ? v : 'mes'; } catch { return 'mes'; } })(), { tudo: false });
  const [mot, setMot] = useState('');

  const h = hoje();
  const nf = useNotasNovas();
  const P = useMemo(() => per.P, [per.P.ini, per.P.fim]); // eslint-disable-line react-hooks/exhaustive-deps
  useMemo(() => { try { if (per.chave !== 'datas' && per.chave !== 'mespick') localStorage.setItem('casol_per', per.chave); } catch { /* ok */ } }, [per.chave]);
  useEffect(() => { setMot(''); }, [emp]);
  const f = { motoristaId: mot };
  const M = useMemo(() => metricas(S, { ...P, ...f }), [S, P, emp, mot]);
  const A = useMemo(() => metricas(S, { ...P.ant, ...f }), [S, P, emp, mot]);
  const dias14 = useMemo(() => metricas(S, { ini: addDias(h, -13), fim: h, ...f }).porDia, [S, emp, mot]);
  const abertas = useMemo(() => comissoesAbertas(S), [S]);
  const semMotorista = useMemo(() => S.paradas.filter((p) => !p.motoristaId && p.status === 'pendente').length, [S.paradas]);

  if (!S.romaneios.length) {
    return <div className="card"><Vazio titulo="Nada por aqui ainda" texto="Importe o primeiro romaneio para o painel ganhar vida, ou carregue os dados fictícios em Ajustes.">
      <div className="row" style={{ justifyContent: 'center' }}><button className="btn ac" onClick={() => ir('romaneio')}><Icon n="upload" size={18} /> Importar romaneio</button></div>
    </Vazio></div>;
  }

  const custo = custoMotoristas(S, P.ini, P.fim, M.porMotorista, mot);
  const fluxo = fluxoPeriodo(S, P.ini, P.fim);
  const sobra = M.receita - custo.total;
  const total = M.entregues + M.ocorrencias;
  const noPrazo = M.entregues ? M.noPrazo / M.entregues : 0;
  const ocorr = total ? M.ocorrencias / total : 0;
  const custoPct = M.entregues ? (custo.total + (emp ? 0 : fluxo.despesas)) / M.entregues : 0;
  const diasOp = Math.max(Object.keys(M.porDia).length, 1);
  const hoje0 = saldoHoje(G);
  const prev30 = saldoPrevisto(G, addDias(h, 30));
  const saidas30 = fluxoPeriodo(S, addDias(h, -30), h).saidas;
  const folego = saidas30 > 0 ? Math.floor(hoje0 / (saidas30 / 30)) : null;
  const meta = S.ajustes.meta, metaPct = S.ajustes.metaPct || 0;
  const mes = metricas(G, { ...periodo('mes'), ...f });     // a meta do mês é da empresa toda
  const dias = Array.from({ length: 14 }, (_, i) => addDias(h, i - 13));
  const topo = Math.max(...dias.map((d) => dias14[d] || 0), 1);

  const ranking = Object.entries(M.porMotorista).filter(([id]) => id !== '_').map(([id, v]) => {
    const m = S.motoristas.find((x) => x.id === id);
    return { id, nome: m?.nome || 'Removido', ...v, taxa: v.entregues + v.ocorrencias ? v.entregues / (v.entregues + v.ocorrencias) : 0, custo: custo.por[id] || 0 };
  }).sort((a, b) => b.entregues - a.entregues);
  const cidades = Object.entries(M.porCidade).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxC = cidades[0]?.[1] || 1;

  /* Relatório do painel: todos os motoristas (os sem movimento zerados), com bruto, descontos e líquido, e avisos do que ficou de fora. */
  const pdf = () => {
    const det = custo.det || {};
    const soma = (k) => Object.values(det).reduce((t, d) => t + (d[k] || 0), 0);
    const vazio = { entregues: 0, ocorrencias: 0, pendentes: 0 };
    const linhas = S.motoristas.filter((m) => !mot || m.id === mot).map((m) => {
      const v = M.porMotorista[m.id] || vazio, d = det[m.id] || { bruto: 0, descMeta: 0, descManual: 0, liquido: 0 };
      const conc = v.entregues + v.ocorrencias;
      return [m.nome + (m.ativo === false ? ' (desligado)' : ''), num(v.pendentes || 0), num(v.entregues), conc ? pct(v.entregues / conc) : '—', num(v.ocorrencias), brl(d.bruto), brl(d.descMeta), brl(d.descManual), brl(d.liquido)];
    });
    const sem = M.porMotorista._;
    if (!mot && sem) linhas.push(['SEM MOTORISTA', num(sem.pendentes || 0), num(sem.entregues), '—', num(sem.ocorrencias), '—', '—', '—', '—']);
    const fica = M.receita - custo.total;
    return gerarPdf({
      titulo: mot ? `Relatório do painel · ${S.motoristas.find((m) => m.id === mot)?.nome || ''}` : 'Relatório do painel', subtitulo: `${dataBR(P.ini)} a ${dataBR(P.fim)}${emp ? ` · ${nomeParceira(G, emp)}` : ''}`, arquivo: `painel-${P.ini}-${P.fim}.pdf`,
      resumo: [['Pacotes entregues', num(M.entregues)], ['Entregas no prazo', pct(noPrazo)], ['Ocorrências', pct(ocorr)], ['Receita das parceiras', M.semTarifa ? 'tarifa não informada' : brl(M.receita)], ['Bruto dos motoristas', brl(soma('bruto'))], ['Descontos da meta do dia', brl(soma('descMeta'))], ['Outros descontos', brl(soma('descManual'))], ['Custo líquido com motoristas', brl(custo.total)], ...(M.semTarifa ? [] : [['Fica para a empresa (antes das despesas)', brl(fica)]])],
      colunas: ['Motorista', 'A entregar', 'Entregues', 'Taxa de entrega', 'Ocorrências', 'Bruto', 'Desconto meta do dia', 'Outros descontos', 'Líquido'],
      linhas,
      nota: [textoAvisos(avisosPeriodo(S, P.ini, P.fim)), 'Líquido = bruto − descontos (é o custo com o motorista). O desconto da meta do dia vale quando a performance do dia fica abaixo da meta até o horário de corte (Ajustes).'].filter(Boolean).join('\n\n'),
    });
  };

  return (
    <div className="stack">
      {nf.n > 0 && (
        <div className="card" style={{ borderColor: 'var(--ac)' }} role="status">
          <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div className="k-l">Notas fiscais{G.empresas.length > 1 ? ' · todas as parceiras' : ''}</div>
              <b style={{ font: 'italic 800 22px var(--f1)' }}>{nf.n} nota{nf.n > 1 ? 's' : ''} nova{nf.n > 1 ? 's' : ''} dos motoristas</b>
              <div className="small muted">{nf.ultimas.slice(0, 3).map((n) => n.motorista).filter((x, i, a) => a.indexOf(x) === i).join(', ')}{nf.n > 3 ? ' e outros' : ''}</div>
            </div>
            <button className="btn ac" onClick={() => ir('notas')}><Icon n="file" size={18} /> Ver e baixar</button>
          </div>
        </div>
      )}

      <div className="card" style={{ '--i': 0 }}>
        <div className="stack">
          <FiltroPeriodo f={per} />
          <div className="form">
            <label className="f">Motorista<select className="sel" value={mot} onChange={(e) => setMot(e.target.value)}><option value="">Todos os motoristas</option>{S.motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></label>
            <button className="btn ac" onClick={pdf}><Icon n="print" size={18} /> Relatório do painel (PDF)</button>
          </div>
          <p className="small muted">{rotuloMes(P.fim)} · {dataBR(P.ini)} a {dataBR(P.fim)}, comparado com {dataBR(P.ant.ini)} a {dataBR(P.ant.fim)}.</p>
        </div>
      </div>

      <div className="grid g21">
        <div className="card" style={{ '--i': 1 }}>
          {emp && G.empresas.length > 1 ? (<>     {/* saldo e caixa são da empresa toda: dentro de uma parceira aparece só o que é dela */}
            <div className="k-l">{nomeParceira(G, emp)} · quanto fica no período</div>
            <div className="k-v big">{M.semTarifa ? '—' : brl(sobra)}</div>
            <div className="row small"><span className="pill">{M.semTarifa ? `Falta informar quanto ${nomeParceira(G, emp)} paga por pacote` : `Ela paga ${brl(M.receita)}`}</span><span className="pill">Motoristas {brl(custo.total)}</span></div>
            <p className="small muted" style={{ marginTop: 10 }}>Saldo e caixa são da empresa toda. <button className="btn sm" onClick={() => definirParceira('')}>Ver em Todas</button></p>
          </>) : (<>
            <div className="k-l">Saldo previsto em 30 dias</div>
            <div className="k-v big">{brl(prev30)}</div>
            <div className="row small"><span className="pill">Hoje em conta {brl(hoje0)}</span><span className={`pill ${fluxo.resultado < 0 ? 'down' : ''}`}>Resultado do período {brl(fluxo.resultado)}</span></div>
          </>)}
          <p className="k-l" style={{ margin: '18px 0 8px' }}>Pacotes entregues por dia (14 dias)</p>
          <div className="bars" role="img" aria-label="Pacotes entregues por dia nos últimos 14 dias">
            {dias.map((d, i) => (<div key={d} className={`bar${i === 13 ? ' hi' : ''}`} title={`${dataBR(d)}: ${dias14[d] || 0}`}><i style={{ height: `${((dias14[d] || 0) / topo) * 100}%` }} /><span>{d.slice(8)}</span></div>))}
          </div>
        </div>
        <div className="stack">
          <div className="card ac" style={{ '--i': 2 }}>
            <div className="k-l">Precisa de você</div>
            {abertas.length || semMotorista ? (<>
              <div className="k-v" style={{ fontSize: 28 }}>{abertas.length ? `${abertas.length} acerto(s) para aprovar` : `${num(semMotorista)} paradas sem motorista`}</div>
              <p className="k-s">{abertas.length ? `Total a pagar ${brl(abertas.reduce((t, a) => t + a.liquido, 0))}, somando todas as quinzenas ainda não aprovadas.` : 'Distribua por cidade para o motorista ver no celular.'}</p>
              {abertas.length > 0 && (() => {
                const por = new Map(); for (const a of abertas) { const k = `${a.q.ini}|${a.empresaId}`, e = por.get(k) || { q: a.q, emp: a.empresaId, n: 0, t: 0 }; e.n++; e.t += a.liquido; por.set(k, e); }
                return (<div className="list small" style={{ marginTop: 10 }}>{[...por.values()].sort((x, y) => y.q.ini.localeCompare(x.q.ini)).slice(0, 6).map((e) => (
                  <button key={`${e.q.ini}|${e.emp}`} className="item" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', color: 'inherit' }} onClick={() => { if (!emp && e.emp) definirParceira(e.emp); try { sessionStorage.setItem('casol_comissao_q', e.q.ini); } catch { /* sem storage */ } ir('comissao'); }}>
                    <span>{G.empresas.length > 1 ? `${nomeParceira(G, e.emp)} · ` : ''}{dataBR(e.q.ini).slice(0, 5)} a {dataBR(e.q.fim).slice(0, 5)} · {e.n} motorista(s)</span><b>{brl(e.t)}</b>
                  </button>))}</div>);
              })()}
              <button className="btn dark" style={{ marginTop: 14 }} onClick={() => ir(abertas.length ? 'comissao' : 'romaneio')}><Icon n="arrow" size={18} /> {abertas.length ? 'Ver comissões' : 'Distribuir rotas'}</button>
            </>) : <div className="k-v" style={{ fontSize: 26 }}>Tudo em dia</div>}
          </div>
          <div className="card" style={{ '--i': 3 }}>
            <div className="k-l">Pacotes entregues</div>
            <div className="k-v">{num(M.entregues)}</div>
            <div className="k-s"><Delta atual={M.entregues} anterior={A.entregues} /> · {num(Math.round(M.entregues / diasOp))} por dia de operação</div>
          </div>
        </div>
      </div>

      <CartaoAtrasos G={G} S={S} emp={emp} mot={mot} ir={ir} />

      {!emp && G.empresas.length > 1 && (
        <div className="card" style={{ '--i': 4 }}>
          <H2>Cada parceira no período</H2>
          <p className="sub">O que é de quem. Toque numa parceira para ver só ela.</p>
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Parceira</th><th className="r">A entregar</th><th className="r">Entregues</th><th className="r">Ocorr.</th><th className="r">Ela paga</th><th className="r">Motoristas</th><th className="r">Fica</th></tr></thead>
            <tbody>{escopos(S).map((e) => {
              const x = metricas(e, { ...P, ...f }), c = custoMotoristas(e, P.ini, P.fim, x.porMotorista, mot).total, sem = !(e.empresas[0].tarifa > 0);
              return (<tr key={e.escopo}><td><button className="btn sm" onClick={() => definirParceira(e.escopo)}>{e.empresas[0].nome}</button></td><td className="r">{num(x.pendentes)}</td><td className="r"><b>{num(x.entregues)}</b></td><td className="r">{num(x.ocorrencias)}</td><td className="r">{sem ? <span className="tag warn">sem tarifa</span> : brl(x.receita)}</td><td className="r">{brl(c)}</td><td className="r">{sem ? '—' : <b className={x.receita - c < 0 ? 'down' : 'up'}>{brl(x.receita - c)}</b>}</td></tr>);
            })}</tbody></table></div>
        </div>
      )}

      <div className="grid g4">
        <div className="card" style={{ '--i': 4 }}><div className="k-l">Entregas no prazo</div><div className="k-v">{M.entregues ? pct(noPrazo) : '—'}</div><div className="k-s">{num(M.foraPrazo)} pacote(s) fora do prazo</div></div>
        <div className="card" style={{ '--i': 5 }}><div className="k-l">Ocorrências</div><div className="k-v">{total ? pct(ocorr) : '—'}</div><div className="k-s">Ausente, recusado, avaria, endereço errado e reagendar.</div></div>
        <div className="card" style={{ '--i': 6 }}><div className="k-l">Custo por pacote</div><div className="k-v">{M.entregues ? brl(Math.round(custoPct)) : '—'}</div><div className="k-s">{emp ? 'Só comissões ÷ pacotes entregues (as despesas são da empresa toda).' : 'Comissões e despesas pagas ÷ pacotes entregues.'}</div></div>
        {!(emp && G.empresas.length > 1) && <div className="card" style={{ '--i': 7 }}><div className="k-l">Fôlego de caixa</div><div className="k-v">{folego === null ? '—' : `${folego} dias`}</div><div className="k-s">{saidas30 ? `No ritmo de saída dos últimos 30 dias (${brl(Math.round(saidas30 / 30))} por dia).` : 'Sem saídas nos últimos 30 dias.'}</div></div>}
      </div>

      <div className="grid g2">
        <div className="card" style={{ '--i': 8 }}>
          <H2>Quanto fica para a empresa</H2>
          <p className="sub">{dataBR(P.ini)} a {dataBR(P.fim)}</p>
          {M.semTarifa && <p className="warn small" style={{ marginBottom: 10 }}>Falta informar quanto cada parceira paga por pacote. <button className="btn sm" onClick={() => ir('ajustes')}>Abrir Ajustes</button></p>}
          <div className="list">
            <div className="item"><span>As parceiras pagam</span><b>{brl(M.receita)}</b></div>
            <div className="item"><span>Vai para os motoristas</span><b>− {brl(custo.total)}</b></div>
            <div className="item"><span>Fica para a empresa</span><b className={sobra < 0 ? 'down' : 'up'}>{brl(sobra)}{M.receita ? ` · ${pct(sobra / M.receita)}` : ''}</b></div>
          </div>
        </div>
        <div className="card" style={{ '--i': 9 }}>
          <H2>Meta do mês</H2>
          {emp && G.empresas.length > 1 && <p className="small muted">Da empresa toda, somando as parceiras.</p>}
          {meta > 0 || metaPct > 0 ? (<>
            {meta > 0 && (<>
              <p className="sub">{num(mes.entregues)} de {num(meta)} pacotes · dia {Number(h.slice(8))}</p>
              <div className="prog"><i style={{ width: `${Math.min((mes.entregues / meta) * 100, 100)}%` }} /></div>
              <p className="small muted">{pct(Math.min(mes.entregues / meta, 9.99))} da meta de pacotes.</p>
            </>)}
            {metaPct > 0 && (() => {
              const tot = mes.entregues + mes.ocorrencias + mes.pendentes, real = tot ? mes.entregues / tot : 0, falta = Math.max(Math.ceil(tot * metaPct / 100) - mes.entregues, 0);
              return (<>
                <p className="sub" style={meta > 0 ? { marginTop: 12 } : undefined}>{pct(real)} entregues de {num(tot)} pacotes do mês · meta {metaPct.toLocaleString('pt-BR')}%</p>
                <div className="prog"><i style={{ width: `${Math.min(metaPct > 0 ? (real * 100 / metaPct) * 100 : 0, 100)}%` }} /></div>
                <p className="small muted">{tot === 0 ? 'Sem pacotes no mês ainda.' : falta ? `Faltam ${num(falta)} pacotes entregues para bater a meta.` : 'Meta batida.'} Defina outra em Ajustes.</p>
              </>);
            })()}
          </>) : (<><p className="sub">Defina uma meta de pacotes para acompanhar o ritmo do mês.</p><button className="btn" onClick={() => ir('ajustes')}>Definir a meta</button></>)}
        </div>
      </div>

      <div className="grid g21">
        <div className="card" style={{ '--i': 10 }}>
          <H2>Ranking de motoristas</H2>
          <p className="sub">“A entregar” são os pacotes ainda pendentes com cada motorista. Taxa de entrega = entregues ÷ (entregues + ocorrências) no período.</p>
          {ranking.length ? (
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>#</th><th>Motorista</th><th className="r">A entregar</th><th className="r">Entregues</th><th className="r">Taxa</th><th className="r">Ocorr.</th><th className="r">Custo</th></tr></thead>
              <tbody>{ranking.map((r, i) => (<tr key={r.id}><td>{i + 1}</td><td>{r.nome}</td><td className="r">{num(r.pendentes || 0)}</td><td className="r"><b>{num(r.entregues)}</b></td><td className="r">{pct(r.taxa)}</td><td className="r">{num(r.ocorrencias)}</td><td className="r">{brl(r.custo)}</td></tr>))}</tbody></table></div>
          ) : <p className="muted">Sem entregas atribuídas a motoristas neste período.</p>}
          {!mot && (() => {
            const sem = S.motoristas.filter((m) => !M.porMotorista[m.id]);
            const semValor = escopos(S).flatMap((e) => { const mv = metricas(e, { ini: P.ini, fim: P.fim }).porMotorista; return e.motoristas.filter((m) => m.tipo !== 'fixo' && mv[m.id] && valorMotorista(e, m) <= 0).map((m) => ({ nome: G.empresas.length > 1 ? `${m.nome} (${nomeParceira(G, e.escopo)})` : m.nome })); });
            const semMot = M.porMotorista._;
            return (<>
              {semMot && <p className="small l-err" role="alert">{num((semMot.entregues || 0) + (semMot.ocorrencias || 0) + (semMot.pendentes || 0))} pacote(s) SEM motorista neste período não entram na tabela. <button className="btn sm" onClick={() => ir('romaneio')}>Atribuir em Romaneio</button></p>}
              {semValor.length > 0 && <p className="small l-err" role="alert">Sem valor por pacote cadastrado (custo R$ 0,00): {semValor.map((m) => m.nome).join(', ')}. <button className="btn sm" onClick={() => ir('ajustes')}>Cadastrar em Ajustes</button></p>}
              {sem.length > 0 && <p className="small muted">Sem pacotes neste período: {sem.map((m) => m.nome + (m.ativo === false ? ' (desligado)' : '')).join(', ')}.</p>}
            </>);
          })()}
        </div>
        <div className="card" style={{ '--i': 11 }}>
          <H2>Onde está falhando</H2>
          <p className="sub">{num(M.ocorrencias)} pacote(s) com ocorrência no período.</p>
          {cidades.length ? cidades.map(([c, n]) => (<div className="hbar" key={c}><span>{c}</span><div><i style={{ width: `${(n / maxC) * 100}%` }} /></div><b>{n}</b></div>)) : <p className="muted">Nenhuma ocorrência no período.</p>}
        </div>
      </div>
    </div>
  );
}
