// Ações em lote nas contas a pagar/receber: baixar e excluir várias de uma vez.
import { prisma } from "@/lib/prisma";
import { dataUTC } from "@/lib/finTitulos";
import { ehCascaSemana, INICIO_SEMANAS } from "@/lib/finSemana";
import { paraLixeira } from "@/lib/finLixeira";

// Excluir uma conta:
//  - de recorrência → CANCELADA (o mês não é recriado);
//  - conta da semana a partir da implantação → CANCELADA (senão a sexta seria recriada);
//  - v1810 — conta a receber com boleto que já foi ao banco → pede a baixa do boleto (guia Remessa) e fica CANCELADA: a remessa e o retorno precisam da conta;
//  - o resto vai para a LIXEIRA (30 dias, com anexos e itens) e sai da lista.
export async function excluirTitulo(t, quem) {
  if (t.tipo === "RECEBER" && t.nossoNumero && ["ABERTO", "EXECUCAO"].includes(t.status)) {
    // sem baixa pedida a conta não sai: se der erro aqui, a exclusão para
    const ja = await prisma.boletoInstrucao.findFirst({ where: { tituloId: t.id, tipo: "BAIXA", status: { in: ["PENDENTE", "ENVIADA", "CONFIRMADA"] } } });
    const baixas = ja ? [ja] : await (await import("@/lib/boletos")).instrucoesPorEdicao(t, { ...t, status: "CANCELADO" }, quem);
    if (baixas.length) {
      await paraLixeira(t, quem, "CANCELADA");
      await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || null,
        ...(t.chaveImport && !t.recorrenciaId ? { chaveImport: `${t.chaveImport}|CANCELADA|${t.id}`.slice(0, 190) } : {}) } });   // solta a chave: a conta pode ser lançada de novo
      return ja && ja.status !== "PENDENTE" ? "CANCELADO" : "BOLETO";
    }
  }
  const vencISO = new Date(t.vencimento).toISOString().slice(0, 10);
  if (t.recorrenciaId || (ehCascaSemana(t) && vencISO >= INICIO_SEMANAS)) {
    if (t.status !== "CANCELADO") await paraLixeira(t, quem, "CANCELADA");   // v139: aparece na lixeira (reativar = reabrir)
    await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || null } });
    return "CANCELADO";
  }
  await paraLixeira(t, quem, "EXCLUIDA");   // v139: cópia completa fica 30 dias na lixeira
  await prisma.finTitulo.delete({ where: { id: t.id } });
  return "EXCLUIDO";
}

// acao: "baixar" (cada conta pelo próprio valor, na data informada) | "excluir"
// Só mexe em contas ABERTAS; as outras são puladas e contadas.
export async function acaoEmLote({ acao, ids, dataPagamento, quem }) {
  const lista = [...new Set((ids || []).map(Number).filter((x) => x > 0))];
  if (!lista.length) return { error: "Selecione ao menos uma conta." };
  if (!["baixar", "excluir"].includes(acao)) return { error: "Ação inválida." };
  if (acao === "baixar" && !/^\d{4}-\d{2}-\d{2}$/.test(String(dataPagamento || ""))) return { error: "Informe a data do pagamento." };
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: lista } } });
  const abertos = ts.filter((t) => t.status === "ABERTO");
  const r = { ok: true, acao, total: lista.length, feitos: 0, cancelados: 0, excluidos: 0, boletos: 0, pulados: lista.length - abertos.length, semValor: 0 };
  for (const t of abertos) {
    if (acao === "baixar") {
      if (!(Number(t.valor) > 0)) { r.semValor++; r.pulados++; continue; }   // casca da semana zerada não se baixa
      await prisma.finTitulo.update({
        where: { id: t.id },
        data: { status: "PAGO", dataPagamento: dataUTC(dataPagamento), valorPago: t.valor, previsao: false, valorConfirmado: true, atualizadoPorNome: quem || null },
      });
      r.feitos++;
    } else {
      const x = await excluirTitulo(t, quem);
      if (x === "BOLETO") { r.boletos++; r.excluidos++; } else if (x === "CANCELADO") r.cancelados++; else r.excluidos++;
      r.feitos++;
    }
  }
  if (acao === "baixar") { try { await (await import("@/lib/rhDesligamento")).verificarDesligamentos(abertos.map((t) => t.id)); } catch (e) { console.log("rh/desligamento:", e.message); } }   // v1815
  // v186 — cobrança de antecipação paga → título original liquidado
  if (acao === "baixar" && abertos.some((t) => String(t.chaveImport || "").startsWith("RECOMPRA|"))) { const { sincronizarAntecipados } = await import("@/lib/finAntecipados"); await sincronizarAntecipados(quem).catch(() => null); }
  return r;
}
