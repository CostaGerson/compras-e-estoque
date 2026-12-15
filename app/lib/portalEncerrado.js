// v1644 — portal de cliente com parceria encerrada: modo consulta até o fim do prazo e, depois, sai da Gestão › S
//   Loja Way (cliente 91): parceria encerrada em 15/12/2026 (NF de encerramento emitida pela Meridian); consulta até 31/12/2026.
export const ENCERRADOS = [{ clienteId: 91, nome: "LOJA WAY", desde: "2026-12-15", ate: "2026-12-31" }];
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const dBR = (s) => s.split("-").reverse().join("/");

export function encerramentoDe(clienteId) {
  const e = ENCERRADOS.find((x) => x.clienteId === Number(clienteId));
  if (!e) return null;
  const fora = hojeSP() > e.ate;
  return { ...e, fora, consulta: !fora, texto: `Parceria encerrada em ${dBR(e.desde)}: portal em modo consulta até ${dBR(e.ate)}.` };
}
export const clienteEncerrado = (clienteId) => !!encerramentoDe(clienteId);
export const respostaConsulta = (clienteId) => Response.json({ error: `${encerramentoDe(clienteId).texto} Nenhuma alteração é permitida.` }, { status: 403 });
