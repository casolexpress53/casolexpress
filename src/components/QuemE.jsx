import { useEffect, useState } from 'react';
import { num } from '../lib.js';
import { chaveNome } from '../romaneio-lib.js';
import { escopo, principalId } from '../parceiras.js';
import { act, getState } from '../store.js';
import { Chips, Icon, Modal, Money } from '../ui.jsx';

/* "Não é esse": escolher outro motorista já cadastrado ou cadastrar um novo, sem sair da conferência do romaneio. */
export default function QuemE({ f, motoristas, empresa, onEscolher, onFechar }) {
  const [antes] = useState(() => document.activeElement);
  useEffect(() => () => antes?.isConnected && antes.focus?.(), [antes]);
  const [modo, setModo] = useState(f.estado === 'novo' || !motoristas.length ? 'novo' : 'lista');
  const [busca, setBusca] = useState('');
  const [m, setM] = useState({ nome: f.nome, tipo: 'pacote', valor: 0 });
  const b = chaveNome(busca), sugeridos = new Set([...f.talvez, ...(f.deOutra || [])].map((x) => x.id)), daqui = new Set(escopo(getState(), empresa.id).motoristas.map((x) => x.id));
  const lista = motoristas.filter((x) => x.id !== f.mo?.id && (!b || chaveNome(x.nome).includes(b)))
    .sort((x, y) => sugeridos.has(y.id) - sugeridos.has(x.id) || daqui.has(y.id) - daqui.has(x.id) || (x.ativo === false) - (y.ativo === false) || x.nome.localeCompare(y.nome));
  const jaExiste = motoristas.find((x) => chaveNome(x.nome) === chaveNome(m.nome));
  const cadastrar = (ev) => {
    ev.preventDefault();
    if (!m.nome.trim() || jaExiste) return;
    const naParceira = m.tipo === 'pacote' && empresa.id !== principalId(getState());
    onEscolher(act.add('motoristas', { nome: m.nome.trim(), tipo: m.tipo, valor: naParceira ? 0 : m.valor, ativo: true, ...(empresa.separada ? { origem: empresa.id } : {}), ...(naParceira && m.valor > 0 ? { valores: { [empresa.id]: m.valor } } : {}) }));
  };
  return (
    <Modal aberto fechar={onFechar} titulo={`Quem é ${f.nome}?`}>
      <div className="stack">
        <p className="small muted">{num(f.pacotes)} pacote(s) nesta planilha{f.codigos.length ? ` · código ${f.codigos.join(', ')}` : ''}. {f.mo ? `Hoje está em ${f.mo.nome}. ` : ''}A escolha vale também para as próximas planilhas.</p>
        <Chips opcoes={[['lista', 'Já cadastrado'], ['novo', 'Novo motorista']]} valor={modo} onChange={setModo} />
        {modo === 'lista' ? (<>
          <label className="f">Buscar motorista<input className="inp" type="search" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite o nome" /></label>
          <div className="quem-lista">
            {lista.map((x) => <button type="button" key={x.id} onClick={() => onEscolher(x.id)}><b>{x.nome}</b>{sugeridos.has(x.id) && <span className="tag">Nome parecido</span>}{!daqui.has(x.id) && <span className="tag">Outra operação</span>}{x.ativo === false && <span className="tag">Desligado</span>}</button>)}
            {!lista.length && <p className="small muted" role="status">Ninguém cadastrado com esse nome.</p>}
          </div>
          <button type="button" className="btn" onClick={() => { if (busca.trim() && !lista.length) setM({ ...m, nome: busca.trim() }); setModo('novo'); }}><Icon n="plus" size={18} /> Cadastrar novo motorista</button>
        </>) : (
          <form className="stack" onSubmit={cadastrar}>
            <label className="f">Nome<input className="inp" autoFocus value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} /></label>
            <div className="form">
              <label className="f">Tipo<select className="sel" value={m.tipo} onChange={(e) => setM({ ...m, tipo: e.target.value })}><option value="pacote">Por pacote</option><option value="fixo">Fixo (mensal)</option></select></label>
              <label className="f">{m.tipo === 'fixo' ? 'Salário mensal' : `Recebe por pacote · ${empresa.nome}`}<Money live valor={m.valor} onChange={(v) => setM((a) => ({ ...a, valor: v }))} /></label>
            </div>
            {jaExiste ? <p className="small down" role="alert">{jaExiste.nome} já está cadastrado{jaExiste.ativo === false ? ' (desligado)' : ''}. {jaExiste.id === f.mo?.id ? 'Se é outra pessoa com o mesmo nome, acrescente o sobrenome.' : <button type="button" className="btn sm" onClick={() => onEscolher(jaExiste.id)}>Usar {jaExiste.nome}</button>}</p>
              : !m.valor && <p className="small muted">Sem valor, o acerto pode sair R$ 0,00. Dá para preencher depois em Ajustes → Motoristas.</p>}
            <div className="row"><button className="btn ac" disabled={!m.nome.trim() || !!jaExiste}><Icon n="check" size={18} /> Cadastrar e vincular</button><button type="button" className="btn" onClick={onFechar}>Cancelar</button></div>
          </form>
        )}
      </div>
    </Modal>
  );
}
