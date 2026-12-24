import { useEffect, useMemo, useState } from 'react';
import { addDias, janelaMes, mesAnteriorYM, MESES, brl, centavos, dataBR, hoje, metricas, num, quinzena, quinzenaAnterior, quinzenaSeguinte } from '../lib.js';
import { gerarPdf } from '../pdf.js';
import { act, souDono, useHistorico, useParceira } from '../store.js';
import { Aviso, Chips, Icon, Money, Vazio } from '../ui.jsx';
import AtrasoDias from '../components/AtrasoDias.jsx';
import { COLUNAS_DESCONTO, linhasDescontosDe } from '../relatorio-meta.js';
import { avisosPeriodo, grupoAcerto, juntarPartes, ordenarJuntos, partesDe, situacaoAcerto, temMovimento, textoAvisos } from '../relatorios.js';
import { H2 } from '../components/Recolher.jsx';

function Desconto({ onAdd }) {
  const [d, setD] = useState('');
  const [v, setV] = useState(0);
  return (
    <div className="form" style={{ marginTop: 10 }}>
      <label className="f">Desconto (motivo)<input className="inp" value={d} onChange={(e) => setD(e.target.value)} placeholder="Ex.: adiantamento, multa" /></label>
      <label className="f">Valor<Money live valor={v} onChange={setV} /></label>
      <button className="btn sm" disabled={!d.trim() || v <= 0} onClick={() => { onAdd(d.trim(), v); setD(''); setV(0); }}><Icon n="plus" size={16} /> Adicionar</button>
    </div>
  );
}

/* Acerto de um motorista numa parceira: detalhe, descontos e aprovação */
function Detalhe({ p: a, titulo, livre, h, onPdf }) {
  const m = a.motorista, q = a.q;
  return (
    <div style={{ padding: '0 4px 16px' }}>
      {titulo && <h3 className="alvo">{titulo}</h3>}
      <div className="list small">
        <div className="item"><span>Bruto</span><b>{brl(a.bruto)}</b></div>
        {(a.atrasoLinhas || []).map((l) => <div className="item" key={l.assinatura}><span>Meta do dia não batida · {l.rotulo}: {num(l.pacotes)} pacote(s) do dia, {brl(l.reducao)} a menos em cada</span><b>− {brl(l.total)}</b></div>)}
        {a.descontos.map((d) => (<div className="item" key={d.id}><span>Desconto · {d.desc}</span><span className="row"><b>− {brl(d.valor)}</b>{!a.aprovado && <button className="btn sm danger" onClick={() => act.descontoDel(a.reg.id, d.id)} aria-label="Remover desconto"><Icon n="x" size={14} /></button>}</span></div>))}
        <div className="item"><span>Líquido</span><b>{brl(a.liquido)}</b></div>
      </div>
      <AtrasoDias S={a.E} m={m} ini={q.ini} fim={q.fim} editavel={!a.aprovado && !livre && souDono()} />
      <div style={{ margin: '8px 0 12px' }}><button className="btn sm" onClick={onPdf}><Icon n="print" size={16} /> PDF do SLA e descontos deste motorista</button></div>
      {a.pacotesDepois > 0 && (
        <div className="card" style={{ padding: 12, borderColor: 'var(--bad)', marginBottom: 10 }} role="alert">
          <p className="small"><b>{num(a.pacotesDepois)} pacote(s) foram entregues depois da aprovação</b> e não estão no valor pago. Diferença a pagar: <b>{brl(a.complemento)}</b>.</p>
          {!livre && a.complemento > 0 && <button className="btn sm ac" onClick={() => window.confirm(`Lançar no caixa o complemento de ${brl(a.complemento)} para ${m.nome}?`) && act.complementar(a.reg.id, m.nome, q, a.complemento, a.vivo, h)}><Icon n="check" size={16} /> Lançar complemento de {brl(a.complemento)}</button>}
        </div>
      )}
      {livre ? null : a.aprovado
        ? <div className="row" style={{ marginTop: 12 }}><button className="btn sm" onClick={() => act.desaprovar(a.reg.id)}>Desfazer aprovação</button></div>
        : (<>
          <Desconto onAdd={(d, v) => act.descontoAdd(m.id, q, d, v, a.emp)} />
          <div className="row" style={{ marginTop: 12 }}><button className="btn ac" disabled={a.liquido <= 0} onClick={() => act.aprovarPartes([a], h)}><Icon n="check" size={18} /> Aprovar e lançar no caixa</button></div>
        </>)}
    </div>
  );
}

export default function Comissao() {
  const { G, S, emp, todas, Ss } = useParceira();      // cada parceira tem o seu acerto; em "Todas" eles aparecem juntos por motorista
  const parc = todas ? 'Todas as parceiras' : G.empresas.length > 1 ? S.empresas[0]?.nome || '' : '';
  const noNome = parc ? `${parc.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-` : '';
  const daParc = parc ? ` · ${parc}` : '';
  const [qNav, setQ] = useState(() => { try { const i = sessionStorage.getItem('casol_comissao_q'); if (i) { sessionStorage.removeItem('casol_comissao_q'); return quinzena(i); } } catch { /* sem storage */ } return quinzena(hoje()); });
  const [modo, setModo] = useState('q');                     // 'q' quinzena (aprova) | 'm' mês | 'l' datas (só consulta)
  const [mesSel, setMesSel] = useState(() => hoje().slice(0, 7));
  const livre = modo !== 'q';
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [aberto, setAberto] = useState('');
  const h = hoje();
  const q = useMemo(() => (modo === 'm' ? { ...janelaMes(mesSel), livre: true } : livre ? { ini: de || qNav.ini, fim: ate || h, livre: true } : qNav), [modo, mesSel, livre, de, ate, qNav, h]);   // período livre: só consulta (não aprova)

  useHistorico(quinzena(q.ini.slice(0, 8) + '01').ini);      // o mês inteiro: o PDF do mês usa as duas quinzenas
  const partes = useMemo(() => partesDe(Ss, q), [S, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const todos = useMemo(() => ordenarJuntos(juntarPartes(partes)), [partes]);
  const mov = partes.filter(temMovimento), acertos = todos.filter((a) => a.partes.some(temMovimento));
  const totalLiq = mov.reduce((t, a) => t + a.liquido, 0);
  const aPagar = mov.filter((a) => !a.aprovado), prontos = aPagar.filter((a) => a.liquido > 0);
  const falta = aPagar.reduce((t, a) => t + a.liquido, 0);
  const semValor = aPagar.filter((a) => grupoAcerto(a, a.carregados) === 0 && a.bruto <= 0);
  const porParc = (lista) => Ss.map((E) => [E.empresas[0]?.nome || '', lista.filter((a) => a.emp === (E.escopo || '')).reduce((t, a) => t + a.liquido, 0)]);
  const fecharTudo = () => {
    const txt = [`Aprovar ${prontos.length} acerto(s) e lançar ${brl(falta)} como saída no caixa?`, `Quinzena de ${dataBR(q.ini)} a ${dataBR(q.fim)}.`];
    if (todas) txt.push(porParc(prontos).filter(([, v]) => v > 0).map(([n, v]) => `${n}: ${brl(v)}`).join('\n'));
    if (q.fim >= h) txt.push('ATENÇÃO: esta quinzena ainda não terminou. O que for entregue depois vai aparecer como complemento.');
    if (semValor.length) txt.push(`Ficam de fora ${semValor.length} acerto(s) sem valor por pacote: ${semValor.slice(0, 5).map((a) => a.motorista.nome).join(', ')}${semValor.length > 5 ? '…' : ''}.`);
    if (window.confirm(txt.join('\n\n'))) act.aprovarPartes(prontos, h);
  };
  const dados = useMemo(() => metricas(S, { ini: q.ini, fim: q.fim }), [S, q]);

  /* Relatórios: SEMPRE com todos os motoristas (os sem movimento aparecem zerados) e com os avisos do que ficou de fora. */
  const avisos = useMemo(() => avisosPeriodo(S, q.ini, q.fim, { acertos: partes }), [S, q, partes]);
  const R = (a, v) => (a.parcial ? '—' : v);
  const colunas = ['Motorista', 'Tipo', 'Pacotes', 'Bruto', 'Desconto meta do dia', 'Outros descontos', 'Líquido', 'Situação'];
  const linhasPdf = (lista) => lista.map((a) => [a.motorista.nome + (a.motorista.ativo === false ? ' (desligado)' : ''), a.motorista.tipo === 'fixo' ? 'Fixo' : 'Por pacote', R(a, num(a.pacotes)), R(a, brl(a.bruto)), brl(a.descAtraso || 0), brl(Math.max((a.totalDesc || 0) - (a.descAtraso || 0), 0)), brl(a.liquido), situacaoAcerto(a)]);
  const soma = (lista, f) => lista.reduce((t, a) => t + f(a), 0);
  const resumoDe = (juntos) => { const lista = juntos.flatMap((a) => a.partes); return [['Motoristas no relatório', num(juntos.length)], ['Total bruto', brl(soma(lista, (a) => a.bruto))], ['Descontos da meta do dia', brl(soma(lista, (a) => a.descAtraso || 0))], ['Outros descontos', brl(soma(lista, (a) => Math.max((a.totalDesc || 0) - (a.descAtraso || 0), 0)))], ['Total líquido', brl(soma(lista, (a) => a.liquido))], ...(todas ? porParc(lista).map(([n, v]) => [`Líquido em ${n}`, brl(v)]) : []), ['Já pago', brl(soma(lista.filter((a) => a.aprovado), (a) => a.liquido))], ['Falta pagar', brl(soma(lista.filter((a) => !a.aprovado), (a) => a.liquido))]]; };
  const NOTA = 'Bruto = pacotes entregues × valor por pacote (ou salário fixo proporcional). Desconto da meta do dia = performance do dia abaixo da meta até o horário de corte: valor em todos os pacotes do dia. Líquido = bruto − descontos.';
  const pdfQuinzena = () => gerarPdf({ titulo: 'Fechamento da quinzena', subtitulo: `${dataBR(q.ini)} a ${dataBR(q.fim)}${daParc}`, colunas, linhas: linhasPdf(todos), resumo: resumoDe(todos), arquivo: `fechamento-quinzena-${noNome}${q.ini}.pdf`, nota: [textoAvisos(avisos), NOTA].filter(Boolean).join('\n\n') });
  const pdfDescontos = (filtro, titulo, arquivo, onde = Ss) => {
    const r = linhasDescontosDe(onde, filtro)(q.ini, q.fim), motoristas = S.motoristas.filter(filtro);
    return gerarPdf({ titulo, subtitulo: `${dataBR(q.ini)} a ${dataBR(q.fim)}${daParc}`, colunas: COLUNAS_DESCONTO, linhas: r.linhas, arquivo, resumo: [['Motoristas no relatório', num(motoristas.length)], ['Dias analisados', num(r.dias)], ['Dias abaixo da meta', num(r.abaixo)], ['Total descontado', brl(r.total)]], nota: [textoAvisos(avisos), 'Meta do dia = pacotes entregues até o horário de corte ÷ pacotes carregados no dia. Abaixo da meta: desconto em todos os pacotes do dia. Dias isentos não descontam.'].filter(Boolean).join('\n\n') });
  };
  const pdfMotorista = (m) => {
    const a = todos.find((x) => x.motorista.id === m.id), r = linhasDescontosDe(Ss, (x) => x.id === m.id)(q.ini, q.fim);
    const manuais = a.partes.flatMap((p) => p.descontos.map((d) => `${d.desc}${todas ? ` (${p.parceira})` : ''}: ${brl(d.valor)}`)).join(' · ');
    return gerarPdf({
      titulo: `Fechamento · ${m.nome}`, subtitulo: `${dataBR(q.ini)} a ${dataBR(q.fim)}${daParc}`, colunas: COLUNAS_DESCONTO, linhas: r.linhas, arquivo: `fechamento-${noNome}${m.nome.split(' ')[0].toLowerCase()}-${q.ini}.pdf`,
      resumo: [['Pacotes entregues', R(a, num(a.pacotes))], ['Bruto', R(a, brl(a.bruto))], ['Desconto da meta do dia', brl(a.descAtraso || 0)], ['Outros descontos', brl(Math.max((a.totalDesc || 0) - (a.descAtraso || 0), 0))], ['Líquido', brl(a.liquido)], ...(todas ? a.partes.filter(temMovimento).map((p) => [p.parceira, `${num(p.pacotes)} pacote(s) · ${brl(p.liquido)} · ${situacaoAcerto(p)}`]) : []), ['Situação', situacaoAcerto(a)]],
      nota: [manuais ? `Outros descontos: ${manuais}` : '', textoAvisos(avisos), NOTA].filter(Boolean).join('\n\n'),
    });
  };
  const pdfMes = () => {
    const q1 = quinzena(q.ini.slice(0, 8) + '01'), q2 = quinzenaSeguinte(q1);
    const doMes = [...partesDe(Ss, q1), ...partesDe(Ss, q2)], juntos = juntarPartes(doMes);
    juntos.sort((x, y) => y.liquido - x.liquido || x.motorista.nome.localeCompare(y.motorista.nome));
    const avMes = avisosPeriodo(S, q1.ini, q2.fim, { acertos: doMes });
    return gerarPdf({ titulo: 'Fechamento do mês', subtitulo: `${dataBR(q1.ini)} a ${dataBR(q2.fim)}${daParc}`, colunas, linhas: linhasPdf(juntos), resumo: resumoDe(juntos), arquivo: `fechamento-mes-${noNome}${q1.ini.slice(0, 7)}.pdf`, nota: [textoAvisos(avMes), NOTA].filter(Boolean).join('\n\n') });
  };
  const [quem, setQuem] = useState('');
  useEffect(() => { setQuem(''); setAberto(''); }, [emp]);
  const semMov = todos.filter((a) => !a.partes.some(temMovimento));

  if (!S.paradas.length && !S.motoristas.some((m) => m.tipo === 'fixo')) return <div className="card"><Vazio titulo="Sem comissões ainda" texto="As comissões aparecem quando houver entregas baixadas pelos motoristas." /></div>;

  return (
    <div className="stack">
      <div className="grid g2">
        <div className="card">
          <div className="row between"><div className="k-l">{modo === 'm' ? 'Mês (consulta)' : livre ? 'Período livre (consulta)' : 'Quinzena'}</div>
            <Chips opcoes={[['q', 'Quinzena'], ['m', 'Mês'], ['l', 'Escolher datas']]} valor={modo} onChange={setModo} /></div>
          {modo === 'm' ? (
            <div className="row" style={{ margin: '8px 0', gap: 8 }}>
              <button className="btn icon" onClick={() => setMesSel(mesAnteriorYM(mesSel))} aria-label="Mês anterior"><Icon n="left" /></button>
              <b style={{ font: 'italic 800 22px var(--f1)' }}>{MESES[Number(mesSel.slice(5)) - 1]} {mesSel.slice(0, 4)}</b>
              <button className="btn icon" onClick={() => setMesSel(mesAnteriorYM(mesSel, 1))} aria-label="Próximo mês" disabled={mesSel >= h.slice(0, 7)}><Icon n="right" /></button>
            </div>
          ) : livre ? (
            <div className="row" style={{ margin: '8px 0', gap: 10, flexWrap: 'wrap' }}>
              <label className="f">De<input className="inp" type="date" value={de || q.ini} max={ate || undefined} onChange={(e) => setDe(e.target.value)} /></label>
              <label className="f">Até<input className="inp" type="date" value={ate || q.fim} min={de || undefined} onChange={(e) => setAte(e.target.value)} /></label>
            </div>
          ) : (<div className="row" style={{ margin: '8px 0' }}>
            <button className="btn icon" onClick={() => setQ(quinzenaAnterior(qNav))} aria-label="Quinzena anterior"><Icon n="left" /></button>
            <b style={{ font: 'italic 800 24px var(--f1)' }}>{dataBR(q.ini)} a {dataBR(q.fim)}</b>
            <button className="btn icon" onClick={() => setQ(quinzenaSeguinte(qNav))} aria-label="Próxima quinzena" disabled={qNav.fim >= addDias(h, 15)}><Icon n="right" /></button>
          </div>)}
          {modo === 'm' && (() => {
            const parts = [['1ª quinzena', janelaMes(mesSel, 'q1')], ['2ª quinzena', janelaMes(mesSel, 'q2')]].map(([n, x]) => { const l = partesDe(Ss, x); return { n, x, liq: l.reduce((t, a) => t + a.liquido, 0), pago: l.filter((a) => a.aprovado).reduce((t, a) => t + a.liquido, 0) }; });
            return <div className="list small">{parts.map((p) => <div className="item" key={p.n}><span><b>{p.n}</b> · {dataBR(p.x.ini).slice(0, 5)} a {dataBR(p.x.fim).slice(0, 5)}<br /><span className="muted">pago {brl(p.pago)} · a pagar {brl(p.liq - p.pago)}</span></span><b>{brl(p.liq)}</b></div>)}</div>;
          })()}
          {livre && <p className="small muted">Só consulta: para aprovar e lançar no caixa, volte para a quinzena.</p>}
          <div className="k-v">{brl(totalLiq)}</div><div className="k-s">total líquido de todos os motoristas{todas ? ' em todas as parceiras' : parc ? ` em ${parc}` : ''}</div>
        </div>
        <div className="card ac">
          <div className="k-l">Falta aprovar</div><div className="k-v">{brl(falta)}</div>
          <p className="k-s">{aPagar.length} acerto(s) em aberto{todas ? `, de ${new Set(aPagar.map((a) => a.motorista.id)).size} motorista(s)` : ''}. Aprovar lança a saída no caixa.</p>
          {todas && falta > 0 && <p className="k-s">{porParc(aPagar).filter(([, v]) => v > 0).map(([n, v]) => `${n}: ${brl(v)}`).join(' · ')}</p>}
          {!livre && prontos.length > 0 && <button className="btn dark" style={{ marginTop: 14 }} onClick={fecharTudo}><Icon n="check" size={18} /> {prontos.length === 1 ? 'Aprovar o acerto' : `Fechar tudo de uma vez (${prontos.length} acertos)`}</button>}
        </div>
      </div>

      <div className="card">
        <H2>O que fica para a empresa nesta quinzena</H2>
        {dados.receita > 0 ? (
          <div className="list"><div className="item"><span>{parc && !todas ? `${parc} paga` : 'As parceiras pagam'}</span><b>{brl(dados.receita)}</b></div><div className="item"><span>Vai para os motoristas</span><b>− {brl(totalLiq + mov.reduce((t, a) => t + a.totalDesc, 0))}</b></div><div className="item"><span>Fica para a empresa</span><b>{brl(dados.receita - totalLiq - mov.reduce((t, a) => t + a.totalDesc, 0))}</b></div></div>
        ) : <p className="muted small">Informe quanto cada parceira paga por pacote em Ajustes, em Parceiras. Assim o sistema mostra quanto entrou, quanto vai para os motoristas e quanto sobra.</p>}
      </div>

      <div className="card">
        <H2 id="relatorios-fechamento">Relatórios de fechamento (PDF)</H2>
        <p className="sub">Todos trazem <b>todos os motoristas</b>, inclusive os sem movimento (aparecem zerados). O que ficou de fora por algum motivo vira um aviso dentro do próprio relatório. Período: <b>{dataBR(q.ini)} a {dataBR(q.fim)}</b>.</p>
        {avisos.length > 0 && (
          <div className="card" role="status" style={{ padding: 12, borderColor: 'var(--ac)', marginBottom: 12 }}>
            <b className="small">Atenção: o que está fora dos números</b>
            <ul className="small" style={{ margin: '6px 0 0 18px', padding: 0 }}>{avisos.map((x) => <Aviso key={x} texto={x} />)}</ul>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
          {[
            ['Fechamento da quinzena', 'Bruto, descontos, líquido e situação de cada motorista.', pdfQuinzena, true],
            ['Descontos e SLA da quinzena', 'Dia a dia de cada motorista: carregou, entregou até o corte, performance e desconto.', () => pdfDescontos((m) => m.tipo !== 'fixo', 'Relatório de descontos por meta do dia', `descontos-${noNome}${q.ini}-${q.fim}.pdf`), false],
            ['Fechamento do mês', 'As duas quinzenas do mês somadas, todos os motoristas.', pdfMes, false],
          ].map(([t, d, f, ac]) => (
            <div key={t} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
              <div><b>{t}</b><p className="small muted" style={{ margin: '4px 0 0' }}>{d}</p></div>
              <button className={`btn${ac ? ' ac' : ''}`} onClick={f}><Icon n="print" size={18} /> Baixar PDF</button>
            </div>
          ))}
        </div>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end', marginTop: 14 }}>
          <label className="f" style={{ flex: '1 1 240px' }}>PDF de um motorista (bruto, descontos, líquido e dias)
            <select className="sel" value={quem} onChange={(e) => setQuem(e.target.value)}><option value="">Escolher motorista…</option>{S.motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.ativo === false ? ' (desligado)' : ''}</option>)}</select></label>
          <button className="btn" disabled={!quem} onClick={() => pdfMotorista(S.motoristas.find((m) => m.id === quem))}><Icon n="print" size={18} /> Baixar PDF do motorista</button>
        </div>
      </div>

      <div className="card">
        <H2>Acertos por motorista ({acertos.length})</H2>
        <p className="sub">{brl(falta)} a pagar · {livre ? 'toque para ver o detalhe (período livre: sem aprovação)' : 'toque para ver e aprovar'}</p>
        {acertos.some((a) => a.pacotesDepois > 0) && <p className="small l-err" role="alert">{acertos.filter((a) => a.pacotesDepois > 0).length} acerto(s) com pacotes entregues depois da aprovação. Abra o motorista marcado para lançar o complemento.</p>}
        {semMov.length > 0 && <p className="small muted">Sem movimento neste período (aparecem zerados nos relatórios): {semMov.map((a) => a.motorista.nome).join(', ')}.</p>}
        {!acertos.length ? <p className="muted">Nenhum acerto nesta quinzena.</p> : (
          <div className="list">
            {acertos.map((a) => {
              const m = a.motorista, ab = aberto === m.id;
              return (
                <div key={m.id}>
                  <button className="item" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left' }} onClick={() => setAberto(ab ? '' : m.id)} aria-expanded={ab}>
                    <span><b>{m.nome}</b>{m.desligadoEm && <span className="tag" style={{ marginLeft: 8 }}>Desligado em {dataBR(m.desligadoEm)} · acerto final</span>}<br /><span className="muted small">{m.tipo === 'fixo' ? 'Salário fixo (metade)' : `${num(a.pacotes)} pacote(s)`}{todas && a.partes.filter(temMovimento).length > 1 ? ` · ${a.partes.filter(temMovimento).map((p) => `${p.parceira} ${brl(p.liquido)}`).join(' · ')}` : ''}</span></span>
                    <span className="row"><b>{brl(a.liquido)}</b>{a.partes.filter((p) => p.bruto <= 0 && !(p.pacotesDepois > 0) && grupoAcerto(p, p.carregados) === 0).map((p) => <span className="tag bad" key={p.emp}>Sem valor{todas ? ` em ${p.parceira}` : ' por pacote'}</span>)}{(a.descAtraso || 0) > 0 && <span className="tag bad">− {brl(a.descAtraso)} meta</span>}{a.pacotesDepois > 0 && <span className="tag bad">+{num(a.pacotesDepois)} após aprovar</span>}<span className={`tag ${a.aprovado ? 'ok' : 'warn'}`}>{a.aprovado ? 'Aprovado' : a.partes.some((p) => p.aprovado) ? 'Parte aprovada' : 'Aberto'}</span><Icon n="down" size={18} /></span>
                  </button>
                  {ab && a.partes.filter(temMovimento).map((p) => <Detalhe key={p.emp} p={p} titulo={todas ? p.parceira : ''} livre={livre} h={h} onPdf={() => pdfDescontos((x) => x.id === m.id, `Descontos e SLA · ${m.nome}`, `descontos-${noNome}${m.nome.split(' ')[0].toLowerCase()}-${q.ini}.pdf`, [p.E])} />)}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
