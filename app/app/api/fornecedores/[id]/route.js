export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { pixValido, mesmoPix, ERRO_PIX } from "@/lib/pixChave";
import { pixDoFornecedor } from "@/lib/pixSync";

const soDigitos = (s) => (s || "").replace(/\D/g, "");
const up = (v) => (v == null || String(v).trim() === "" ? null : String(v).trim().toUpperCase());
const RICOS = ["razaoSocial", "nomeFantasia", "inscricaoEstadual", "inscricaoMunicipal", "logradouro", "numero", "complemento", "bairro", "municipio", "uf", "cep", "preposto", "telefones", "emailNf", "obs", "chavePix"];

// v1157 — grupo de fornecedores pelo nome (vazio = sem grupo; nome novo cria o grupo)
async function grupoIdDe(nome) {
  const n = String(nome || "").trim().toLocaleUpperCase("pt-BR");
  if (!n) return null;
  const g = await prisma.fornecedorGrupo.upsert({ where: { nome: n }, create: { nome: n }, update: {} });
  return g.id;
}
function camposRicos(b) {
  const d = {};
  for (const k of RICOS) {
    if (b[k] === undefined) continue;
    if (k === "cep") d[k] = soDigitos(b[k]) || null;
    else if (k === "emailNf") d[k] = b[k] ? String(b[k]).trim().toLowerCase() : null;
    else if (k === "preposto" || k === "telefones" || k === "obs" || k === "inscricaoEstadual" || k === "inscricaoMunicipal" || k === "chavePix") d[k] = b[k] ? String(b[k]).trim() : null;
    else d[k] = up(b[k]);
  }
  return d;
}

export async function PATCH(req, { params }) {
  const id = Number(params.id);
  const b = await req.json();
  if (!b.nome || !b.nome.trim())
    return Response.json({ error: "Nome comercial é obrigatório" }, { status: 400 });

  const cnpjs = Array.isArray(b.cnpjs)
    ? b.cnpjs.map((c) => ({ cnpj: soDigitos(c.cnpj), razaoSocial: c.razaoSocial || null }))
             .filter((c) => c.cnpj)
    : [];

  // v1762 — chave nova precisa ser válida e vale na hora nas contas em aberto
  if (b.chavePix && !pixValido(b.chavePix)) { const at = await prisma.fornecedor.findUnique({ where: { id }, select: { chavePix: true } }); if (!mesmoPix(at?.chavePix, b.chavePix)) return Response.json({ error: ERRO_PIX }, { status: 400 }); }
  const gid = b.grupoNome !== undefined ? await grupoIdDe(b.grupoNome) : undefined;   // v1157
  try {
    const forn = await prisma.$transaction(async (tx) => {
      await tx.fornecedor.update({
        where: { id },
        data: {
          nome: b.nome.trim(),
          contato: b.contato || null,
          telefone: b.telefone || null,
          email: b.email || null,
          ...camposRicos(b),
          ...(gid !== undefined ? { grupoId: gid } : {}),
        },
      });
      await tx.fornecedorCnpj.deleteMany({ where: { fornecedorId: id } });
      if (cnpjs.length)
        await tx.fornecedorCnpj.createMany({ data: cnpjs.map((c) => ({ ...c, fornecedorId: id })) });
      return tx.fornecedor.findUnique({ where: { id }, include: { cnpjs: true } });
    });
    if (b.chavePix) await pixDoFornecedor(id).catch((e) => console.log("fornecedor/pix:", e.message));
    return Response.json(forn);
  } catch (e) {
    return Response.json({ error: "Nome comercial ou algum CNPJ já pertence a outro fornecedor." }, { status: 409 });
  }
}

export async function DELETE(req, { params }) {
  await prisma.fornecedor.update({ where: { id: Number(params.id) }, data: { ativo: false } });
  return Response.json({ ok: true });
}
