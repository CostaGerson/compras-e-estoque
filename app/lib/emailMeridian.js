// v1435 — moldura e assinatura dos e-mails enviados aos clientes, na identidade visual da Meridian:
//   fundo branco, logo azul-marinho no topo, fio laranja de destaque, Montserrat/Arial, tabelas sóbrias e a
//   assinatura do Igor Costa (sócio administrador) com endereço, telefone fixo e WhatsApp.
//   Tudo em tabela com estilo inline (o que Gmail, Outlook e celular respeitam); imagens em PNG hospedadas no ERP.
import { prisma } from "@/lib/prisma";

const BASE = (process.env.APP_URL || "https://erp.meridianpro.com.br").replace(/\/+$/, "");
export const COR = { navy: "#0C2342", laranja: "#FF6B1A", texto: "#1F2733", sub: "#5B6472", linha: "#E4E7EC", fundo: "#F4F5F7", claro: "#F8F9FB" };
const FONTE = "Montserrat,'Segoe UI',Arial,Helvetica,sans-serif";
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cap = (s) => String(s || "").toLowerCase().replace(/(^|[\s\-/(])([a-zà-ú])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (x) => x.toLowerCase());

// endereço oficial (o mesmo das notas: Tributário › Empresa)
async function enderecoMeridian() {
  const c = await prisma.finConfig.findUnique({ where: { chave: "TRIB|EMPRESA" } }).catch(() => null);
  let e = {}; try { e = c?.valor ? JSON.parse(c.valor) : {}; } catch {}
  const rua = [cap(e.logradouro || "Rua Dr. Natalino Triginelli"), e.numero || "281"].filter(Boolean).join(", ") + (e.complemento ? ` – ${cap(e.complemento)}` : "");
  const cep = String(e.cep || "31710-420").replace(/\D/g, "").replace(/^(\d{5})(\d{3})$/, "$1-$2");
  return { linha1: `${rua} – ${cap(e.bairro || "Jardim Atlântico")}`, linha2: `${cap(e.municipio || "Belo Horizonte")}/${String(e.uf || "MG").toUpperCase()} – CEP ${cep}` };
}

export async function assinaturaMeridian() {
  const end = await enderecoMeridian();
  const td = `font-family:${FONTE};font-size:12px;line-height:1.55;color:${COR.sub}`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:8px">
  <tr>
    <td style="padding:0 16px 0 0;vertical-align:top"><img src="${BASE}/email-meridian-emblema.png" width="56" height="56" alt="Meridian" style="display:block;border:0;width:56px;height:56px"></td>
    <td style="padding:0 0 0 16px;border-left:2px solid ${COR.laranja};vertical-align:top;${td}">
      <div style="font-size:14px;font-weight:700;color:${COR.navy};letter-spacing:.2px">Igor Costa</div>
      <div style="font-size:12px;color:${COR.sub};margin-bottom:6px">Sócio Administrador · Meridian Ltda</div>
      <div>${esc(end.linha1)}<br>${esc(end.linha2)}</div>
      <div style="margin-top:6px">Tel. <a href="tel:+553136564398" style="color:${COR.navy};text-decoration:none">(31) 3656-4398</a>
        &nbsp;·&nbsp; WhatsApp <a href="https://wa.me/5531990600506" style="color:${COR.navy};text-decoration:none;font-weight:600">(31) 99060-0506</a></div>
      <div><a href="https://meridianpro.com.br" style="color:${COR.navy};text-decoration:none">meridianpro.com.br</a> &nbsp;·&nbsp; <a href="mailto:contato@meridianpro.com.br" style="color:${COR.navy};text-decoration:none">contato@meridianpro.com.br</a></div>
    </td>
  </tr>
</table>`;
}

// corpoHtml: parágrafos/tabelas já montados. titulo: linha discreta acima do texto (ex.: "Boletos da semana").
export async function emailMeridian({ titulo, corpoHtml, rodape = null }) {
  const ass = await assinaturaMeridian();
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo || "Meridian")}</title></head>
<body style="margin:0;padding:0;background:${COR.fundo}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COR.fundo};border-collapse:collapse"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background:#FFFFFF;border:1px solid ${COR.linha};border-collapse:separate;border-radius:6px">
    <tr><td style="padding:26px 36px 18px 36px;border-bottom:3px solid ${COR.laranja}">
      <img src="${BASE}/email-meridian-logo.png" width="190" alt="MERIDIAN" style="display:block;border:0;width:190px;height:auto">
    </td></tr>
    ${titulo ? `<tr><td style="padding:24px 36px 0 36px;font-family:${FONTE};font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${COR.laranja}">${esc(titulo)}</td></tr>` : ""}
    <tr><td style="padding:${titulo ? "10px" : "26px"} 36px 8px 36px;font-family:${FONTE};font-size:14px;line-height:1.65;color:${COR.texto}">${corpoHtml}</td></tr>
    <tr><td style="padding:18px 36px 28px 36px">
      <div style="font-family:${FONTE};font-size:13px;color:${COR.texto};margin-bottom:12px">Dúvidas podem ser esclarecidas diretamente comigo.<br>Atenciosamente,</div>
      ${ass}
    </td></tr>
    <tr><td style="padding:14px 36px;background:${COR.claro};border-top:1px solid ${COR.linha};font-family:${FONTE};font-size:11px;line-height:1.5;color:#8A93A0;border-radius:0 0 6px 6px">
      ${rodape ? `${rodape}<br>` : ""}Meridian Ltda · CNPJ 48.011.287/0001-81 · Uniformes profissionais e personalização
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

// tabela sóbria para listas (boletos, parcelas…): cols = [{ t, alinhar }], linhas = [[...]], total = [..] opcional
export function tabelaMeridian(cols, linhas, total = null) {
  const th = (c) => `<th align="${c.alinhar || "left"}" style="padding:9px 10px;font-family:${FONTE};font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:${COR.navy};border-bottom:2px solid ${COR.navy};text-align:${c.alinhar || "left"}">${esc(c.t)}</th>`;
  const td = (v, c, ult) => `<td align="${c.alinhar || "left"}" style="padding:9px 10px;font-family:${FONTE};font-size:13px;color:${COR.texto};border-bottom:1px solid ${COR.linha};text-align:${c.alinhar || "left"};white-space:nowrap">${v}</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:14px 0 6px 0">
  <tr>${cols.map(th).join("")}</tr>
  ${linhas.map((l) => `<tr>${l.map((v, i) => td(v, cols[i])).join("")}</tr>`).join("")}
  ${total ? `<tr>${total.map((v, i) => `<td align="${cols[i].alinhar || "left"}" style="padding:10px;font-family:${FONTE};font-size:13px;font-weight:700;color:${COR.navy};text-align:${cols[i].alinhar || "left"}">${v ?? ""}</td>`).join("")}</tr>` : ""}
</table>`;
}
