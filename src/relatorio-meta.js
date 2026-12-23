import { desempenhoPorDia } from './atraso.js';
import { brl, dataBR, num } from './lib.js';

/* Linhas dos relatórios (PDF) do desconto por meta do dia: um dia de um motorista por linha. */
export const COLUNAS_DESCONTO = ['Motorista', 'Dia', 'Carregou', 'Entregou até o corte', 'Depois', 'Pendente', 'Performance', 'Meta', 'Resultado', 'Desconto'];
const RESULT = { bateu: 'Bateu a meta', abaixo: 'Abaixo da meta', isento: 'Isento', andamento: 'Em andamento' };
const pct = (v) => (v == null ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);

/* Várias parceiras: junta as que têm a regra ligada, com o nome da parceira ao lado do motorista. */
export function linhasDescontosDe(Ss, filtro) {
  return (ini, fim) => {
    const r = { linhas: [], total: 0, dias: 0, abaixo: 0 };
    for (const E of Ss.length > 1 ? Ss.filter((x) => x.ajustes.reducaoAtraso?.ativo) : Ss) {
      const x = linhasDescontos(E, E.motoristas.filter(filtro).map((m) => (Ss.length > 1 ? { ...m, nome: `${m.nome} · ${E.empresas[0].nome}` } : m)), ini, fim);
      r.linhas.push(...x.linhas); r.total += x.total; r.dias += x.dias; r.abaixo += x.abaixo;
    }
    return r;
  };
}

export function linhasDescontos(S, motoristas, ini, fim) {
  const linhas = []; let total = 0, dias = 0, abaixo = 0;
  for (const m of motoristas) {
    const ds = desempenhoPorDia(S, m, ini, fim);
    if (!ds.length) linhas.push([m.nome, '—', '0', '0', '0', '0', '—', '—', 'Sem movimento no período', '—']);   // todo motorista aparece
    for (const d of ds) {
      dias++; if (d.situacao === 'abaixo' || d.situacao === 'isento') abaixo++;
      total += d.desconto;
      linhas.push([m.nome, dataBR(d.data).slice(0, 5), num(d.carregados), num(d.ate), num(d.depois), num(d.pendentes), pct(d.perf), `${d.meta}%`, RESULT[d.situacao] + (d.isento?.motivo ? ` (${d.isento.motivo})` : ''), d.desconto > 0 ? `− ${brl(d.desconto)}` : '—']);
    }
  }
  return { linhas, total, dias, abaixo };
}
