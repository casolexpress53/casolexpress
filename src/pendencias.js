import { romaneioPor } from './indice.js';
import { diaBR, hojeBRT } from './hxh.js';
import { norm } from './lib.js';

/*
  Pacotes em atraso: saíram com o motorista, passaram do prazo e ninguém finalizou.
  Prazo: o da cidade (Ajustes → Prazo por cidade); cidade sem prazo usa o da parceira.
  Conta desde a PRIMEIRA saída: se o pacote volta para a rota em outro dia, a importação muda o dia da rota mas guarda `saiuEm`.
*/
const DIA = 864e5;
const num = (d) => Date.parse(`${d}T00:00:00Z`) / DIA;
const FINAL = new Set(['entregue', 'recusado', 'avaria']);        // ausente, endereço errado e reagendar continuam com o motorista
export const emAberto = (p) => !FINAL.has(p.status);
export const saidaDe = (p, r) => p.saiuEm || (p.carregadoEm ? diaBR(p.carregadoEm) : r.data);
export const FAIXAS = [['1', '1 a 3 dias', 1, 3], ['4', '4 a 7 dias', 4, 7], ['8', '8 a 15 dias', 8, 15], ['16', 'Mais de 15 dias', 16, Infinity]];
export const faixaDe = (dias) => FAIXAS.find(([, , a, b]) => dias >= a && dias <= b)?.[0];

const prazo = (S, p, r) => S.ajustes?.prazosCidade?.[norm(p.cidade || '')] ?? S.empresas.find((e) => e.id === r.empresaId)?.prazoDias ?? 0;
const linha = (S, p, r, ate) => {
  const saiu = saidaDe(p, r), dias = num(ate) - num(saiu) - prazo(S, p, r);
  return { p, n: p.pacotes.length, saiu, dias, emp: r.empresaId };
};
/* Ainda em aberto. aberto = pacotes na rua · vence = vencem hoje · linhas = só os atrasados, do mais antigo para o mais novo */
export function emAtraso(S, hoje = hojeBRT()) {
  const rom = romaneioPor(S), o = { linhas: [], total: 0, aberto: 0, vence: 0, maior: 0 };
  for (const p of S.paradas) {
    const r = emAberto(p) && rom.get(p.romaneioId); if (!r) continue;
    const l = linha(S, p, r, hoje);
    o.aberto += l.n;
    if (l.dias === 0) o.vence += l.n;
    if (l.dias > 0) { o.linhas.push(l); o.total += l.n; o.maior = Math.max(o.maior, l.dias); }
  }
  o.linhas.sort((a, b) => b.dias - a.dias);
  return o;
}
/* Já finalizados, mas depois do prazo, com finalização entre ini e fim. */
export function finalizadosComAtraso(S, ini, fim) {
  const rom = romaneioPor(S), out = [], de = new Date(`${ini}T00:00:00-03:00`).toISOString();
  for (const p of S.paradas) {
    if (emAberto(p) || !p.baixaEm || p.baixaEm < de) continue;
    const r = rom.get(p.romaneioId), dia = r && diaBR(p.baixaEm); if (!r || dia > fim) continue;
    const l = linha(S, p, r, dia); if (l.dias > 0) out.push({ ...l, fim: dia });
  }
  return out.sort((a, b) => b.dias - a.dias);
}
/* Um grupo por motorista em cada parceira (nunca soma parceiras diferentes), com a contagem por dia de saída. */
export function porMotorista(linhas) {
  const g = new Map();
  for (const l of linhas) {
    const k = `${l.emp}|${l.p.motoristaId || ''}`;
    let x = g.get(k); if (!x) g.set(k, x = { k, emp: l.emp, mid: l.p.motoristaId || '', n: 0, maior: 0, dias: new Map() });
    x.n += l.n; x.maior = Math.max(x.maior, l.dias);
    if (!x.dias.has(l.saiu)) x.dias.set(l.saiu, []); x.dias.get(l.saiu).push(l);
  }
  for (const x of g.values()) x.dias = [...x.dias].sort((a, b) => a[0].localeCompare(b[0])).map(([dia, ls]) => ({ dia, ls, n: ls.reduce((t, l) => t + l.n, 0) }));
  return [...g.values()].sort((a, b) => b.n - a.n || b.maior - a.maior);
}
