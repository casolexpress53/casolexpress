/* Script que roda na conta Google da Casol (script.google.com) e guarda uma cópia do sistema por dia no Drive dela.
   Fica aqui para o app montar o texto já com o endereço e o código. */
export const scriptBackup = (url, chave, codigo) => `// Casol Express · cópia diária do sistema no Google Drive
// NÃO compartilhe este projeto: o código abaixo permite ler os dados do sistema.
const URL_API = '${url}';
const CHAVE = '${chave}';
const CODIGO = '${codigo}';
const PASTA = 'Casol Express · Backup';
const DIAS = 30;   // cópias diárias guardadas (a primeira de cada mês fica para sempre)
const TABELAS = ['perfis', 'empresas', 'motoristas', 'romaneios', 'paradas', 'lancamentos', 'acertos', 'veiculos', 'ajustes', 'colaboradores', 'pontos', 'pedidos_ponto', 'notas_fiscais'];

// Rode esta função UMA vez: faz a primeira cópia e agenda as próximas para toda madrugada.
function instalar() {
  ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'fazerBackup'; }).forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('fazerBackup').timeBased().everyDays(1).atHour(3).inTimezone('America/Sao_Paulo').create();
  fazerBackup();
}

function chamar(funcao, dados) {
  for (let i = 1; ; i++) {
    const r = UrlFetchApp.fetch(URL_API + '/rest/v1/rpc/' + funcao, { method: 'post', contentType: 'application/json', headers: { apikey: CHAVE }, payload: JSON.stringify(Object.assign({ p_codigo: CODIGO }, dados || {})), muteHttpExceptions: true });
    if (r.getResponseCode() < 300) return r.getContentText();
    if (i === 3 || r.getResponseCode() < 500) throw new Error('Backup falhou em ' + funcao + ': ' + r.getContentText().slice(0, 200));
    Utilities.sleep(4000 * i);
  }
}

function fazerBackup() {
  const dia = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  const achadas = DriveApp.getFoldersByName(PASTA), raiz = achadas.hasNext() ? achadas.next() : DriveApp.createFolder(PASTA);
  const pasta = raiz.createFolder(dia + ' (incompleto)');
  const antes = JSON.parse(chamar('backup_contagem')), copiadas = {};
  let bytes = 0;
  TABELAS.forEach(function (t) {
    copiadas[t] = 0;
    let depois = 0, parte = 1;
    while (depois !== null) {
      const p = JSON.parse(chamar('backup_pagina', { p_tabela: t, p_depois: depois }));
      const zip = Utilities.gzip(Utilities.newBlob(JSON.stringify(p.linhas), 'application/json'), t + '-' + ('00' + parte).slice(-3) + '.json.gz');
      bytes += zip.getBytes().length;
      pasta.createFile(zip);
      copiadas[t] += p.linhas.length; depois = p.proximo; parte++;
    }
  });
  const depoisDe = JSON.parse(chamar('backup_contagem'));
  TABELAS.forEach(function (t) { if (copiadas[t] < Math.min(antes[t], depoisDe[t])) throw new Error('Cópia incompleta em ' + t + ': ' + copiadas[t] + ' de ' + antes[t]); });
  pasta.createFile('manifesto.json', JSON.stringify({ em: new Date().toISOString(), linhas: copiadas }), 'application/json');
  // só agora a cópia vale: troca a do mesmo dia (se houver) e apaga as antigas
  const mesmas = raiz.getFoldersByName(dia); while (mesmas.hasNext()) mesmas.next().setTrashed(true);
  pasta.setName(dia);
  limparAntigas(raiz, pasta.getId());
  chamar('backup_concluir', { p_resumo: { linhas: copiadas, bytes: bytes } });
}

function limparAntigas(raiz, atual) {
  const limite = Utilities.formatDate(new Date(Date.now() - DIAS * 864e5), 'America/Sao_Paulo', 'yyyy-MM-dd');
  const lista = [], it = raiz.getFolders();
  while (it.hasNext()) lista.push(it.next());
  const mensal = {};
  lista.map(function (p) { return p.getName(); }).filter(function (n) { return /^\\d{4}-\\d{2}-\\d{2}$/.test(n); }).sort().forEach(function (n) { if (!mensal[n.slice(0, 7)]) mensal[n.slice(0, 7)] = n; });
  lista.forEach(function (p) {
    const n = p.getName();
    if (p.getId() === atual) return;
    if (/^\\d{4}-\\d{2}-\\d{2} \\(incompleto\\)$/.test(n)) p.setTrashed(true);
    else if (/^\\d{4}-\\d{2}-\\d{2}$/.test(n) && n < limite && mensal[n.slice(0, 7)] !== n) p.setTrashed(true);
  });
}
`;
