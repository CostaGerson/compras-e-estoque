// v752 — Cronograma PCP: item novo em "Aguardando solicitação" de arte abre uma demanda na
// agenda do Maycon (para ele ir lá e solicitar), no modelo que ele definiu:
// Funcional · projeto Meridian LTDA · setor Gestão · colaborador Maycon · data limite hoje ·
// manhã · padrão · privada. Mesma chave do PCP não duplica.
import { prisma } from "@/lib/prisma";

const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const txt = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const nome = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dUTC = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);

async function maycon() {
  const us = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true, diretoria: true } });
  const ms = us.filter((u) => sem(u.nome).split(" ")[0] === "MAYCON");
  return ms.find((u) => u.diretoria) || ms[0] || null;
}
async function projetoMeridian() {
  const ps = await prisma.tarefaProjeto.findMany({ where: { ativo: true }, select: { id: true, nome: true, natureza: true } });
  const alvo = ps.filter((p) => p.natureza !== "PESSOAL");
  return alvo.find((p) => sem(p.nome) === "MERIDIAN LTDA") || alvo.find((p) => sem(p.nome).startsWith("MERIDIAN")) || null;
}

export function montarDemandaArte(b) {
  const itens = (Array.isArray(b?.itens) ? b.itens : []).map((i) => ({
    pedido: txt(i.pedido), cliente: txt(i.cliente), produto: txt(i.produto), qtd: Number(i.qtd) || 0,
    detalhes: (Array.isArray(i.detalhes) ? i.detalhes : []).map(txt).filter(Boolean),
    tipos: (Array.isArray(i.tipos) ? i.tipos : String(i.tipos || "").split(/[,;]/)).map(txt).filter(Boolean),   // v1432
  })).filter((i) => i.pedido || i.produto);
  const pedidos = [...new Set(itens.map((i) => i.pedido).filter(Boolean))];
  const clientes = [...new Set(itens.map((i) => i.cliente).filter(Boolean))];
  const titulo = `DESENVOLVIMENTO DE ARTE - PEDIDO (${[pedidos.join(", "), clientes.join(" / ")].filter(Boolean).join(" - ")})`.slice(0, 200);
  const dets = [...new Set(itens.flatMap((i) => i.detalhes))];
  const partes = [];
  if (dets.length) partes.push(dets.join("\n"));
  if (itens.length > 1) partes.push(`Itens (${itens.length}):\n` + itens.map((i) => `• ${[i.pedido, i.produto].filter(Boolean).join(" · ")}${i.qtd ? ` · ${i.qtd} pç` : ""}`).join("\n"));
  const tipos = [...new Set(itens.flatMap((i) => i.tipos.map((x) => x.toUpperCase())))];
  if (tipos.length) partes.push(`Personalização: ${tipos.join(", ")}`);   // v1432 — DTF/sublimação: a arte é aprovada pelo Gerson
  if (txt(b?.responsavel)) partes.push(`Responsável pela arte: ${txt(b.responsavel)}`);
  return { itens, titulo, descricao: partes.join("\n\n").slice(0, 8000) || null };
}

// v1433 — DTF/sublimação (aprovada pelo Gerson) e silk/bordado (aprovada pelo Maycon) viram demandas SEPARADAS
const NORT_T = (x) => /\bDTF\b|SUBLIMA/.test(sem(x));
export function separarPorAprovador(b) {
  const itens = Array.isArray(b?.itens) ? b.itens : [];
  const tiposDe = (i) => (Array.isArray(i.tipos) ? i.tipos : String(i.tipos || "").split(/[,;]/)).map(txt).filter(Boolean);
  const temN = itens.some((i) => tiposDe(i).some(NORT_T)), temO = itens.some((i) => tiposDe(i).some((x) => !NORT_T(x)));
  if (!(temN && temO)) return [{ sufixo: "", parte: temN ? "DTF/SUBLIMAÇÃO" : null, b }];
  const so = (f) => itens.map((i) => ({ ...i, tipos: tiposDe(i).filter(f) })).filter((i) => i.tipos.length);
  return [{ sufixo: "", parte: "DTF/SUBLIMAÇÃO", b: { ...b, itens: so(NORT_T) } }, { sufixo: "|SB", parte: "SILK/BORDADO", b: { ...b, itens: so((x) => !NORT_T(x)) } }];
}
export async function criarDemandaArte(b) {
  const chave = txt(b?.chave).slice(0, 76);
  if (!chave) return { ok: false, error: "Falta a chave da solicitação." };
  const ja = await prisma.tarefa.findUnique({ where: { pcpChave: chave } });
  if (ja) return { ok: true, id: ja.id, jaExistia: true };
  const m = await maycon();
  if (!m) return { ok: false, error: "Não achei o usuário Maycon ativo no ERP." };
  const proj = await projetoMeridian();
  const ids = [];
  for (const { sufixo, parte, b: bb } of separarPorAprovador(b)) {
    const d = montarDemandaArte(bb);
    if (!d.itens.length) continue;
    const titulo = parte ? d.titulo.replace(/^DESENVOLVIMENTO DE ARTE/, `DESENVOLVIMENTO DE ARTE (${parte})`).slice(0, 200) : d.titulo;
    const descricao = [d.descricao, parte === "DTF/SUBLIMAÇÃO" ? "Aprovação da arte: GERSON (DTF e sublimação)." : parte === "SILK/BORDADO" ? "Aprovação da arte: MAYCON (silk, bordado e demais)." : null].filter(Boolean).join("\n\n");
    const t = await prisma.tarefa.create({ data: {
      titulo, descricao, setor: "GESTAO",
      responsavelId: m.id, responsavelNome: nome(m), criadoPorId: m.id, criadoPorNome: nome(m),
      prazo: dUTC(hojeSP()), periodo: "MANHA", tipo: "PADRAO", publica: false, natureza: "FUNCIONAL",
      projetoId: proj ? proj.id : null, pcpChave: `${chave}${sufixo}`,
    } });
    ids.push(t.id);
    try { await (await import("@/lib/tarefaArte")).vincularArte(t.id); } catch (e) { console.log("demanda arte/vincular:", e.message); }   // v1470
  }
  if (!ids.length) return { ok: false, error: "Nenhum item na solicitação." };
  return { ok: true, id: ids[0], ids, jaExistia: false };
}
