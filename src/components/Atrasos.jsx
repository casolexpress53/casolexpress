import { useMemo, useState } from 'react';
import { addDias, dataBR, num, STATUS } from '../lib.js';
import { hojeBRT } from '../hxh.js';
import { emAtraso, faixaDe, FAIXAS, finalizadosComAtraso, porMotorista } from '../pendencias.js';
import { nomeParceira } from '../parceiras.js';
import { buscarHistorico, TUDO } from '../store.js';
import { gerarPdf } from '../pdf.js';
import { Chips, Icon } from '../ui.jsx';
import { H2 } from './Recolher.jsx';

const curta = (d) => dataBR(d).slice(0, 5);
export const nDias = (n) => `${num(n)} ${n === 1 ? 'dia' : 'dias'}`;
const nPac = (n) => `${num(n)} ${n === 1 ? 'pacote' : 'pacotes'}`;
const MAX = 40;

/* "3 de 05/12 · 2 de 10/12": quantos pacotes de cada dia de saída */
export function DiasDeSaida({ dias, max = 6 }) {
  return <span className="dias-saida">{dias.slice(0, max).map((d) => <span className="tag" key={d.dia}><b>{num(d.n)}</b> de {curta(d.dia)}</span>)}{dias.length > max && <span className="tag">+{dias.length - max} datas</span>}</span>;
}

function Grupo({ g, nome, parc, aberto, onToggle, onAbrir, feito }) {
  const [lim, setLim] = useState(MAX);
  let resta = lim;
  return (
    <div>
      <button className="item linha-bt" onClick={onToggle} aria-expanded={aberto}>
        <span style={{ flex: '1 1 260px', minWidth: 0 }}><b>{nome}</b>{parc && <> <span className="tag">{parc}</span></>}<DiasDeSaida dias={g.dias} /></span>
        <span className="atr-n"><b>{num(g.n)}</b><span className="small muted">{feito ? 'levou até' : 'até'} {nDias(g.maior)} de atraso</span></span>
      </button>
      {aberto && <div className="atr-det">
        {g.dias.map((d) => {
          const ls = d.ls.slice(0, Math.max(resta, 0)); resta -= ls.length;
          return ls.length > 0 && (
            <div key={d.dia}>
              <p className="k-l">Saiu em {dataBR(d.dia)} · {nPac(d.n)}</p>
              <div className="list small">{ls.map((l) => (
                <button className="item linha-bt" key={l.p.id} onClick={() => onAbrir(l.p.id)}>
                  <span style={{ flex: '1 1 240px', minWidth: 0 }}><b className="cods">{l.p.pacotes.join(' · ')}</b><br /><span className="muted">{[l.p.endereco.startsWith('Endereço não informado') ? '' : l.p.endereco, l.p.cidade].filter(Boolean).join(' · ')}</span></span>
                  <span className="row">{l.p.status !== 'pendente' && l.p.status !== 'entregue' && <span className="tag warn">{STATUS[l.p.status]}</span>}{l.fim && <span className="muted">finalizado em {curta(l.fim)}</span>}<span className={`tag ${l.dias > 7 ? 'bad' : 'warn'}`}>{nDias(l.dias)}</span></span>
                </button>
              ))}</div>
            </div>);
        })}
        {g.dias.reduce((t, d) => t + d.ls.length, 0) > lim && <button className="btn sm" onClick={() => setLim(lim + 100)}>Mostrar mais</button>}
      </div>}
    </div>
  );
}

/* Entregas → Em atraso: o que passou do prazo e ainda precisa ser finalizado, por motorista e por dia de saída. */
export default function Atrasos({ G, S, emp, atraso, onAbrir }) {
  const [modo, setModo] = useState('aberto');
  const [faixa, setFaixa] = useState('');
  const [mot, setMot] = useState('');
  const [per, setPer] = useState(30);
  const [aberto, setAberto] = useState('');
  const h = hojeBRT(), feito = modo === 'feito';
  const base = useMemo(() => (feito ? finalizadosComAtraso(S, addDias(h, 1 - per), h) : atraso.linhas), [feito, S, per, h, atraso]);
  const nomes = useMemo(() => new Map(G.motoristas.map((m) => [m.id, m.nome])), [G.motoristas]);
  const nomeM = (id) => nomes.get(id) || 'Sem motorista';
  const doMot = useMemo(() => (mot ? base.filter((l) => (l.p.motoristaId || '_') === mot) : base), [base, mot]);
  const cont = useMemo(() => { const c = { '': 0 }; for (const l of doMot) { c[''] += l.n; const f = faixaDe(l.dias); c[f] = (c[f] || 0) + l.n; } return c; }, [doMot]);
  const linhas = useMemo(() => (faixa ? doMot.filter((l) => faixaDe(l.dias) === faixa) : doMot), [doMot, faixa]);
  const grupos = useMemo(() => porMotorista(linhas), [linhas]);
  const opcoes = useMemo(() => [...new Set(base.map((l) => l.p.motoristaId || '_'))].sort((a, b) => nomeM(a).localeCompare(nomeM(b))), [base, nomes]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = linhas.reduce((t, l) => t + l.n, 0), varias = !emp && G.empresas.length > 1;

  const pdf = () => gerarPdf({
    titulo: feito ? 'Pacotes finalizados com atraso' : 'Pacotes em atraso', arquivo: `atrasos-${h}.pdf`,
    subtitulo: [emp ? nomeParceira(G, emp) : 'Todas as parceiras', `em ${dataBR(h)}`, mot && nomeM(mot), faixa && FAIXAS.find((f) => f[0] === faixa)[1]].filter(Boolean).join(' · '),
    resumo: [['Pacotes', num(total)], ['Motoristas', num(new Set(linhas.map((l) => l.p.motoristaId)).size)]],
    colunas: ['Motorista', ...(varias ? ['Parceira'] : []), 'Saiu em', ...(feito ? ['Finalizado em'] : []), 'Atraso', 'Pacotes', 'Cidade'],
    linhas: grupos.flatMap((g) => g.dias.flatMap((d) => d.ls.map((l) => [nomeM(g.mid), ...(varias ? [nomeParceira(G, g.emp)] : []), dataBR(l.saiu), ...(feito ? [dataBR(l.fim)] : []), nDias(l.dias), l.p.pacotes.join(', '), l.p.cidade || '']))),
    nota: 'Atraso = dias corridos depois do prazo da cidade ou da parceira (Ajustes), contados desde a primeira saída com o motorista.',
  });

  return (<>
    <div className="card">
      <div className="atr-topo">
        <div><div className="k-l">Pacotes em atraso{emp ? ` · ${nomeParceira(G, emp)}` : ''}</div><div className={`k-v big${atraso.total ? ' down' : ''}`}>{num(atraso.total)}</div></div>
        <div><div className="k-l">Mais antigo</div><div className="k-v">{atraso.maior ? nDias(atraso.maior) : '—'}</div></div>
        <div><div className="k-l">Vencem hoje</div><div className="k-v">{num(atraso.vence)}</div></div>
        <div><div className="k-l">Total na rua</div><div className="k-v">{num(atraso.aberto)}</div></div>
      </div>
      <p className="small muted">Conta desde o dia em que o pacote saiu com o motorista até ser finalizado, depois do prazo da cidade ou, sem ele, do prazo da parceira (Ajustes). Se ele voltar para a rota em outro dia, a primeira saída continua valendo. Some daqui quando a planilha trouxer a entrega ou alguém marcar Entregue, Recusado ou Avaria.</p>
      {G.arquivadoAte && <p className="small" style={{ marginTop: 8 }}>Pacotes de antes de {dataBR(addDias(G.arquivadoAte, 1))} estão arquivados. <button className="btn sm" onClick={() => buscarHistorico(TUDO)}>Incluir os arquivados</button></p>}
    </div>
    <div className="card">
      <div className="row between" style={{ gap: 10 }}><H2 id="atrasos">{feito ? 'Finalizados com atraso' : 'Precisam ser finalizados'} ({num(total)})</H2></div>
      <div className="stack">
        <Chips valor={modo} onChange={(v) => { setModo(v); setAberto(''); setFaixa(''); setMot(''); }} opcoes={[['aberto', 'Em aberto'], ['feito', 'Já finalizados']]} />
        <Chips valor={faixa} onChange={setFaixa} opcoes={[['', 'Todos', cont['']], ...FAIXAS.map(([k, r]) => [k, r, cont[k] || 0])]} />
        <div className="form">
          <label className="f">Motorista<select className="sel" value={mot} onChange={(e) => setMot(e.target.value)}><option value="">Todos os motoristas</option>{opcoes.map((id) => <option key={id} value={id}>{nomeM(id)}</option>)}</select></label>
          {feito && <label className="f">Finalizados nos últimos<select className="sel" value={per} onChange={(e) => setPer(Number(e.target.value))}>{[7, 15, 30, 60, 90].map((n) => <option key={n} value={n}>{n} dias</option>)}</select></label>}
          <button className="btn" disabled={!linhas.length} onClick={pdf}><Icon n="print" size={18} /> Lista em PDF</button>
        </div>
        {!grupos.length ? <p className="muted">{feito ? 'Nenhum pacote finalizado com atraso neste período.' : 'Nenhum pacote em atraso com esse filtro.'}</p> : (
          <div className="list">{grupos.map((g) => <Grupo key={g.k} g={g} nome={nomeM(g.mid)} parc={varias && nomeParceira(G, g.emp)} feito={feito} aberto={aberto === g.k} onToggle={() => setAberto(aberto === g.k ? '' : g.k)} onAbrir={onAbrir} />)}</div>
        )}
      </div>
    </div>
  </>);
}

/* Painel: o resumo de hoje, com atalho para a lista. Não depende do período escolhido lá em cima. */
export function CartaoAtrasos({ G, S, emp, mot, ir }) {
  const todos = useMemo(() => emAtraso(S), [S]);
  const linhas = useMemo(() => (mot ? todos.linhas.filter((l) => l.p.motoristaId === mot) : todos.linhas), [todos, mot]);
  const grupos = useMemo(() => porMotorista(linhas), [linhas]);
  const nome = (id) => G.motoristas.find((m) => m.id === id)?.nome || 'Sem motorista';
  const total = linhas.reduce((t, l) => t + l.n, 0), varias = !emp && G.empresas.length > 1;
  const fx = FAIXAS.map(([k, r]) => [k, r, linhas.reduce((t, l) => t + (faixaDe(l.dias) === k ? l.n : 0), 0)]), topo = Math.max(...fx.map((f) => f[2]), 1);
  const porEmp = varias ? G.empresas.map((e) => [e.nome, linhas.reduce((t, l) => t + (l.emp === e.id ? l.n : 0), 0)]).filter(([, n]) => n) : [];
  const abrir = () => { try { sessionStorage.setItem('casol_entregas_aba', 'atraso'); } catch { /* sem storage */ } ir('entregas'); };
  return (
    <div className="card" style={{ '--i': 4 }}>
      <H2 id="painel-atrasos">Pacotes em atraso</H2>
      <p className="sub">Situação de hoje, em qualquer período: saíram com o motorista, passaram do prazo e ainda não foram finalizados.</p>
      {!total ? <p className="up"><b>Nenhum pacote em atraso.</b></p> : (
        <div className="atr-painel">
          <div>
            <div className="k-v big down">{num(total)}</div>
            {porEmp.length > 0 && <div className="row small" style={{ marginBottom: 10 }}>{porEmp.map(([n, q]) => <span className="pill" key={n}>{n} {num(q)}</span>)}</div>}
            {fx.map(([k, r, n]) => <div className="hbar" key={k}><span>{r}</span><div><i style={{ width: `${(n / topo) * 100}%` }} /></div><b>{num(n)}</b></div>)}
          </div>
          <div>
            <div className="list">{grupos.slice(0, 5).map((g) => (
              <div className="item" key={g.k}><span style={{ flex: '1 1 200px', minWidth: 0 }}><b>{nome(g.mid)}</b>{varias && <> <span className="tag">{nomeParceira(G, g.emp)}</span></>}<DiasDeSaida dias={g.dias} max={3} /></span>
                <span className="atr-n"><b>{num(g.n)}</b><span className="small muted">até {nDias(g.maior)}</span></span></div>
            ))}</div>
            <button className="btn ac" style={{ marginTop: 12 }} onClick={abrir}><Icon n="arrow" size={18} /> Ver todos os atrasos</button>
          </div>
        </div>
      )}
    </div>
  );
}
