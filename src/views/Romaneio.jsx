import { useEffect, useMemo, useRef, useState } from 'react';
import { dataBR, hoje, num } from '../lib.js';
import { analisar, familia, parecidos, TITULO_FORMATO } from '../romaneio-lib.js';
import FiltroPeriodo, { useFiltroPeriodo } from '../components/FiltroPeriodo.jsx';
import { linhasExemplo } from '../seed.js';
import { act, getState, useParceira } from '../store.js';
import { Icon, Vazio } from '../ui.jsx';
import { H2 } from '../components/Recolher.jsx';

async function lerArquivo(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
}

const COLUNA = { codigo: 'código', endereco: 'endereço', cidade: 'cidade', bairro: 'bairro', cliente: 'cliente', entregador: 'entregador', codEntregador: 'código do entregador', situacao: 'situação', leitura: 'última leitura', carregadoEm: 'saiu para entrega', horaEntrega: 'hora da entrega' };

/* Entregadores da planilha que o sistema não conhece: cadastrar como novo ou ligar a um motorista que já existe.
   Ligar guarda o código/nome da plataforma no motorista, então na próxima planilha ele já é reconhecido. */
function SemCadastro({ lista, motoristas, onAplicar }) {
  const sug = useMemo(() => new Map(lista.map((f) => [f.chave, parecidos(f.nome, motoristas)])), [lista, motoristas]);
  const [mudou, setMudou] = useState({});
  const liga = Object.fromEntries(lista.map((f) => [f.chave, mudou[f.chave] ?? sug.get(f.chave).certo?.id ?? '']));
  const ordem = (f) => (sug.get(f.chave).certo ? 0 : sug.get(f.chave).talvez.length ? 1 : 2);
  const ordenada = [...lista].sort((a, b) => ordem(a) - ordem(b) || b.pacotes - a.pacotes);
  const nLig = lista.filter((f) => liga[f.chave]).length;
  return (
    <div style={{ marginTop: 16 }}>
      <p className="small"><b>{lista.length} entregador(es) da planilha não foram reconhecidos pelo nome ou código.</b> Quem já está cadastrado com o nome completo vem ligado ao próprio cadastro, sem duplicar. Confira os primeiros da lista; os demais entram como novos.</p>
      <div className="list small rolagem">
        {ordenada.map((f) => (
          <div className="item" key={f.chave}><span><b>{f.nome}</b><br /><span className="muted">{num(f.pacotes)} pacote(s){f.codigos.length ? ` · ${f.codigos.join(', ')}` : ''}</span>{sug.get(f.chave).certo ? <><br /><b>Já cadastrado</b></> : sug.get(f.chave).talvez.length > 0 && <><br />Mesmo primeiro nome: {sug.get(f.chave).talvez.map((m) => m.nome).join(', ')}. É a mesma pessoa?</>}</span>
            <select className="sel" style={{ width: 210 }} value={liga[f.chave] || ''} onChange={(e) => setMudou({ ...mudou, [f.chave]: e.target.value })} aria-label={`Cadastro de ${f.nome}`}>
              <option value="">Cadastrar como novo</option>{motoristas.map((m) => <option key={m.id} value={m.id}>É o mesmo que {m.nome}{m.ativo === false ? ' (desligado)' : ''}</option>)}
            </select></div>
        ))}
      </div>
      <button className="btn sm" style={{ marginTop: 10 }} onClick={() => onAplicar(liga)}><Icon n="plus" size={16} /> {nLig ? `Ligar ${nLig} e cadastrar ${lista.length - nLig}` : `Cadastrar esses ${lista.length} motoristas`} e atribuir as paradas</button>
      <p className="small muted" style={{ marginTop: 6 }}>Quem é novo entra como “por pacote” <b>sem valor cadastrado</b>, e quem foi ligado também fica sem valor <b>nesta parceira</b>: defina em Ajustes → Motoristas. Sem isso o acerto sai R$ 0,00 e o sistema avisa na Comissão e no Painel.</p>
    </div>
  );
}

export default function Romaneio() {
  const { G, S, emp } = useParceira();          // G: tudo (para achar motoristas e pacotes repetidos) · S: só a parceira escolhida no topo
  const [data, setData] = useState(hoje());
  const [prev, setPrev] = useState(null);
  const [brutas, setBrutas] = useState(null);   // linhas lidas do arquivo (para reanalisar depois de cadastrar motoristas)
  const [erro, setErro] = useState('');
  const [arrastando, setArrastando] = useState(false);
  const [novaEmp, setNovaEmp] = useState('');
  const per = useFiltroPeriodo('tudo');
  const inp = useRef(null);
  const empresa = G.empresas.find((e) => e.id === emp);
  useEffect(() => { setPrev(null); setErro(''); }, [emp]);   // trocou de parceira: a conferência anterior não vale mais

  async function receber(file) {
    setErro(''); setPrev(null);
    if (!file) return;
    try {
      const linhas = await lerArquivo(file);
      if (!linhas.length) return setErro('A planilha está vazia.');
      const r = analisar(linhas, G, emp, data);
      if (r.erro) return setErro(r.erro);
      setBrutas(linhas); setPrev({ ...r, arquivo: file.name });
    } catch { setErro('Não consegui ler esse arquivo. Use .xlsx, .xls ou .csv.'); }
  }
  const exemplo = () => { setErro(''); const r = analisar(linhasExemplo(36, Math.floor(Math.random() * 900) + 100), G, emp, data); setPrev({ ...r, arquivo: 'exemplo-fictício.xlsx' }); };
  const cadastrarMotoristas = (liga) => {
    for (const f of prev.semCad) {
      const m = getState().motoristas.find((x) => x.id === liga[f.chave]);
      if (m) act.upd('motoristas', m.id, { codigos: [...new Set([...(m.codigos || []), ...f.codigos])], apelidos: [...new Set([...(m.apelidos || []), f.chave])], valores: { ...m.valores, ...(empresa?.separada && m.valores?.[emp] == null ? { [emp]: 0 } : {}) } });
      else act.add('motoristas', { nome: f.nome, tipo: 'pacote', valor: 0, ativo: true, ...(empresa?.separada ? { origem: emp } : {}), ...(f.codigos.length ? { codigos: f.codigos } : {}) });   // valor 0 = usa o valor padrão de Ajustes
    }
    setPrev({ ...analisar(brutas, getState(), emp, data), arquivo: prev.arquivo });
  };
  // planilha de um sistema na parceira de outro: quase sempre é a parceira errada escolhida no topo
  const esperado = empresa?.formato || (empresa?.separada ? '' : 'padrao');
  const trocada = !!prev && !!esperado && familia(esperado) !== familia(prev.formato);
  const confirmar = () => {
    if (trocada && !window.confirm(`Esta planilha NÃO é do formato que ${empresa.nome} costuma usar. Importar em ${empresa.nome} mesmo assim?`)) return;
    if (empresa?.separada && !empresa.formato) act.upd('empresas', emp, { formato: prev.formato });
    act.importar({ empresaId: emp, data, arquivo: prev.arquivo, paradas: prev.paradas, atualizacoes: prev.atualizacoes }); setPrev(null);
  };

  const semMot = useMemo(() => {
    const m = {};
    for (const p of S.paradas) if (!p.motoristaId && p.status === 'pendente') m[p.cidade || 'Sem cidade'] = (m[p.cidade || 'Sem cidade'] || 0) + 1;
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [S.paradas]);
  const romaneios = useMemo(() => S.romaneios.filter((r) => per.dentro(r.data)).sort((a, b) => b.data.localeCompare(a.data)), [S.romaneios, per.ini, per.fim]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack">
      <div className="card">
        <H2>1. Traga a lista da plataforma</H2>
        <p className="sub">Baixe a lista da empresa parceira em Excel ou CSV e solte aqui. O sistema junta tudo que vai para o mesmo cliente. Se o arquivo trouxer o entregador cadastrado, cada parada já vai para o motorista certo.</p>
        {!S.empresas.length ? (
          <div className="form">
            <label className="f">Cadastre a primeira empresa parceira<input className="inp" placeholder="Ex.: nome da plataforma" value={novaEmp} onChange={(e) => setNovaEmp(e.target.value)} /></label>
            <button className="btn ac" disabled={!novaEmp.trim()} onClick={() => { act.novaEmpresa({ nome: novaEmp.trim(), tarifa: 0, prazoDias: 1 }); setNovaEmp(''); }}><Icon n="plus" size={18} /> Cadastrar empresa</button>
          </div>
        ) : !emp ? (
          <p className="escolha" role="status"><b>De qual parceira é a planilha?</b> Escolha no topo da tela antes de importar, para nada entrar no lugar errado.</p>
        ) : (
          <div className="stack">
            <div className="form">
              <div style={{ display: 'grid', gap: 6 }}><span className="small muted">Vai entrar em</span><b className="alvo">{empresa.nome}</b></div>
              <label className="f">Data da rota<input className="inp" type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
            </div>
            <div className={`drop${arrastando ? ' on' : ''}`} role="button" tabIndex={0}
              onClick={() => inp.current.click()} onKeyDown={(e) => e.key === 'Enter' && inp.current.click()}
              onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
              onDrop={(e) => { e.preventDefault(); setArrastando(false); receber(e.dataTransfer.files[0]); }}>
              <Icon n="upload" size={30} /><p><b>Solte o arquivo aqui ou toque para escolher</b></p><p className="small muted">.xlsx, .xls ou .csv</p>
              <input ref={inp} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { receber(e.target.files[0]); e.target.value = ''; }} />
            </div>
            <div className="row"><button className="btn" onClick={exemplo}>Usar arquivo de exemplo (dados fictícios)</button></div>
          </div>
        )}
        {erro && <p className="down" role="alert" style={{ marginTop: 12 }}>{erro}</p>}
      </div>

      {prev && (
        <div className="card ac">
          <H2>Conferir antes de importar em {empresa?.nome}</H2>
          <p className="sub">{prev.arquivo}{TITULO_FORMATO[prev.formato] ? ` · ${TITULO_FORMATO[prev.formato]}` : ''}</p>
          {trocada && <p className="alerta" role="alert"><b>Confira a parceira.</b> Esta planilha não é do formato que {empresa.nome} costuma usar. Se for de outra, troque no topo da tela.</p>}
          {prev.noutra.map(([id, n]) => <p className="alerta" role="alert" key={id}><b>{num(n)} pacote(s) já estão em {G.empresas.find((e) => e.id === id)?.nome}</b> e não serão importados de novo aqui: contar duas vezes pagaria o motorista em dobro.</p>)}
          {prev.semEndereco > 0 && prev.formato === 'monitoramento' && <p className="alerta" role="alert"><b>Esta planilha não traz endereço.</b> O motorista veria só a cidade. Prefira a “Estoque do motorista”, ou importe-a depois: os endereços são completados.</p>}
          <div className="grid g4">
            <div><div className="k-v">{num(prev.pacotes)}</div><div className="k-s">pacotes únicos</div></div>
            <div><div className="k-v">{num(prev.paradas.length)}</div><div className="k-s">paradas (agrupadas por endereço)</div></div>
            <div><div className="k-v">{num(prev.jaExistiam || 0)}</div><div className="k-s">já estavam no sistema</div></div>
            <div><div className="k-v">{num(prev.atribuidas)}</div><div className="k-s">já com motorista</div></div>
          </div>
          {(prev.entregasAtualizadas > 0 || prev.motoristasAtribuidos > 0 || prev.reatribuidos > 0) && <div className="small" style={{ marginTop: 12 }}><p><b>Pacotes que já estavam no sistema serão atualizados pela planilha:</b> {num(prev.entregasAtualizadas)} passam a constar como entregues, {num(prev.motoristasAtribuidos)} sem motorista recebem o entregador da planilha e {num(prev.reatribuidos)} trocam de motorista.</p>{prev.trocas?.length > 0 && <p className="muted">Trocas: {prev.trocas.slice(0, 6).map(([t, n]) => `${t} (${num(n)})`).join(' · ')}{prev.trocas.length > 6 ? '…' : ''}</p>}</div>}
          {!prev.paradas.length && !prev.atualizacoes?.length && !prev.noutra.length && <p className="small muted" style={{ marginTop: 12 }}>Nada novo nesta planilha: todos os pacotes já estavam no sistema e nada mudou.</p>}
          {prev.redatados > 0 && <p className="small" style={{ marginTop: 12 }}><b>{num(prev.redatados)} pacote(s) serão movidos para o dia em que foram carregados</b> (é esse dia que conta para a regra de atraso e para a quinzena): {prev.diasMovidos.slice(0, 8).map(([d, n]) => `${dataBR(d)} (${num(n)})`).join(' · ')}.</p>}
          {prev.entreguesPlat > 0 && <p className="small" style={{ marginTop: 12 }}><b>{num(prev.entreguesPlat)} pacote(s) já constam como entregues na plataforma.</b> Eles entram como <b>entregues</b> (com o horário da entrega da planilha), e não como pendentes.</p>}
          {prev.enderecosCompletados > 0 && <p className="small" style={{ marginTop: 12 }}><b>{num(prev.enderecosCompletados)} parada(s) sem endereço</b> serão completadas com o endereço desta planilha.</p>}
          {prev.foraDaBase > 0 && <p className="small muted" style={{ marginTop: 12 }}>{num(prev.foraDaBase)} pacote(s) em trânsito ou em devolução ficaram de fora: não estão com vocês para entregar.</p>}
          {prev.sumiram > 0 && <p className="small" style={{ marginTop: 12 }}><b>{num(prev.sumiram)} pacote(s) pendentes no sistema não aparecem nesta planilha.</b> Podem ter sido entregues ou devolvidos, mas ela não diz qual. Continuam pendentes até o motorista dar baixa.</p>}
          {prev.semCad.length > 0 && <SemCadastro lista={prev.semCad} motoristas={G.motoristas} onAplicar={cadastrarMotoristas} />}
          <p className="small muted" style={{ marginTop: 12 }}>Colunas lidas: {Object.entries(prev.colunas || {}).filter(([k]) => k !== 'enderecoPorConteudo' && k !== 'formato').map(([k, v]) => `${COLUNA[k] || k} = “${v}”`).join(' · ')}.</p>
          <div className="row" style={{ marginTop: 16 }}><button className="btn dark" disabled={!prev.paradas.length && !prev.atualizacoes.length} onClick={confirmar}><Icon n="check" size={18} /> {prev.paradas.length ? 'Importar romaneio' : 'Atualizar o que já existe'}</button><button className="btn" onClick={() => setPrev(null)}>Cancelar</button></div>
        </div>
      )}

      <div className="grid g2">
        <div className="card">
          <H2>Como o agrupamento funciona</H2>
          <div className="list small">
            <div className="item"><span><b>Remove pacotes repetidos.</b> O mesmo código lido duas vezes conta uma vez só.</span></div>
            <div className="item"><span><b>Junta pelo mesmo endereço.</b> “Rua” e “R.”, maiúsculas, acentos e “nº” não atrapalham.</span></div>
            <div className="item"><span><b>Uma parada, vários pacotes.</b> O motorista dá baixa de uma vez em todos os pacotes do cliente.</span></div>
          </div>
        </div>
        <div className="card">
          <H2>Distribuir rotas</H2>
          <p className="sub">Paradas pendentes sem motorista, por cidade.</p>
          {!semMot.length ? <p className="muted">Nenhuma parada sem motorista.</p> : semMot.map(([c, n]) => (
            <div className="item" key={c}>
              <span><b>{c}</b> <span className="muted">· {n} parada(s)</span></span>
              <select className="sel" style={{ width: 190 }} defaultValue="" onChange={(e) => e.target.value && act.distribuir(c, e.target.value, emp)} aria-label={`Motorista para ${c}`}>
                <option value="">Escolher motorista…</option>{G.motoristas.filter((m) => m.ativo !== false).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <H2>Romaneios importados</H2>
        <div style={{ margin: '8px 0 12px' }}><FiltroPeriodo f={per} /></div>
        {!romaneios.length ? <Vazio titulo="Nenhum romaneio" texto={per.ativo ? "Nenhum romaneio neste período. Troque o filtro acima." : "Importe a primeira lista para começar."} /> : (
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Data</th><th>Empresa</th><th className="r">Paradas</th><th className="r">Pacotes</th><th>Situação</th><th /></tr></thead><tbody>
            {romaneios.slice(0, 60).map((r) => {
              const ps = S.paradas.filter((p) => p.romaneioId === r.id);
              return (<tr key={r.id}><td>{dataBR(r.data)}</td><td>{G.empresas.find((e) => e.id === r.empresaId)?.nome || '—'}</td><td className="r">{ps.length}</td><td className="r">{ps.reduce((t, p) => t + p.pacotes.length, 0)}</td>
                <td><button className="chip" onClick={() => act.upd('romaneios', r.id, { finalizado: !r.finalizado })}>{r.finalizado ? 'Finalizado' : 'Em andamento'}</button></td>
                <td className="r"><button className="btn sm danger" onClick={() => window.confirm('Excluir este romaneio e todas as paradas dele?') && act.excluirRomaneio(r.id)}>Excluir</button></td></tr>);
            })}
          </tbody></table></div>
        )}
      </div>
    </div>
  );
}
