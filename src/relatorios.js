import { acertoQuinzena, brl, num, valorMotorista } from './lib.js';
import { escopos, nomeParceira, varias } from './parceiras.js';

/* Avisos para os relatórios: o que, por algum motivo, NÃO está nos números do período. Todo PDF leva esses avisos. */
export function avisosPeriodo(S, ini, fim, { acertos = null } = {}) {
  if (varias(S)) return escopos(S).filter((e) => e.romaneios.some((r) => r.data >= ini && r.data <= fim)).flatMap((e) => avisosPeriodo(e, ini, fim).map((t) => `${nomeParceira(S, e.escopo)}: ${t}`));
  const av = [];
  const rom = new Map(S.romaneios.map((r) => [r.id, r]));
  let semMot = 0, semMotEnt = 0;
  const comMov = new Set();
  for (const p of S.paradas) {
    const r = rom.get(p.romaneioId);
    if (!r || r.data < ini || r.data > fim) continue;
    if (!p.motoristaId) { semMot += p.pacotes.length; if (p.status === 'entregue') semMotEnt += p.pacotes.length; } else comMov.add(p.motoristaId);
  }
  if (semMot > 0) av.push(`${num(semMot)} pacote(s) do período estão SEM MOTORISTA (${num(semMotEnt)} já entregues) e não entram nos valores de nenhum motorista. Atribua em Romaneio.`);
  const semValor = S.motoristas.filter((m) => m.tipo !== 'fixo' && comMov.has(m.id) && valorMotorista(S, m) <= 0);
  if (semValor.length) av.push(`SEM VALOR POR PACOTE cadastrado (o acerto sai R$ 0,00): ${semValor.map((m) => m.nome).join(', ')}. Cadastre em Ajustes → Motoristas.`);
  const semMov = S.motoristas.filter((m) => m.tipo !== 'fixo' && !comMov.has(m.id));
  if (semMov.length) av.push(`Motoristas sem pacotes no período (aparecem zerados): ${semMov.map((m) => m.nome).join(', ')}.`);
  const desl = S.motoristas.filter((m) => m.ativo === false && comMov.has(m.id));
  if (desl.length) av.push(`Motoristas desligados com movimento no período: ${desl.map((m) => m.nome).join(', ')}.`);
  if (acertos) {
    const dep = acertos.filter((a) => a.pacotesDepois > 0);
    if (dep.length) av.push(`${dep.length} acerto(s) já aprovados têm pacotes entregues depois da aprovação (${dep.map((a) => a.motorista.nome).join(', ')}): falta lançar o complemento.`);
    const parc = acertos.filter((a) => a.parcial);
    if (parc.length) av.push(`Acerto(s) pago(s) antes de o sistema guardar o detalhe (${parc.map((a) => a.motorista.nome).join(', ')}): só o valor líquido está disponível, bruto e pacotes aparecem como "—".`);
  }
  if (!S.ajustes?.reducaoAtraso?.ativo) av.push('O desconto por meta do dia está desligado em Ajustes: nenhum desconto foi aplicado.');
  return av;
}

/* TODOS os motoristas (inclusive sem movimento) com os valores do período. */
export function acertosDe(S, q) { return S.motoristas.map((m) => acertoQuinzena(S, m, q)); }

export const situacaoAcerto = (a) => (a.aprovado ? 'Pago' : a.bruto > 0 || a.reg ? 'A pagar' : 'Sem movimento');
export const textoAvisos = (av) => (av.length ? `ATENÇÃO:\n${av.map((x) => `• ${x}`).join('\n')}` : '');
export { brl };

/* Pacotes carregados por motorista no período (para saber quem teve movimento, mesmo com valor R$ 0,00). */
export function carregadosPor(S, ini, fim) {
  const rom = new Map(S.romaneios.map((r) => [r.id, r])), por = new Map();
  for (const p of S.paradas) { const r = rom.get(p.romaneioId); if (!r || r.data < ini || r.data > fim || !p.motoristaId) continue; por.set(p.motoristaId, (por.get(p.motoristaId) || 0) + p.pacotes.length); }
  return por;
}

/* Ordem estratégica da lista de acertos: 1) precisam de atenção (sem valor, pacote depois da aprovação), 2) com desconto,
   3) a pagar, 4) já pagos, 5) sem movimento. Dentro de cada grupo, os maiores valores primeiro. */
export function grupoAcerto(a, carregados) {
  const semValor = a.motorista.tipo !== 'fixo' && carregados > 0 && a.bruto <= 0 && !a.parcial;
  if (semValor || a.pacotesDepois > 0) return 0;
  if ((a.descAtraso || 0) > 0 && !a.aprovado) return 1;
  if (a.bruto > 0 && !a.aprovado) return 2;
  if (a.aprovado) return 3;
  return carregados > 0 || a.reg ? 2 : 4;
}
export const ordenarAcertos = (lista, carregados) => [...lista].sort((x, y) => grupoAcerto(x, carregados.get(x.motorista.id) || 0) - grupoAcerto(y, carregados.get(y.motorista.id) || 0) || (y.liquido + (y.descAtraso || 0)) - (x.liquido + (x.descAtraso || 0)) || x.motorista.nome.localeCompare(y.motorista.nome));
