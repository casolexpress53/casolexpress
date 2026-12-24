/* Opções de motorista para distribuir ou trocar: primeiro os da operação escolhida no topo; os das outras ficam num grupo à parte. */
export default function OpcoesMotorista({ G, S, atual = '' }) {
  const daqui = new Set(S.motoristas.map((m) => m.id)), op = (m) => <option key={m.id} value={m.id}>{m.nome}</option>;
  const l = G.motoristas.filter((m) => m.ativo !== false || m.id === atual), outros = l.filter((m) => !daqui.has(m.id));
  return <>{l.filter((m) => daqui.has(m.id)).map(op)}{outros.length > 0 && <optgroup label="De outra operação">{outros.map(op)}</optgroup>}</>;
}
