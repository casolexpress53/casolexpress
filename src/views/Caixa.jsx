import { useMemo, useState } from 'react';
import { addDias, brl, CAT_COMISSAO, CATEGORIAS_BASE, comissoesAbertas, custoMotoristas, dataBR, fluxoPeriodo, hoje, metricas, num, pct, periodo, rotuloMes, saldoHoje, saldoPrevisto, shiftMes } from '../lib.js';
import { donoDoLancamento, escopos, nomeParceira } from '../parceiras.js';
import { act, definirParceira, useParceira } from '../store.js';
import { Chips, Icon, Money, Vazio } from '../ui.jsx';
import FiltroPeriodo, { useFiltroPeriodo } from '../components/FiltroPeriodo.jsx';
import { H2 } from '../components/Recolher.jsx';

function Novo({ cats, empresas, emp }) {
  const varias = empresas.length > 1;
  const h = hoje();
  const [modo, setModo] = useState('lanc');
  const [de, setDe] = useState(emp);     // parceira do lançamento ('' = da empresa toda)
  const dono = varias && de ? { empresaId: de } : {};
  const [f, setF] = useState({ tipo: 'saida', descricao: '', categoria: cats[1], valor: 0, data: h, pago: true, parcelas: 3 });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const ev = (k) => (e) => set(k)(e.target.value);

  function salvar() {
    const d = f.descricao.trim();
    if (!d || f.valor <= 0) return;
    if (modo === 'lanc') act.add('lancamentos', { tipo: f.tipo, descricao: d, categoria: f.categoria, valor: f.valor, data: f.data, pago: f.pago, venc: f.data, ...dono });
    else if (modo === 'boleto') act.add('lancamentos', { tipo: 'saida', descricao: d, categoria: f.categoria, valor: f.valor, data: f.data, pago: false, venc: f.data, ...dono });
    else {
      const n = Math.max(2, Math.min(Number(f.parcelas) || 2, 60)), base = Math.floor(f.valor / n), resto = f.valor - base * n;
      for (let i = 0; i < n; i++) { const venc = shiftMes(f.data, i); act.add('lancamentos', { tipo: 'saida', descricao: `${d} (${i + 1}/${n})`, categoria: f.categoria, valor: base + (i === 0 ? resto : 0), data: venc, pago: false, venc, ...dono }); }
    }
    setF((x) => ({ ...x, descricao: '', valor: 0 }));
  }
  return (
    <div className="stack">
      <Chips valor={modo} onChange={setModo} opcoes={[['lanc', 'Entrada ou saída'], ['boleto', 'Boleto'], ['parc', 'Compra parcelada']]} />
      <p className="small muted">{modo === 'lanc' ? 'Para o que já aconteceu ou vai acontecer em uma data.' : modo === 'boleto' ? 'Saída com vencimento, fica prevista até você marcar como paga.' : 'Divide o valor total em parcelas mensais, todas previstas.'}</p>
      <div className="form">
        {modo === 'lanc' && <label className="f">Tipo<select className="sel" value={f.tipo} onChange={ev('tipo')}><option value="saida">Saída</option><option value="entrada">Entrada</option></select></label>}
        <label className="f">Descrição<input className="inp" value={f.descricao} onChange={ev('descricao')} /></label>
        <label className="f">Categoria<select className="sel" value={f.categoria} onChange={ev('categoria')}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="f">{modo === 'parc' ? 'Valor total' : 'Valor'}<Money live valor={f.valor} onChange={set('valor')} /></label>
        <label className="f">{modo === 'lanc' ? 'Data' : modo === 'boleto' ? 'Vencimento' : '1º vencimento'}<input className="inp" type="date" value={f.data} onChange={ev('data')} /></label>
        {modo === 'parc' && <label className="f">Parcelas<input className="inp" type="number" min="2" max="60" value={f.parcelas} onChange={ev('parcelas')} /></label>}
        {modo === 'lanc' && <label className="f">Situação<select className="sel" value={f.pago ? '1' : '0'} onChange={(e) => set('pago')(e.target.value === '1')}><option value="1">Já aconteceu</option><option value="0">Previsto</option></select></label>}
        {varias && <label className="f">De quem é<select className="sel" value={de} onChange={(e) => setDe(e.target.value)}><option value="">Da empresa toda</option>{empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>}
        <button className="btn ac" disabled={!f.descricao.trim() || f.valor <= 0} onClick={salvar}><Icon n="plus" size={18} /> Lançar</button>
      </div>
    </div>
  );
}

export default function Caixa({ ir }) {
  const { G, S: Sp, emp } = useParceira();      // G: a empresa toda (saldo e previsão são um só) · S: só o que é da parceira do topo
  const so = !!emp && G.empresas.length > 1, varias = G.empresas.length > 1;
  const dono = useMemo(() => donoDoLancamento(G), [G.acertos, G.empresas]); // eslint-disable-line react-hooks/exhaustive-deps
  const S = useMemo(() => (so ? { ...Sp, lancamentos: G.lancamentos.filter((l) => dono(l) === emp) } : G), [G, Sp, emp, so, dono]);
  const h = hoje();
  const cats = useMemo(() => [...new Set([...CATEGORIAS_BASE, ...S.ajustes.categorias])], [S.ajustes.categorias]);
  const [lim, setLim] = useState(40);
  const per = useFiltroPeriodo('mes');

  const saldo = saldoHoje(G), semEntrada = !G.ajustes.saldoInicial && G.lancamentos.length > 0 && !G.lancamentos.some((l) => l.tipo === 'entrada');
  const abertas = useMemo(() => comissoesAbertas(S), [S]);
  const totalAb = abertas.reduce((t, a) => t + a.liquido, 0);
  const P = per.ativo && per.ini && per.fim ? { ini: per.ini, fim: per.fim } : periodo('mes');
  const M = useMemo(() => metricas(S, P), [S, P.ini, P.fim]); // eslint-disable-line react-hooks/exhaustive-deps
  const custo = custoMotoristas(S, P.ini, P.fim, M.porMotorista);
  const fluxo = fluxoPeriodo(S, P.ini, P.fim);
  const fica = M.receita - custo.total - fluxo.despesas;
  const lanc = useMemo(() => S.lancamentos.filter((l) => per.dentro(l.data)).sort((a, b) => b.data.localeCompare(a.data)), [S.lancamentos, per.ini, per.fim]); // eslint-disable-line react-hooks/exhaustive-deps
  const somaLanc = useMemo(() => lanc.reduce((t, l) => ({ ent: t.ent + (l.tipo === 'entrada' ? l.valor : 0), sai: t.sai + (l.tipo === 'saida' ? l.valor : 0) }), { ent: 0, sai: 0 }), [lanc]);

  return (
    <div className="stack">
      {so ? <p className="escolha small" role="status">Só o que é de <b>{nomeParceira(G, emp)}</b>. O saldo em conta é da empresa toda. <button className="btn sm" onClick={() => definirParceira('')}>Ver em Todas</button></p> : <div className="grid g21">
        <div className="card ac">
          <div className="k-l">Saldo em conta hoje</div>
          <div className="k-v big">{brl(saldo)}</div>
          {semEntrada && <p className="small" style={{ margin: '0 0 10px' }}><b>Só há saídas lançadas.</b> Falta o saldo inicial e o que as parceiras já pagaram a vocês (lance como Entrada). Até lá este número fica negativo.</p>}
          <label className="f" style={{ maxWidth: 320, color: 'inherit', opacity: 0.9 }}>Saldo inicial (quanto tinha antes de começar a lançar)
            <Money valor={S.ajustes.saldoInicial} onChange={(v) => act.ajustes({ saldoInicial: v })} />
          </label>
        </div>
        <div className="card">
          <div className="k-l">Previsão do saldo</div>
          {[30, 60, 90].map((d) => (
            <div className="item" key={d}><span className="muted small">Em {d} dias · {dataBR(addDias(h, d))}</span><b style={{ font: 'italic 800 22px var(--f1)' }}>{brl(saldoPrevisto(S, addDias(h, d)))}</b></div>
          ))}
          <p className="small muted">Considera boletos, parcelas, o que está “previsto” e as comissões geradas pelas entregas que ainda não foram aprovadas ({brl(totalAb)}).</p>
        </div>
      </div>}

      <div className="grid g2">
        <div className="card">
          <H2>{so ? `Quanto fica de ${nomeParceira(G, emp)}` : 'Quanto a empresa ganha'} ({dataBR(P.ini)} a {dataBR(P.fim)})</H2>
          {M.receita > 0 ? (
            <div className="list"><div className="item"><span>{so ? `${nomeParceira(G, emp)} paga` : 'As parceiras pagam'}</span><b>{brl(M.receita)}</b></div><div className="item"><span>Motoristas (comissões e fixos)</span><b>− {brl(custo.total)}</b></div><div className="item"><span>Despesas pagas</span><b>− {brl(fluxo.despesas)}</b></div><div className="item"><span>Fica para a empresa</span><b className={fica < 0 ? 'down' : 'up'}>{brl(fica)} · {pct(fica / M.receita)}</b></div></div>
          ) : <p className="muted small">{so && emp && S.empresas[0]?.tarifa > 0 ? 'Nenhum pacote entregue neste período.' : 'Informe quanto cada parceira paga por pacote em Ajustes para ver esta conta.'}</p>}
          {varias && !so && (<div className="tbl-wrap" style={{ marginTop: 12 }}><table className="tbl"><thead><tr><th>Parceira</th><th className="r">Entregues</th><th className="r">Ela paga</th><th className="r">Motoristas</th><th className="r">Fica</th></tr></thead><tbody>{escopos(G).map((e) => {
            const x = metricas(e, P), c = custoMotoristas(e, P.ini, P.fim, x.porMotorista).total, sem = !(e.empresas[0].tarifa > 0);
            return <tr key={e.escopo}><td><button className="btn sm" onClick={() => definirParceira(e.escopo)}>{e.empresas[0].nome}</button></td><td className="r">{num(x.entregues)}</td><td className="r">{sem ? <span className="tag warn">sem tarifa</span> : brl(x.receita)}</td><td className="r">{brl(c)}</td><td className="r"><b>{sem ? '—' : brl(x.receita - c)}</b></td></tr>;
          })}</tbody></table></div>)}
          <p className="small muted" style={{ marginTop: 10 }}>Esta conta usa as entregas do período escolhido (sem filtro, o mês atual) e o valor combinado com cada parceira. Ela é separada do saldo em conta, que só mostra o dinheiro que realmente entrou e saiu.</p>
        </div>
        <div className="card">
          <H2>Comissões a pagar</H2>
          <p className="sub">O que as entregas já geraram para os motoristas e ainda não saiu do caixa.</p>
          <div className="k-v">{brl(totalAb)}</div><div className="k-s">{abertas.length} acerto(s) em aberto, de todas as quinzenas ainda não aprovadas</div>
          {abertas.length > 0 && (() => {
            const por = new Map(); for (const a of abertas) { const k = `${a.q.ini}|${a.empresaId}`, e = por.get(k) || { k, q: a.q, emp: a.empresaId, n: 0, t: 0 }; e.n++; e.t += a.liquido; por.set(k, e); }
            return <div className="list small" style={{ marginTop: 8 }}>{[...por.values()].sort((x, y) => y.q.ini.localeCompare(x.q.ini)).slice(0, 6).map((e) => <div className="item" key={e.k}><span>{varias ? `${nomeParceira(G, e.emp)} · ` : ''}{dataBR(e.q.ini).slice(0, 5)} a {dataBR(e.q.fim).slice(0, 5)} · {e.n} motorista(s)</span><b>{brl(e.t)}</b></div>)}</div>;
          })()}
          <button className="btn" style={{ marginTop: 12 }} onClick={() => ir('comissao')}>Aprovar e pagar em Comissão</button>
        </div>
      </div>

      <div className="card"><H2>Novo lançamento</H2><Novo key={emp} cats={cats} empresas={G.empresas} emp={so ? emp : ''} /></div>

      <div className="card">
        <H2>Lançamentos</H2>
        <div style={{ margin: '8px 0 12px' }}><FiltroPeriodo f={per} onMudar={() => setLim(40)} /></div>
        {lanc.length > 0 && <p className="small muted">No período: entradas <b>{brl(somaLanc.ent)}</b> · saídas <b>{brl(somaLanc.sai)}</b></p>}
        {!lanc.length ? <Vazio titulo={per.ativo ? "Sem lançamentos no período" : "Caixa vazio"} texto={per.ativo ? "Troque o filtro de período acima para ver outros lançamentos." : "Lance a primeira entrada ou saída acima."} /> : (
          <div className="list">
            {lanc.slice(0, lim).map((l) => (
              <div className="item" key={l.id}>
                <span><b>{l.descricao}</b><br /><span className="muted small">{dataBR(l.data)} · {l.categoria}{varias && dono(l) ? ` · ${nomeParceira(G, dono(l))}` : ''}{!l.pago ? ` · vence ${dataBR(l.venc)}` : ''}</span></span>
                <span className="row">
                  <b className={l.tipo === 'entrada' ? 'up' : ''}>{l.tipo === 'entrada' ? '+' : '−'} {brl(l.valor)}</b>
                  {l.categoria !== CAT_COMISSAO && <button className={`chip ${l.pago ? 'on' : ''}`} onClick={() => act.upd('lancamentos', l.id, { pago: !l.pago })}>{l.pago ? (l.tipo === 'entrada' ? 'Recebido' : 'Pago') : 'Previsto'}</button>}
                  <button className="btn sm danger" onClick={() => window.confirm('Excluir este lançamento?') && act.del('lancamentos', l.id)} aria-label="Excluir lançamento"><Icon n="x" size={14} /></button>
                </span>
              </div>
            ))}
          </div>
        )}
        {lanc.length > lim && <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}><button className="btn" onClick={() => setLim(lim + 60)}>Mostrar mais</button></div>}
      </div>
    </div>
  );
}
