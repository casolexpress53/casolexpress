import { useEffect, useState } from 'react';
import { num } from '../lib.js';
import { scriptBackup } from '../backup-script.js';
import { rpc } from '../sync.js';
import { Icon } from '../ui.jsx';

const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/* Situação da cópia diária no Drive e o passo a passo para ligar. Só o dono vê. */
export default function BackupDrive() {
  const [sit, setSit] = useState(null);
  const [erro, setErro] = useState('');
  const [script, setScript] = useState('');
  const [copiou, setCopiou] = useState(false);
  const [gerando, setGerando] = useState(false);
  const ver = () => rpc('backup_situacao').then((s) => { setSit(s || {}); setErro(''); }).catch(() => setErro('Não consegui consultar a situação do backup agora.'));
  useEffect(() => { ver(); }, []);
  const gerar = async () => {
    if (sit?.gerado_em && !window.confirm('Gerar um novo código desliga o backup atual até o novo script ser colado no Google. Continuar?')) return;
    setGerando(true); setCopiou(false);
    try { setScript(scriptBackup(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, await rpc('backup_gerar_codigo'))); ver(); } catch { setErro('Não consegui gerar o código. Tente de novo.'); }
    setGerando(false);
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(script); setCopiou(true); } catch { setErro('O navegador não deixou copiar. Selecione o texto e copie.'); } };
  const horas = sit?.ultimo_em ? (Date.now() - new Date(sit.ultimo_em)) / 36e5 : null;
  const estado = !sit ? null : horas == null ? ['bad', sit.gerado_em ? 'Falta concluir a primeira cópia' : 'Desligado'] : horas > 36 ? ['bad', 'Atrasado'] : ['ok', 'Em dia'];
  return (
    <div style={{ marginTop: 22 }}>
      <h3 className="alvo">Backup diário no Google Drive</h3>
      {estado && <p style={{ margin: '8px 0' }}><span className={`tag ${estado[0]}`}>{estado[1]}</span>{sit.ultimo_em && <span className="small"> Última cópia: {quando(sit.ultimo_em)} · {num(Object.values(sit.ultimo?.linhas || {}).reduce((t, n) => t + n, 0))} registros</span>}</p>}
      {erro && <p className="small down" role="alert">{erro}</p>}
      <p className="small muted">Toda madrugada, a conta Google da empresa guarda uma cópia completa dos dados na pasta “Casol Express · Backup”. Ficam as últimas 30, mais a primeira de cada mês. Os arquivos das notas fiscais enviadas pelos motoristas não entram, só o registro delas.</p>
      {!script ? <button className="btn" style={{ marginTop: 10 }} disabled={gerando || !sit} onClick={gerar}>{sit?.gerado_em ? 'Gerar novo script' : 'Ligar o backup no Drive'}</button> : (
        <div style={{ marginTop: 12 }}>
          <ol className="small" style={{ paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>Copie o script abaixo. Ele aparece só agora, e dá acesso de leitura aos dados: não envie a ninguém.</li>
            <li>Entre em <a href="https://script.google.com/create" target="_blank" rel="noreferrer">script.google.com</a> com a conta Google <b>da empresa</b>, apague o que estiver lá e cole.</li>
            <li>Salve, escolha a função <b>instalar</b> no topo e clique em <b>Executar</b>.</li>
            <li>O Google pede autorização. Como o script é de vocês, ele avisa que o app não foi verificado: toque em Avançado e continue.</li>
            <li>Espere terminar e volte aqui: a situação muda para “Em dia”.</li>
          </ol>
          <textarea className="inp" readOnly value={script} rows={6} style={{ width: '100%', marginTop: 10, fontFamily: 'monospace', fontSize: 12 }} aria-label="Script do backup" onFocus={(e) => e.target.select()} />
          <div className="row" style={{ marginTop: 10 }}><button className="btn ac" onClick={copiar}><Icon n="check" size={16} /> {copiou ? 'Copiado' : 'Copiar script'}</button><button className="btn" onClick={ver}>Conferir situação</button></div>
        </div>
      )}
    </div>
  );
}
