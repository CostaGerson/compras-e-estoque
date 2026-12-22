export const dynamic = "force-dynamic";
export const maxDuration = 300;
import { usuarioMaster, negado } from "@/lib/fin";
import { conferirSenhaErp } from "@/lib/senhaErp";
import { nomeU } from "@/lib/finTitulos";
import { painelPortal, sincronizarPortal, processarGuias } from "@/lib/guiasPortal";
import { salvarAcesso, apagarAcesso } from "@/lib/onvio";

// v1736 — portal da contabilidade (Onvio). O acesso (usuário e senha) só o master cadastra; a senha nunca é devolvida.
const master = async (id) => { const u = await usuarioMaster(id); return u?.isMaster ? u : null; };

export async function GET(req) {
  const u = await usuarioMaster(new URL(req.url).searchParams.get("u"));
  if (!u) return negado();
  return Response.json({ ...(await painelPortal()), podeAcesso: !!u.isMaster });
}

// POST { usuarioId, acao: SALVAR { usuario, senha } | APAGAR | LER { codigo? } | ENVIAR { arquivos: [{ nome, conteudo }] } }
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = b.acao === "ENVIAR" ? await usuarioMaster(b.usuarioId) : await master(b.usuarioId);
  if (!u) return negado();
  // v1739 — trocar ou apagar o acesso exige a senha do ERP
  if (["SALVAR", "APAGAR", "SCRIPT"].includes(b.acao)) { const s = await conferirSenhaErp(u.id, b.senhaErp); if (!s.ok) return Response.json({ error: s.error }, { status: s.status }); }
  try {
    if (b.acao === "SALVAR") await salvarAcesso({ usuario: b.usuario, senha: b.senha, quem: nomeU(u) });
    else if (b.acao === "APAGAR") await apagarAcesso();
    else if (b.acao === "SCRIPT") { const { SCRIPT, tokenCodigo } = await import("@/lib/onvioCodigo"); return Response.json({ script: SCRIPT.replace("COLE_AQUI_O_TOKEN", await tokenCodigo()) }, { headers: { "Cache-Control": "no-store" } }); }   // v1742
    else if (b.acao === "LER") await sincronizarPortal({ codigo: b.codigo ? String(b.codigo).replace(/\D/g, "").slice(0, 10) : undefined });
    else if (b.acao === "ENVIAR") {
      const l = (b.arquivos || []).slice(0, 20).map((a, i) => ({ id: `UP|${Date.now()}|${i}`, nome: String(a.nome || "guia.pdf").slice(0, 200), path: "", criado: new Date().toISOString(), buf: Buffer.from(String(a.conteudo || "").split(",").pop(), "base64") })).filter((a) => a.buf.length && a.buf.length < 15e6);
      if (!l.length) return Response.json({ error: "Escolha os PDFs das guias." }, { status: 400 });
      const r = await processarGuias(l, nomeU(u));
      return Response.json({ ...(await painelPortal()), podeAcesso: !!u.isMaster, envio: r });
    } else return Response.json({ error: "Ação inválida." }, { status: 400 });
    return Response.json({ ...(await painelPortal()), podeAcesso: !!u.isMaster });
  } catch (e) {
    return Response.json({ ...(await painelPortal()), podeAcesso: !!u.isMaster, error: e.message }, { status: 400 });
  }
}
