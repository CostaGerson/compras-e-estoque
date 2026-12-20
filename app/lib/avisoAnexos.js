// v1713 — anexos do aviso do desenvolvedor: guardados uma vez só por envio (Mensagem.anexoLote), não por destinatário
import { prisma } from "@/lib/prisma";

export const LIMITE_ANEXO = 10 * 1024 * 1024, MAX_ANEXOS = 10;
const tam = (b64) => Buffer.byteLength(b64, "base64");

// valida o que veio da tela → { arqs } ou { error }
export function prepararAnexos(anexos) {
  const arqs = (Array.isArray(anexos) ? anexos : []).filter((a) => a?.conteudo && a?.nome)
    .map((a) => ({ nome: String(a.nome).slice(0, 200), mime: a.mime ? String(a.mime).slice(0, 120) : null, conteudo: String(a.conteudo), tamanho: tam(String(a.conteudo)) }));
  if (arqs.length > MAX_ANEXOS) return { error: `No máximo ${MAX_ANEXOS} anexos por aviso.` };
  const grande = arqs.find((a) => a.tamanho > LIMITE_ANEXO);
  return grande ? { error: `${grande.nome}: maior que 10 MB.` } : { arqs };
}

// põe m.anexos (sem o conteúdo) nas mensagens que têm lote
export async function ligarAnexos(ms) {
  const lotes = [...new Set(ms.map((m) => m.anexoLote).filter(Boolean))];
  if (!lotes.length) return;
  const l = await prisma.mensagemAnexo.findMany({ where: { lote: { in: lotes } }, select: { id: true, lote: true, nome: true, mime: true, tamanho: true }, orderBy: { id: "asc" } });
  for (const m of ms) if (m.anexoLote) m.anexos = l.filter((a) => a.lote === m.anexoLote);
}

// só abre no navegador o que é seguro (imagem e PDF); o resto baixa
export const abreNoNavegador = (mime) => /^(image\/(png|jpe?g|gif|webp|bmp)|application\/pdf)$/i.test(mime || "");
