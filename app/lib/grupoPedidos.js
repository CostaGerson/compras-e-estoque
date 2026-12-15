// v1609 — grupo de clientes nos pedidos: a busca da Operação, dos Pedidos em andamento (financeiro) e do
//   Acompanhamento (comercial) acha pelo nome do grupo (ex.: "GPS" traz os pedidos de todas as empresas do grupo).
//   Liga pelo CNPJ do pedido; sem CNPJ, pela razão social / nome fantasia do cliente.
import { prisma } from "@/lib/prisma";

const dig = (v) => String(v || "").replace(/\D/g, "");
const nm = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// grava p.grupoCliente (nome do grupo) em cada pedido da lista; precisa de p.numero (e usa p.cnpj / p.cliente se vierem)
export async function anexarGrupos(lista) {
  if (!Array.isArray(lista) || !lista.length) return lista;
  try {
    const clis = await prisma.cliente.findMany({ where: { grupoId: { not: null } }, select: { cnpj: true, razaoSocial: true, nomeFantasia: true, grupo: { select: { nome: true } } } });
    if (!clis.length) return lista;
    const porCnpj = new Map(), porRaiz = new Map(), porNome = new Map();   // raiz = 8 primeiros dígitos (matriz e filiais)
    for (const c of clis) {
      const g = c.grupo?.nome; if (!g) continue;
      if (dig(c.cnpj)) { porCnpj.set(dig(c.cnpj), g); if (dig(c.cnpj).length === 14) porRaiz.set(dig(c.cnpj).slice(0, 8), g); }
      for (const n of [c.razaoSocial, c.nomeFantasia]) if (nm(n).length >= 4) porNome.set(nm(n), g);
    }
    const semCnpj = [...new Set(lista.filter((p) => p?.numero && !dig(p.cnpj)).map((p) => String(p.numero)))];
    const pv = semCnpj.length ? await prisma.pedidoVenda.findMany({ where: { numero: { in: semCnpj } }, select: { numero: true, cnpj: true } }) : [];
    const cnpjDe = new Map(pv.map((x) => [String(x.numero), dig(x.cnpj)]));
    for (const p of lista) {
      if (!p) continue;
      const doc = dig(p.cnpj) || cnpjDe.get(String(p.numero)) || "";
      const g = (doc && (porCnpj.get(doc) || (doc.length === 14 ? porRaiz.get(doc.slice(0, 8)) : null))) || porNome.get(nm(p.cliente || p.clienteNome));
      if (g) p.grupoCliente = g;
    }
  } catch (e) { console.log("grupoPedidos:", e.message); }
  return lista;
}
