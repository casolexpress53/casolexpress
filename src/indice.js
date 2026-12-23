/*
  Índices em memória para não varrer todas as paradas a cada motorista e a cada quinzena. Guardados pelas próprias listas
  (WeakMap): como o estado é imutável, uma lista nova ganha um índice novo e a antiga é descartada sozinha.
*/
const porRom = new WeakMap(), indices = new WeakMap(), NADA = [];
export function romaneioPor(S) {
  let m = porRom.get(S.romaneios);
  if (!m) { m = new Map(S.romaneios.map((r) => [r.id, r])); porRom.set(S.romaneios, m); }
  return m;
}
function indice(S) {
  let por = indices.get(S.paradas); if (!por) { por = new WeakMap(); indices.set(S.paradas, por); }
  let idx = por.get(S.romaneios);
  if (!idx) {
    idx = new Map(); const rom = romaneioPor(S);
    const por1 = (k, p) => { const l = idx.get(k); if (l) l.push(p); else idx.set(k, [p]); };
    for (const p of S.paradas) { const mes = rom.get(p.romaneioId)?.data?.slice(0, 7) || ''; por1(`${p.motoristaId}`, p); por1(`${p.motoristaId}|${mes}`, p); por1(`|${mes}`, p); }
    por.set(S.romaneios, idx);
  }
  return idx;
}
/* Paradas que podem cair no período (quem chama ainda confere a data): do mês, quando o período cabe em um mês só. motoristaId vazio = todos. */
export function paradasDe(S, motoristaId, ini, fim) {
  const mes = ini && fim && ini.slice(0, 7) === fim.slice(0, 7) ? ini.slice(0, 7) : null;
  if (!motoristaId && !mes) return S.paradas;
  return indice(S).get(mes ? `${motoristaId || ''}|${mes}` : `${motoristaId}`) || NADA;
}
