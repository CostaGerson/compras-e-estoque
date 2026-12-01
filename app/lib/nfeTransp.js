// v1245 — transportadoras para a NF-e (FinConfig "NFE|TRANSPORTADORAS") e espécies de volume
import { prisma } from "@/lib/prisma";

export const ESPECIES = ["CAIXA", "FARDO", "ROLO", "SACO", "PACOTE", "VOLUME"];
const CHAVE = "NFE|TRANSPORTADORAS";
// Braspress: dados da matriz (Receita). Troque pela filial que atende BH quando tiver o CNPJ/IE dela.
const PADRAO = [{ id: "braspress", nome: "BRASPRESS TRANSPORTES URGENTES LTDA", cnpj: "48740351000165", ie: "",
  endereco: "RODOVIA PRESIDENTE DUTRA, KM 222,5, S/N - CUMBICA", municipio: "GUARULHOS", uf: "SP" }];
const so = (s) => String(s || "").replace(/\D/g, "");
const up = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

export async function transportadoras() {
  const c = await prisma.finConfig.findUnique({ where: { chave: CHAVE } }).catch(() => null);
  if (!c?.valor) return PADRAO;
  try { const l = JSON.parse(c.valor); return Array.isArray(l) ? l : PADRAO; } catch { return PADRAO; }
}
export async function salvarTransportadoras(lista) {
  const l = (Array.isArray(lista) ? lista : []).map((t, i) => ({ id: t.id || `t${Date.now()}${i}`, nome: up(t.nome).slice(0, 60), cnpj: so(t.cnpj), ie: so(t.ie),
    endereco: up(t.endereco).slice(0, 60), municipio: up(t.municipio).slice(0, 60), uf: up(t.uf).slice(0, 2) })).filter((t) => t.nome);
  for (const t of l) if (t.cnpj && ![11, 14].includes(t.cnpj.length)) return { error: `${t.nome}: CNPJ/CPF inválido.` };
  await prisma.finConfig.upsert({ where: { chave: CHAVE }, create: { chave: CHAVE, valor: JSON.stringify(l) }, update: { valor: JSON.stringify(l) } });
  return { ok: true, transportadoras: l };
}
