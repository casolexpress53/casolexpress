/*
  Cloudflare Worker que atende só os arquivos do sistema (/app/* e o endereço antigo /assets/*); o resto é servido direto.
  Por quê: durante uma publicação, por alguns segundos, um arquivo novo pode ainda não existir no servidor que respondeu.
  Sem isto o Cloudflare devolvia a página inicial no lugar dele, com cache de 1 ano, e a tela quebrava naquele navegador até limpar os dados.
  Agora responde "não encontrado" sem cache, e public/tema-init.js tenta de novo sozinho.
*/
export default {
  async fetch(pedido, env) {
    const r = await env.ASSETS.fetch(pedido);
    if (r.status < 400 && !/text\/html/i.test(r.headers.get('content-type') || '')) return r;
    return new Response('Arquivo não encontrado nesta versão.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  },
};
