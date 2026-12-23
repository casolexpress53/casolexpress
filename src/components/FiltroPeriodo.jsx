import { useState } from 'react';
import { dataBR, hoje, janelaMes, mesAnteriorYM, MESES, PERIODOS, periodo } from '../lib.js';
import { buscarHistorico, TUDO, useHistorico, useStore } from '../store.js';
import { Chips } from '../ui.jsx';

/* Filtro de período reutilizável: atalhos (hoje, 7 dias, quinzena, mês…) ou datas livres.
   `useFiltroPeriodo('mes')` devolve { chave, setChave, de, ate, ini, fim, ativo, dentro(data), rotulo }.
   ini/fim ficam vazios quando o filtro é "Tudo". As datas de quinzena seguem os dias de fechamento de Ajustes. */
export function useFiltroPeriodo(padrao = 'tudo', { tudo = true } = {}) {
  const [chave, setChave] = useState(padrao);
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [mes, setMes] = useState(() => hoje().slice(0, 7));     // mês escolhido (YYYY-MM)
  const [parte, setParte] = useState('mes');                    // 'mes' | 'q1' | 'q2'
  let ini = '', fim = '';
  if (chave === 'datas') { ini = de || ''; fim = ate || ''; }
  else if (chave === 'mespick') ({ ini, fim } = janelaMes(mes, parte));
  else if (chave !== 'tudo') ({ ini, fim } = periodo(chave));
  const dentro = (d) => { const x = (d || '').slice(0, 10); return (!ini || x >= ini) && (!fim || x <= fim); };
  const rotulo = !ini && !fim ? 'todo o período' : `${ini ? dataBR(ini) : 'o início'} a ${fim ? dataBR(fim) : dataBR(hoje())}`;
  const P = chave === 'mespick' ? { ...janelaMes(mes, parte), ant: janelaMes(mesAnteriorYM(mes), parte) } : periodo(chave === 'tudo' ? 'mes' : chave, hoje(), de, ate);   // sempre com início e fim (para painel, SLA e comissão)
  useHistorico(tudo ? ini : P.ant.ini < P.ini ? P.ant.ini : P.ini);     // período arquivado: busca antes de mostrar
  return { chave, setChave, de, setDe, ate, setAte, mes, setMes, parte, setParte, ini, fim, ativo: !!(ini || fim), dentro, rotulo, P, semTudo: !tudo };
}

const OPCOES = [['tudo', 'Tudo'], ...PERIODOS, ['mespick', 'Escolher mês'], ['datas', 'Escolher datas']];
const SEM_TUDO = OPCOES.filter(([k]) => k !== 'tudo');

export default function FiltroPeriodo({ f, onMudar }) {
  const S = useStore();
  const ate = f.ate || hoje();
  // meses disponíveis: do primeiro romaneio até o mês atual (mais recente primeiro)
  const primeiro = S.romaneios.reduce((m, r) => (!m || r.data < m ? r.data : m), '')?.slice(0, 7) || hoje().slice(0, 7);
  const meses = []; for (let ym = hoje().slice(0, 7), i = 0; ym >= primeiro && i < 60; ym = mesAnteriorYM(ym), i++) meses.push(ym);
  const nomeMes = (ym) => `${MESES[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <Chips opcoes={f.semTudo ? SEM_TUDO : OPCOES} valor={f.chave} onChange={(v) => { f.setChave(v); onMudar?.(); }} />
      {f.chave === 'datas' && (
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <label className="f">De<input className="inp" type="date" value={f.de} max={f.ate || undefined} onChange={(e) => { f.setDe(e.target.value); onMudar?.(); }} /></label>
          <label className="f">Até<input className="inp" type="date" value={f.ate} min={f.de || undefined} onChange={(e) => { f.setAte(e.target.value); onMudar?.(); }} /></label>
        </div>
      )}
      {f.chave === 'mespick' && (
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
          <label className="f">Mês<select className="sel" value={f.mes} onChange={(e) => { f.setMes(e.target.value); onMudar?.(); }}>{(meses.includes(f.mes) ? meses : [f.mes, ...meses]).map((ym) => <option key={ym} value={ym}>{nomeMes(ym)}</option>)}</select></label>
          <Chips opcoes={[['mes', 'Mês inteiro'], ['q1', '1ª quinzena'], ['q2', '2ª quinzena']]} valor={f.parte} onChange={(v) => { f.setParte(v); onMudar?.(); }} />
        </div>
      )}
      {S.arquivadoAte && !f.semTudo && !f.ini && <p className="small muted">O que é até {dataBR(S.arquivadoAte)} está arquivado (continua salvo). <button className="btn sm" onClick={() => buscarHistorico(TUDO)}>Mostrar tudo</button></p>}
      {(f.ativo || f.semTudo) && <p className="small muted">Período: {f.semTudo ? `${dataBR(f.P.ini)} a ${dataBR(f.P.fim)}` : f.rotulo}{f.chave === 'datas' && !f.ate ? ` (até hoje, ${dataBR(ate)})` : ''}</p>}
    </div>
  );
}
