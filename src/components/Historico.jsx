import { useMemo } from 'react';
import { avaliarArquivo } from '../arquivo.js';
import { dataBR } from '../lib.js';
import { buscarHistorico, TUDO, useBusca } from '../store.js';

/* Cobre a tela enquanto um período arquivado é buscado: ninguém vê nem aprova número pela metade. */
export function BuscandoHistorico() {
  const b = useBusca();
  if (!b.buscando && !b.erro) return null;
  return (
    <div className="busca" role="alertdialog" aria-live="assertive" aria-label="Histórico">
      <div className="card" style={{ maxWidth: 420, textAlign: 'center' }}>
        {b.erro ? (<><b>Não consegui buscar o histórico</b><p className="small muted" style={{ margin: '8px 0 14px' }}>Os dados continuam salvos. Confira a internet e tente de novo.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn ac" onClick={() => buscarHistorico(b.desde)}>Tentar de novo</button><button className="btn" onClick={() => window.location.reload()}>Voltar ao início</button></div></>)
          : (<><b>Buscando o histórico…</b><p className="small muted" style={{ marginTop: 8 }}>Este período está arquivado. Os números aparecem quando tudo chegar.</p></>)}
      </div>
    </div>
  );
}

/* Ajustes → Dados: o que está arquivado e o que está segurando. */
export function SituacaoHistorico({ S }) {
  const { ate, bloqueio } = useMemo(() => avaliarArquivo(S), [S]);
  return (
    <div style={{ marginTop: 22 }}>
      <h3 className="alvo">Histórico</h3>
      <p className="small muted" style={{ marginTop: 6 }}>Para o sistema abrir rápido, quinzenas com mais de 3 meses e com tudo pago deixam de ser carregadas na abertura. <b>Nada é apagado:</b> escolha o período antigo em qualquer tela e ele aparece.</p>
      <p className="small" style={{ marginTop: 6 }}>{S.arquivadoAte ? <>Arquivado até <b>{dataBR(S.arquivadoAte)}</b>. <button className="btn sm" onClick={() => buscarHistorico(TUDO)}>Carregar tudo agora</button></> : ate ? `Pronto para arquivar até ${dataBR(ate)} na próxima abertura.` : 'Nada arquivado: todo o histórico abre com o sistema.'}</p>
      {bloqueio && <p className="small" style={{ marginTop: 6 }}><b>A quinzena de {dataBR(bloqueio.q.ini)} a {dataBR(bloqueio.q.fim)} não pode ser arquivada ainda:</b> {bloqueio.pend.slice(0, 4).map((p) => `${p.nome}${S.empresas.length > 1 && p.onde ? ` (${p.onde})` : ''}: ${p.motivo}`).join(' · ')}{bloqueio.pend.length > 4 ? ` e mais ${bloqueio.pend.length - 4}` : ''}. Resolva em Comissão.</p>}
    </div>
  );
}
