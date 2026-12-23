/* aplica o tema salvo antes da primeira pintura (evita piscar). Fica em arquivo próprio para a CSP não precisar de 'unsafe-inline' em scripts. */
try {
  var t = localStorage.getItem('casol_tema');
  if (t === 'claro' || t === 'escuro') document.documentElement.setAttribute('data-theme', t);
} catch (e) {}

/* Publicação em andamento: se um arquivo do sistema ainda não chegou ao servidor, espera e recarrega sozinho (até 8 vezes, cerca de 1 minuto e meio).
   Vale só para a abertura; depois de aberto, quem cuida é ErroTela.jsx. */
(function () {
  var K = 'casol_espera', falhou = false, aberto = false;
  function ler() { try { return Number(sessionStorage.getItem(K)) || 0; } catch (e) { return 99; } }   // sem armazenamento não dá para contar: não entra em laço
  function gravar(n) { try { if (n) sessionStorage.setItem(K, String(n)); else sessionStorage.removeItem(K); } catch (e) {} }
  function aviso(texto) {
    var r = document.getElementById('root'); if (!r) return;
    var p = document.createElement('p'); p.setAttribute('role', 'status'); p.style.cssText = 'padding:40vh 24px 0;text-align:center;font:600 16px system-ui,sans-serif'; p.textContent = texto;
    r.replaceChildren(p);
  }
  window.addEventListener('error', function (e) {
    var el = e.target, url = el && (el.src || el.href);
    if (aberto || falhou || !url || String(url).indexOf(location.origin + '/app/') !== 0) return;
    falhou = true;
    var n = ler();
    if (n >= 8) { gravar(0); setTimeout(function () { aviso('Não foi possível abrir o sistema agora. Confira a internet e recarregue a página.'); }, 50); return; }
    gravar(n + 1);
    setTimeout(function () { aviso('Atualizando o sistema…'); }, 50);
    setTimeout(function () { location.reload(); }, 2000 + n * 2500);
  }, true);
  window.addEventListener('load', function () { aberto = true; if (!falhou) gravar(0); });
})();
