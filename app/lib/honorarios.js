// v1738 — boletos de honorários da contabilidade (portal Onvio › Financeiro › Boleto) → conta recorrente CONTABILIDADE do mês do vencimento.
//   valor, vencimento, linha digitável e PDF; valor do texto conferido com a linha digitável; beneficiário tem de ser a contabilidade.
import { prisma } from "@/lib/prisma";
import { hashB64, jaImportados } from "@/lib/finHash";

export const INICIO_BOLETOS = "2026-11-01";
const CNPJ_CONTAB = "11275750000192";   // DGC ORGANIZACAO CONTABIL (Decta)
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (s) => r2(Number(String(s).replace(/\./g, "").replace(",", ".")));
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const MARCA = "HONORÁRIOS: ";
const trocar = (atual, txt) => [txt ? `${MARCA}${txt}`.slice(0, 800) : null, ...String(atual || "").split(" ‖ ").filter((x) => x && !x.startsWith(MARCA))].filter(Boolean).join(" ‖ ") || null;

export const ehBoletoHonorarios = (d) => /^FINANCEIRO\/BOLETO/i.test(d.path || "") && /HONOR/i.test(d.nome || "");

export function lerBoletoHonorarios(L) {
  const t = (L || []).join("\n");
  const m = t.match(/(\d{5})\.?(\d{5})\s+(\d{5})\.?(\d{6})\s+(\d{5})\.?(\d{6})\s+(\d)\s+(\d{4})(\d{10})/);
  if (!m) return null;
  // fator de vencimento: 1000 = 22/02/2025 (contagem reiniciada pela Febraban)
  const vencimento = iso(Date.UTC(2025, 1, 22) + (Number(m[8]) - 1000) * 86400000), valor = Number(m[9]) / 100;
  const itens = [];
  for (const l of L) { const i = l.match(/^\s*\d{1,3}\s+([A-ZÀ-Ü][A-ZÀ-Ü .\/-]+?)\s+([\d.]+,\d{2})(?:\s|$)/); if (i) itens.push({ descricao: i[1].trim(), valor: num(i[2]) }); }
  const doc = t.match(/\b0{3,}(\d{3,8})\b/);
  const dig = t.replace(/[.\/-]/g, "");
  const venc2 = t.includes(vencimento.split("-").reverse().join("/")), val2 = t.includes(brl(valor));
  const ok = dig.includes(CNPJ_CONTAB) && venc2 && val2;
  return { vencimento, valor, linha: m[0].replace(/\s+/g, " "), numero: doc?.[1] || null, itens, ok,
    motivo: ok ? null : !dig.includes(CNPJ_CONTAB) ? "beneficiário diferente da contabilidade (CNPJ 11.275.750/0001-92) — não pague sem conferir" : "valor ou vencimento do texto diferente da linha digitável" };
}

export async function aplicarBoletoHonorarios({ nome, buf, boleto: b }, quem) {
  const rec = await prisma.finRecorrencia.findFirst({ where: { chaveOrigem: "MATRIZ|administracao|i52" } }) || await prisma.finRecorrencia.findFirst({ where: { tipo: "PAGAR", ativo: true, titulo: "CONTABILIDADE" } });
  const comp = b.vencimento.slice(0, 7);
  const t = rec && await prisma.finTitulo.findFirst({ where: { recorrenciaId: rec.id, competencia: comp } });
  if (!t || t.status === "CANCELADO") return { situacao: "CONFERIR", total: b.valor, critica: `sem a conta CONTABILIDADE de ${comp.split("-").reverse().join("/")}` };
  const antes = r2(t.valor), vAnt = iso(t.vencimento), prev = r2(rec.valor), hash = hashB64(buf.toString("base64"));
  const det = b.itens.length > 1 ? ` (${b.itens.map((i) => `${i.descricao} R$ ${brl(i.valor)}`).join(" + ")})` : "";
  let critica = null, situacao, data = {};
  if (!b.ok) { situacao = "CONFERIR"; critica = b.motivo; }
  else if (t.status === "ABERTO") {
    const igual = Math.abs(antes - b.valor) < 0.01 && vAnt === b.vencimento;
    situacao = igual ? "CONFERE" : "CORRIGIDA";
    // v1739 — a taxa de encerramento (honorário em dobro no boleto de janeiro) é combinada: compara só o restante
    const encerra = comp.endsWith("-01") ? b.itens.filter((i) => /ENCERRAMENTO/i.test(i.descricao)).reduce((a, i) => a + i.valor, 0) : 0;
    if (prev > 0 && encerra <= prev * 1.1 && Math.abs(b.valor - encerra - prev) / prev <= 0.05) critica = null;
    else if (prev > 0 && Math.abs(b.valor - prev) / prev > 0.05) critica = `boleto R$ ${brl(b.valor)} × previsto R$ ${brl(prev)}${det}`;
    const em = new Date().toISOString(), alt = Array.isArray(t.alteracoes) ? [...t.alteracoes] : [];
    if (Math.abs(antes - b.valor) >= 0.01) alt.push({ campo: "valor", texto: `Valor alterado de R$ ${brl(antes)} para R$ ${brl(b.valor)} pelo boleto da contabilidade`, em, por: quem, manual: false });
    if (vAnt !== b.vencimento) alt.push({ campo: "vencimento", texto: `Vencimento alterado de ${vAnt.split("-").reverse().join("/")} para ${b.vencimento.split("-").reverse().join("/")} pelo boleto da contabilidade`, em, por: quem, manual: false });
    data = { valor: b.valor, vencimento: new Date(`${b.vencimento}T00:00:00Z`), previsao: false, valorConfirmado: true, pontual: true, formaPagamento: "BOLETO", numeroDoc: b.numero || t.numeroDoc, alteracoes: alt, atualizadoPorNome: quem,
      observacao: `${String(t.observacao || "").replace(/ ?· ?BOLETO DA CONTABILIDADE.*$/s, "")} · BOLETO DA CONTABILIDADE (PORTAL ONVIO) Nº ${b.numero || "?"}${det} · ${b.linha}`.replace(/^ · /, "").slice(0, 900) };
  } else if (t.status === "PAGO") {
    const pago = r2(t.valorPago ?? t.valor); situacao = Math.abs(pago - b.valor) < 0.01 ? "PAGA_CONFERE" : "PAGA_DIFERENTE";
    if (situacao === "PAGA_DIFERENTE") critica = `paga por R$ ${brl(pago)} e o boleto é de R$ ${brl(b.valor)}`;
  } else situacao = t.status;
  if (Object.keys(data).length || critica) await prisma.finTitulo.update({ where: { id: t.id }, data: { ...data, critica: trocar(t.critica, critica) } });
  if (!(await jaImportados([hash]))[hash]) await prisma.finTituloAnexo.create({ data: { tituloId: t.id, nome, mime: "application/pdf", tamanho: buf.length, conteudo: buf.toString("base64"), hash, criadoPorNome: quem } });
  return { situacao, tituloId: t.id, titulo: `${t.titulo} ${comp.split("-").reverse().join("/")}`, total: b.valor, antes, critica };
}
