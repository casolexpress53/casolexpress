/*
  Transforma uma pasta do backup do Drive em SQL para restaurar.
    node scripts/restaurar-backup.mjs <pasta-da-copia> <pasta-de-saida> [--sem-login]
  Rode os arquivos gerados, em ordem, no banco (psql). Eles só INSEREM: linhas que já existem ficam como estão.
  --sem-login: para um projeto Supabase novo, onde os usuários ainda não existem (deixa os cadastros sem login; recrie os acessos em Ajustes).
*/
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const [pasta, saida, op] = process.argv.slice(2);
if (!pasta || !saida) { console.error('Uso: node scripts/restaurar-backup.mjs <pasta-da-copia> <pasta-de-saida> [--sem-login]'); process.exit(1); }
const semLogin = op === '--sem-login';
const ORDEM = ['perfis', 'empresas', 'motoristas', 'romaneios', 'paradas', 'lancamentos', 'acertos', 'veiculos', 'ajustes', 'colaboradores', 'pontos', 'pedidos_ponto', 'notas_fiscais'];
const COM_SEQ = new Set(['empresas', 'motoristas', 'romaneios', 'paradas', 'lancamentos', 'acertos', 'veiculos']);
const CALCULADAS = { pontos: ['dia'] };          // o banco calcula sozinho
const { linhas: esperado } = JSON.parse(readFileSync(join(pasta, 'manifesto.json'), 'utf8'));
const arquivos = readdirSync(pasta).filter((a) => a.endsWith('.json.gz')).sort();
mkdirSync(saida, { recursive: true });
let n = 0;
for (const t of ORDEM) {
  let total = 0;
  for (const a of arquivos.filter((x) => x.replace(/-\d+\.json\.gz$/, '') === t)) {
    const linhas = JSON.parse(gunzipSync(readFileSync(join(pasta, a))).toString('utf8'));
    total += linhas.length;
    if (!linhas.length || (semLogin && t === 'perfis')) continue;
    if (semLogin) for (const l of linhas) { if ('user_id' in l) l.user_id = null; if ('visto_por' in l) l.visto_por = null; }
    const cols = Object.keys(linhas[0]).filter((c) => !CALCULADAS[t]?.includes(c)).map((c) => `"${c}"`).join(', ');
    const conflito = t === 'ajustes' ? `(id) do update set ${Object.keys(linhas[0]).filter((c) => c !== 'id').map((c) => `"${c}" = excluded."${c}"`).join(', ')}` : 'do nothing';
    const sql = `begin;\nset local session_replication_role = replica;   -- mantém versão e datas originais, sem disparar gatilhos\ninsert into public.${t} (${cols}) overriding system value\nselect ${cols} from jsonb_populate_recordset(null::public.${t}, $casol$${JSON.stringify(linhas)}$casol$::jsonb)\non conflict ${conflito};\n${COM_SEQ.has(t) ? `select setval(pg_get_serial_sequence('public.${t}', 'seq'), (select max(seq) from public.${t}));\n` : ''}commit;\n`;
    writeFileSync(join(saida, `${String(++n).padStart(3, '0')}-${a.replace('.json.gz', '.sql')}`), sql);
  }
  if (total !== (esperado[t] ?? 0)) { console.error(`ATENÇÃO: ${t} tem ${total} linhas, mas o manifesto diz ${esperado[t]}.`); process.exitCode = 1; }
  else console.log(`${t}: ${total}`);
}
console.log(`${n} arquivo(s) em ${saida}`);
