/*
  Parceiras (JMS, AM, iMile…): cada uma é um "escopo" isolado.
  escopo(S, empresaId) devolve o MESMO formato de estado, só com o que é daquela parceira: romaneios, paradas, acertos,
  motoristas (com o valor por pacote combinado para ela) e a regra de desconto dela. Assim as contas de lib.js, atraso.js,
  sla.js e hxh.js valem para qualquer parceira sem mudar.

  - A parceira principal é a primeira cadastrada (sem a marca `separada`): usa motorista.valor e recebe os acertos antigos, que não têm empresaId.
  - As demais usam motorista.valores[empresaId] e só aplicam o desconto por meta do dia se `descontoMeta` estiver ligado.
  Sem importar de lib.js (para não criar dependência circular).
*/
export const principalId = (S) => S.empresas.find((e) => !e.separada)?.id || null;
export const donaDoAcerto = (S, a) => a.empresaId || principalId(S);
export const nomeParceira = (S, id) => S.empresas.find((e) => e.id === id)?.nome || 'Parceira';
export const usaDesconto = (e) => (e?.separada ? e.descontoMeta === true : e?.descontoMeta !== false);

/* Valor por pacote do motorista NESTA parceira (0 = não cadastrado). */
export const valorNaParceira = (S, m, empresaId) => {
  const v = m.valores?.[empresaId];
  if (v != null) return v;
  return S.empresas.find((e) => e.id === empresaId)?.separada ? 0 : m.valor || 0;
};

const cache = new WeakMap();
export function escopo(S, empresaId) {
  if (!empresaId || S.escopo) return S;
  const e = S.empresas.find((x) => x.id === empresaId);
  if (!e) return S;
  let por = cache.get(S); if (!por) { por = new Map(); cache.set(S, por); }
  if (por.has(empresaId)) return por.get(empresaId);

  const romaneios = S.romaneios.filter((r) => r.empresaId === empresaId);
  const ids = new Set(romaneios.map((r) => r.id));
  const paradas = S.paradas.filter((p) => ids.has(p.romaneioId));
  const acertos = S.acertos.filter((a) => donaDoAcerto(S, a) === empresaId);
  const ativos = new Set([...paradas.map((p) => p.motoristaId), ...acertos.map((a) => a.motoristaId)]);
  const pid = principalId(S), comDesconto = usaDesconto(e);
  const motoristas = [];
  for (const m of S.motoristas) {
    const casa = (S.empresas.some((x) => x.id === m.origem) ? m.origem : pid) === empresaId;      // onde o motorista foi cadastrado (o salário fixo conta só aqui, para não dobrar)
    if (!casa && !ativos.has(m.id) && m.valores?.[empresaId] == null) continue;
    const valor = m.tipo === 'fixo' ? (casa ? m.valor : 0) : valorNaParceira(S, m, empresaId);
    motoristas.push({ ...m, valor, ...(comDesconto ? {} : { reducaoAtraso: { modo: 'nenhuma' } }) });
  }
  const ajustes = comDesconto ? S.ajustes : { ...S.ajustes, reducaoAtraso: { ...S.ajustes.reducaoAtraso, ativo: false } };
  const out = { ...S, escopo: empresaId, empresas: [e], romaneios, paradas, acertos, motoristas, ajustes };
  por.set(empresaId, out);
  return out;
}
/* De qual parceira é cada lançamento do caixa: a marcada no lançamento ou a do acerto que o gerou. '' = da empresa toda. */
export function donoDoLancamento(S) {
  const por = new Map();
  for (const a of S.acertos) { const d = donaDoAcerto(S, a); if (a.lancId) por.set(a.lancId, d); for (const c of a.complementos || []) por.set(c.lancId, d); }
  return (l) => por.get(l.id) || l.empresaId || '';
}
/* Todas as parceiras, uma a uma (para somar sem misturar as regras). */
export const escopos = (S) => (S.escopo || !S.empresas.length ? [S] : S.empresas.map((e) => escopo(S, e.id)));
export const varias = (S) => !S.escopo && S.empresas.length > 1;

/* O que a parceira paga por pacote tem data de início: mudar hoje não mexe no que já passou.
   empresa.tarifas = [{ desde: '', valor }, { desde: 'AAAA-MM-DD', valor }, …] em ordem; empresa.tarifa = o valor mais novo. Sem histórico, vale empresa.tarifa sempre.
   O dia que conta é o da rota (data do romaneio), o mesmo das quinzenas. */
export function tarifaEm(e, data) {
  if (!e) return 0;
  let v = e.tarifa || 0;
  if (e.tarifas?.length) { v = e.tarifas[0].valor; for (const t of e.tarifas) if (t.desde <= data) v = t.valor; }
  return v;
}
/* Novo valor a partir de um dia. */
export function tarifaDesde(e, valor, desde) {
  const antes = e.tarifas?.length ? e.tarifas : [{ desde: '', valor: e.tarifa || 0 }];
  const tarifas = [...antes.filter((t) => t.desde !== desde), { desde, valor }].sort((a, b) => a.desde.localeCompare(b.desde));
  return { tarifa: tarifas.at(-1).valor, tarifas };
}
/* O valor mais novo estava digitado errado: corrige só ele, sem criar um período. */
export const tarifaCorrigida = (e, valor) => (e.tarifas?.length ? { tarifa: valor, tarifas: e.tarifas.map((t, i) => (i === e.tarifas.length - 1 ? { ...t, valor } : t)) } : { tarifa: valor });
/* Desfaz uma mudança: o período volta a valer o preço anterior. */
export function tarifaSem(e, desde) {
  const l = e.tarifas.filter((t) => t.desde !== desde);
  return { tarifa: l.at(-1).valor, tarifas: l.length > 1 ? l : [] };
}
