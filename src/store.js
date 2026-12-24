import { useEffect, useSyncExternalStore } from 'react';
import { temServidor } from './auth.js';
import { definirFechamento, uid } from './lib.js';
import { avaliarArquivo } from './arquivo.js';
import { donaDoAcerto, escopo, escopos, principalId } from './parceiras.js';
import * as sync from './sync.js';

/*
  Camada de dados. Hoje: localStorage (modo demonstração).
  Quando o Supabase estiver criado, é aqui que o driver de nuvem entra:
  as telas só usam useStore() e act.*, então nada mais precisa mudar.
*/
const KEY = 'casol_express_v1';

export const vazio = () => ({
  v: 1, demo: false,
  empresas: [], motoristas: [], romaneios: [], paradas: [], lancamentos: [], acertos: [], veiculos: [],
  colaboradores: [], pontos: [], pedidosPonto: [],
  ajustes: { saldoInicial: 0, valorPadrao: 0, meta: 0, categorias: [] },
});

function carregar() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); return { ...vazio(), ...s, ajustes: { ...vazio().ajustes, ...s.ajustes } }; }
  } catch { /* dados corrompidos: começa vazio */ }
  return vazio();
}

/* Modo servidor: nada de dados em localStorage (dado pessoal não fica no navegador); a fonte da verdade é o Supabase. */
let state = temServidor ? vazio() : carregar();
definirFechamento(state.ajustes?.fechamento);
let modo = null;   // 'dono' | 'operador' | 'motorista' | 'colaborador' (só no modo servidor)
const subs = new Set();

export const getState = () => state;
/* só o dono (ou a demonstração) mexe em acessos e permissões da equipe */
export const souDono = () => !temServidor || modo === 'dono';
export function setState(fn) {
  const prev = state;
  state = fn(state);
  definirFechamento(state.ajustes?.fechamento);
  if (!temServidor) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('Não foi possível salvar no navegador', e); } }
  else if (modo === 'dono' || modo === 'operador') sync.registrar(prev, state);
  subs.forEach((f) => f());
}
/* Troca o estado inteiro (carga do servidor) SEM gerar gravação. */
function substituir(next) { state = { ...vazio(), ...next, carregado: true }; definirFechamento(state.ajustes?.fechamento); subs.forEach((f) => f()); }

/* ----- modo servidor: carga, atualização periódica e encerramento ----- */
let relogio = null, limparRelogio = null, geracao = 0;
async function carga(papel) {
  if (papel === 'dono' || papel === 'operador') return (await sync.carregarTudo(true)).dados;
  if (papel === 'motorista') return sync.carregarMotorista();
  return {};
}
export async function iniciarServidor(papel) {
  encerrarServidor(true);
  const minha = ++geracao;            // se outra carga começar antes desta terminar, esta é descartada
  modo = papel;
  const dados = await carga(papel);
  if (minha !== geracao) return { motoristaId: null, descartada: true };
  substituir(dados);
  if (papel === 'dono') setTimeout(() => { if (minha === geracao && modo === 'dono') try { marcarArquivo(); } catch (e) { console.warn('Arquivo não avaliado', e); } }, 1500);
  if (papel === 'dono' || papel === 'operador') { sync.ligar(); sync.definirAoConflito(async () => { const r = await sync.carregarTudo(true); substituir(r.dados); }); }
  if (papel === 'dono' || papel === 'operador' || papel === 'motorista') {
    const atualizar = async () => {
      if (document.hidden || sync.temPendencia() || modo !== papel || minha !== geracao) return;
      try {
        if (papel === 'dono' || papel === 'operador') {
          // atualização barata: só baixa o que mudou (cai na carga completa se o resumo não estiver disponível)
          let r = await sync.atualizarDono(state);
          if (r.semMudanca) return;
          if (r.usarCompleto) r = await sync.carregarTudo(false);
          if (r.descartada || sync.temPendencia() || modo !== papel || minha !== geracao) return;
          if (r.externo) { substituir(r.dados); sync.avisar({ tipo: 'info', texto: 'Outra pessoa atualizou os dados. A tela já mostra a versão mais recente.' }); }
          return;
        }
        if (!(await sync.motoristaMudou())) return;      // resumo igual: não baixa nada
        const novo = await carga(papel);
        if (sync.temPendencia() || modo !== papel || minha !== geracao) return;
        const a = JSON.stringify({ ...state, carregado: 0 }), b = JSON.stringify({ ...vazio(), ...novo, carregado: 0 });
        if (a !== b) substituir(novo);
      } catch { /* sem rede agora: tenta no próximo ciclo */ }
    };
    relogio = setInterval(atualizar, 30000);
    document.addEventListener('visibilitychange', atualizar);
    limparRelogio = () => document.removeEventListener('visibilitychange', atualizar);
  }
  return { motoristaId: dados.motoristaId || null };
}
export async function recarregar() {
  if (!temServidor || !modo || sync.temPendencia()) return;
  substituir(await carga(modo));
}
export function encerrarServidor(manter = false) {
  clearInterval(relogio); limparRelogio?.(); relogio = null; limparRelogio = null;
  if (!manter) geracao += 1;
  if (!manter) { modo = null; sync.desligar(); state = vazio(); subs.forEach((f) => f()); }
}
const emServidor = () => temServidor;

/* ----- histórico arquivado: busca o período antigo quando uma tela precisa dele (ver arquivo.js) ----- */
export const TUDO = '2000-01-01';
let busca = { buscando: false, erro: false, desde: '' }, emBusca = null;
const subsBusca = new Set(), mudarBusca = (b) => { busca = b; subsBusca.forEach((f) => f()); };
export const useBusca = () => useSyncExternalStore((f) => { subsBusca.add(f); return () => subsBusca.delete(f); }, () => busca);
const falta = (desde) => temServidor && !!state.arquivadoAte && !!desde && desde >= TUDO && desde <= state.arquivadoAte;
export async function buscarHistorico(desde) {
  while (emBusca) await emBusca;
  if (!falta(desde)) return true;
  mudarBusca({ buscando: true, erro: false, desde });
  emBusca = (async () => {
    try {
      const r = await sync.abrirHistorico(desde, (de) => state.romaneios.some((x) => x.data <= de));
      if (r) { const tem = new Set(state.paradas.map((p) => p.id)); state = { ...state, paradas: [...r.novas.filter((p) => !tem.has(p.id)), ...state.paradas], arquivadoAte: r.corte }; subs.forEach((f) => f()); }
      mudarBusca({ buscando: false, erro: false, desde: '' }); return true;
    } catch { mudarBusca({ buscando: false, erro: true, desde }); return false; }
  })();
  try { return await emBusca; } finally { emBusca = null; }
}
/* A tela diz desde que dia precisa dos dados; se estiver arquivado, busca. */
export function useHistorico(desde) {
  const S = useStore(), f = falta(desde);
  useEffect(() => { if (f) buscarHistorico(desde); }, [f, desde, S.arquivadoAte]);
}
/* Só o dono, ao abrir: marca o que já pode ser arquivado (vale da próxima abertura em diante; nada sai da tela agora). */
function marcarArquivo() {
  const antes = state.ajustes.arquivo?.ate || '', { ate } = avaliarArquivo(state), em = sync.marcaArquivo();
  if (em && (ate !== antes || (ate && state.arquivadoAte < ate))) act.ajustes({ arquivo: ate ? { ate, em } : null });
}
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);

/* ----- parceira escolhida no topo ('' = todas). Vale para todas as telas e fica lembrada neste navegador. ----- */
const K_PARC = 'casol_parceira';
let parceira = (() => { try { return localStorage.getItem(K_PARC) || ''; } catch { return ''; } })();
const subsParc = new Set();
export function definirParceira(id) { parceira = id || ''; try { localStorage.setItem(K_PARC, parceira); } catch { /* sem storage */ } subsParc.forEach((f) => f()); }
/* Devolve { G: tudo, S: só a parceira escolhida (ou tudo), emp: id ou '', todas, Ss: as parceiras na tela, uma a uma, cada qual com a sua regra }. */
export function useParceira() {
  const G = useStore();
  const esc = useSyncExternalStore((f) => { subsParc.add(f); return () => subsParc.delete(f); }, () => parceira);
  const valida = G.empresas.some((e) => e.id === esc) ? esc : '';
  const emp = valida || (G.empresas.length === 1 ? G.empresas[0].id : ''), S = escopo(G, emp), todas = !emp && G.empresas.length > 1;
  return { G, emp, S, todas, Ss: todas ? escopos(G) : [S] };
}

/* nome da parceira na descrição do caixa (só quando há mais de uma) */
const sufixo = (id) => { const e = getState().empresas; return e.length > 1 ? ` · ${e.find((x) => x.id === id)?.nome || ''}` : ''; };

export const act = {
  /* Com dados reais, estas duas apagariam/sobrescreveriam a nuvem: ficam travadas. */
  limpar: () => { if (emServidor()) throw new Error('Bloqueado: com dados reais não é possível apagar tudo.'); setState(() => vazio()); },
  async carregarDemo() { if (emServidor()) throw new Error('Bloqueado: os dados fictícios sobrescreveriam os dados reais.'); const { gerarDemo } = await import('./seed.js'); setState(() => gerarDemo()); },
  add: (col, item) => { const id = uid(); setState((s) => ({ ...s, [col]: [...s[col], { id, ...item }] })); return id; },
  upd: (col, id, patch) => setState((s) => ({ ...s, [col]: s[col].map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
  del: (col, id) => setState((s) => ({ ...s, [col]: s[col].filter((x) => x.id !== id) })),
  ajustes: (patch) => setState((s) => ({ ...s, ajustes: { ...s.ajustes, ...patch } })),

  /* Da segunda parceira em diante tudo é separado: valor por pacote próprio e desconto por meta desligado até o dono ligar. */
  novaEmpresa: (d) => act.add('empresas', getState().empresas.length ? { ...d, separada: true, descontoMeta: false } : d),
  valorMotorista: (id, empresaId, valor) => {
    const s = getState(), m = s.motoristas.find((x) => x.id === id);
    if (empresaId === principalId(s) && m.valores?.[empresaId] == null) act.upd('motoristas', id, { valor }); else act.upd('motoristas', id, { valores: { ...m.valores, [empresaId]: valor } });
  },

  baixar: (id, status, gps) => {
    act.upd('paradas', id, { status, baixaEm: new Date().toISOString(), gps: gps || null });
    if (temServidor && modo === 'motorista') sync.rpc('motorista_baixar', { p_parada: id, p_status: status, p_lat: gps?.lat ?? null, p_lng: gps?.lng ?? null }).then(() => sync.marcarBaseMotorista()).catch((e) => falhaMotorista(e));
  },
  desfazer: (id) => {
    act.upd('paradas', id, { status: 'pendente', baixaEm: null, gps: null });
    if (temServidor && modo === 'motorista') sync.rpc('motorista_desfazer', { p_parada: id }).then(() => sync.marcarBaseMotorista()).catch((e) => falhaMotorista(e));
  },

  /* Importa o relatório: cria o romaneio só se houver pacotes novos e atualiza as paradas que já existiam
     (atribui motorista que faltava e dá baixa no que a plataforma já mostra como entregue). */
  importar: ({ empresaId, data, arquivo, paradas, atualizacoes = [] }) => setState((s) => {
    let ps = s.paradas, romaneios = s.romaneios;
    // o dia da rota é o dia em que o pacote foi carregado: cada dia usa um romaneio (o que já existe, ou um novo desta importação)
    const dataDe = new Map(s.romaneios.map((r) => [r.id, r.data]));
    const romExistente = new Map();
    for (const r of s.romaneios) if (r.empresaId === empresaId && !romExistente.has(r.data)) romExistente.set(r.data, r.id);
    const novosRom = new Map();
    const romPara = (dia, soNovo) => {
      if (!soNovo && romExistente.has(dia)) return romExistente.get(dia);
      let id = novosRom.get(dia);
      if (!id) { id = uid(); novosRom.set(dia, id); romaneios = [...romaneios, { id, empresaId, data: dia, arquivo, finalizado: false }]; }
      return id;
    };
    // endereço que faltava (uma planilha sem endereço foi importada antes): completa de uma vez só
    const enderecos = new Map(atualizacoes.filter((o) => o.tipo === 'endereco').map((o) => [o.paradaId, o.dados]));
    if (enderecos.size) ps = ps.map((x) => (enderecos.has(x.id) ? { ...x, ...enderecos.get(x.id) } : x));
    for (const op of atualizacoes) {
      if (op.tipo !== 'reparticionar') continue;
      const p = ps.find((x) => x.id === op.paradaId); if (!p) continue;
      const gs = op.grupos, keeper = gs.reduce((a, g) => (g.codigos.length > a.codigos.length ? g : a), gs[0]);   // o maior grupo continua sendo a parada original
      const estado = (g) => ({ pacotes: g.codigos, motoristaId: g.motoristaId, status: g.status, baixaEm: g.baixaEm, ...(g.carregadoEm ? { carregadoEm: g.carregadoEm } : {}), ...(g.saiuEm ? { saiuEm: g.saiuEm } : {}), romaneioId: g.dia && g.dia !== dataDe.get(p.romaneioId) ? romPara(g.dia, false) : p.romaneioId });
      const novos = gs.filter((g) => g !== keeper).map((g) => ({ ...p, id: uid(), ...estado(g) }));
      ps = [...ps.map((x) => (x.id === p.id ? { ...x, ...estado(keeper) } : x)), ...novos];
    }
    if (!paradas.length) return { ...s, romaneios, paradas: ps };
    const novas = paradas.map(({ dia, ...p }) => ({ id: uid(), romaneioId: romPara(dia || data, true), status: 'pendente', baixaEm: null, ...p }));
    return { ...s, romaneios, paradas: [...ps, ...novas] };
  }),
  excluirRomaneio: (id) => setState((s) => ({ ...s, romaneios: s.romaneios.filter((r) => r.id !== id), paradas: s.paradas.filter((p) => p.romaneioId !== id) })),
  distribuir: (cidade, motoristaId, empresaId = '') => setState((s) => { const roms = new Set(s.romaneios.filter((r) => !empresaId || r.empresaId === empresaId).map((r) => r.id)); return {
    ...s, paradas: s.paradas.map((p) => (!p.motoristaId && roms.has(p.romaneioId) && (p.cidade || 'Sem cidade') === cidade && p.status === 'pendente' ? { ...p, motoristaId } : p)),
  }; }),

  /* acerto quinzenal: cria o registro na primeira alteração */
  acertoGarantir: (motoristaId, q, empresaId) => {
    const s = getState();
    const ex = s.acertos.find((a) => a.motoristaId === motoristaId && a.ini === q.ini && donaDoAcerto(s, a) === empresaId);
    if (ex) return ex.id;
    return act.add('acertos', { empresaId, motoristaId, ini: q.ini, fim: q.fim, descontos: [], aprovadoEm: null, lancId: null });
  },
  descontoAdd: (motoristaId, q, desc, valor, empresaId) => {
    const id = act.acertoGarantir(motoristaId, q, empresaId);
    setState((s) => ({ ...s, acertos: s.acertos.map((a) => (a.id === id ? { ...a, descontos: [...a.descontos, { id: uid(), desc, valor }] } : a)) }));
  },
  descontoDel: (acertoId, dId) => setState((s) => ({ ...s, acertos: s.acertos.map((a) => (a.id === acertoId ? { ...a, descontos: a.descontos.filter((d) => d.id !== dId) } : a)) })),
  /* Aprova uma ou várias partes de uma vez: numa mudança só, para o acerto e a saída do caixa serem gravados juntos. */
  aprovarPartes: (partes, hojeISO) => setState((s) => {
    const acertos = [...s.acertos], lancamentos = [...s.lancamentos], em = new Date().toISOString();
    for (const { motorista: m, emp, q, pacotes, bruto, descAtraso, totalDesc, liquido } of partes) {
      const i = acertos.findIndex((a) => a.motoristaId === m.id && a.ini === q.ini && (donaDoAcerto(s, a) || '') === (emp || ''));
      if (acertos[i]?.aprovadoEm || liquido <= 0) continue;                // já pago (ou nada a pagar): nunca lança de novo
      const lancId = uid();
      lancamentos.push({ id: lancId, data: hojeISO, tipo: 'saida', categoria: 'Comissão de motorista', pago: true, venc: hojeISO, origem: 'comissao',
        descricao: `Acerto ${m.nome}${sufixo(emp)} · ${q.ini.slice(8)}/${q.ini.slice(5, 7)} a ${q.fim.slice(8)}/${q.fim.slice(5, 7)}`, valor: liquido });
      const pago = { aprovadoEm: em, lancId, snap: { pacotes, bruto, descAtraso, totalDesc, liquido } };   // snap: valores no momento do pagamento (não mudam se a regra mudar depois)
      if (i >= 0) acertos[i] = { ...acertos[i], ...pago };
      else acertos.push({ id: uid(), empresaId: emp, motoristaId: m.id, ini: q.ini, fim: q.fim, descontos: [], ...pago });
    }
    return { ...s, acertos, lancamentos };
  }),
  /* Dias sem desconto por atraso (feriado, exceção). Ficam junto da regra de atraso, em Ajustes. */
  isentarDia: (data, motoristaId, motivo) => {
    const r = getState().ajustes.reducaoAtraso || {};
    act.ajustes({ reducaoAtraso: { ...r, isencoes: [...(r.isencoes || []), { id: uid(), data, motoristaId: motoristaId || null, motivo: String(motivo || '').trim().slice(0, 80) }] } });
  },
  removerIsencao: (id) => {
    const r = getState().ajustes.reducaoAtraso || {};
    act.ajustes({ reducaoAtraso: { ...r, isencoes: (r.isencoes || []).filter((i) => i.id !== id) } });
  },
  /* Pacotes entregues depois da aprovação: lança só a diferença no caixa e atualiza os valores do acerto. */
  complementar: (acertoId, nome, q, valor, vivo, hojeISO) => {
    const reg = getState().acertos.find((x) => x.id === acertoId);
    if (!reg?.snap || !(valor > 0)) return;
    const lancId = act.add('lancamentos', {
      data: hojeISO, tipo: 'saida', categoria: 'Comissão de motorista', pago: true, venc: hojeISO, origem: 'comissao',
      descricao: `Complemento ${nome}${sufixo(donaDoAcerto(getState(), reg))} · ${q.ini.slice(8)}/${q.ini.slice(5, 7)} a ${q.fim.slice(8)}/${q.fim.slice(5, 7)}`, valor,
    });
    act.upd('acertos', acertoId, {
      snap: { pacotes: vivo.pacotes, bruto: vivo.bruto, descAtraso: vivo.descAtraso, totalDesc: vivo.totalDesc, liquido: reg.snap.liquido + valor },
      complementos: [...(reg.complementos || []), { lancId, valor, em: new Date().toISOString() }],
    });
  },
  desaprovar: (acertoId) => {
    const a = getState().acertos.find((x) => x.id === acertoId);
    if (a?.lancId) act.del('lancamentos', a.lancId);
    for (const c of a?.complementos || []) act.del('lancamentos', c.lancId);
    act.upd('acertos', acertoId, { aprovadoEm: null, lancId: null, snap: null, complementos: [] });
  },
};

/* A baixa do motorista não foi aceita pelo servidor: avisa e recarrega o que está de fato salvo. */
async function falhaMotorista(e) {
  sync.falhou(e.message || 'Não foi possível salvar a baixa');
  try { substituir(await sync.carregarMotorista()); } catch { /* sem rede: mantém o que está na tela */ }
}
