import { acertosDe, carregadosPor } from './relatorios.js';
import { addDias, hoje, quinzena, quinzenasComOperacao } from './lib.js';
import { escopos } from './parceiras.js';

/*
  Quando um período antigo pode ser arquivado (= não carregar ao abrir; continua salvo e volta quando alguém consulta):
  1. a quinzena terminou antes dos últimos 3 meses inteiros; 2. nada dela está por pagar, em nenhuma parceira.
  As quinzenas são arquivadas em ordem: a primeira com pendência segura as seguintes, para nunca sair da tela algo que falta pagar.
*/
const MESES_ABERTOS = 3;
export function limiteArquivo(ref = hoje()) {
  const [a, m] = ref.split('-').map(Number), d = new Date(Date.UTC(a, m - 1 - MESES_ABERTOS, 1));
  return d.toISOString().slice(0, 10);
}
/* O que ainda impede arquivar uma quinzena (lista vazia = pode). */
export function pendenciasDe(S, q) {
  const out = [];
  for (const E of escopos(S)) {
    const carreg = carregadosPor(E, q.ini, q.fim);
    for (const a of acertosDe(E, q)) {
      const m = a.motorista, onde = E.empresas[0]?.nome || '';
      if (!a.aprovado && a.liquido > 0) out.push({ nome: m.nome, onde, motivo: 'acerto não aprovado' });
      else if (a.complemento > 0) out.push({ nome: m.nome, onde, motivo: 'complemento a pagar' });
      else if (!a.aprovado && m.tipo !== 'fixo' && a.pacotes > 0 && a.bruto <= 0 && carreg.get(m.id) > 0) out.push({ nome: m.nome, onde, motivo: 'sem valor por pacote' });
    }
    const rom = new Set(E.romaneios.filter((r) => r.data >= q.ini && r.data <= q.fim).map((r) => r.id));
    const soltos = E.paradas.reduce((t, p) => t + (!p.motoristaId && p.status === 'entregue' && rom.has(p.romaneioId) ? p.pacotes.length : 0), 0);
    if (soltos) out.push({ nome: `${soltos} pacote(s)`, onde, motivo: 'entregues sem motorista' });
  }
  return out;
}
/* Até que dia dá para arquivar, começando do que já está arquivado; e o que está segurando o resto. */
export function avaliarArquivo(S, ref = hoje()) {
  const lim = limiteArquivo(ref);
  let ate = S.arquivadoAte || '';
  for (const q of quinzenasComOperacao(S)) {
    if (q.fim <= ate) continue;
    if (q.fim >= lim) break;
    const pend = pendenciasDe(S, q);
    if (pend.length) return { ate, bloqueio: { q, pend } };
    ate = q.fim;
  }
  return { ate, bloqueio: null };
}
/* Corte sempre no fim de uma quinzena: quinzena pela metade daria conta errada (ex.: se os dias de fechamento mudarem). */
export function cortePara(data) { return data ? addDias(quinzena(data).ini, -1) : ''; }
export function ajustarCorte(ate) { if (!ate) return ''; const q = quinzena(addDias(ate, 1)); return q.ini <= ate ? addDias(q.ini, -1) : ate; }
