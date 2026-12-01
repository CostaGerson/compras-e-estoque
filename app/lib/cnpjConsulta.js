// v1252 — consulta de CNPJ na Receita com reserva: BrasilAPI → Minha Receita → CNPJ.ws (a BrasilAPI passou a recusar o servidor com 403).
//   Devolve sempre o mesmo formato: { doc, nome, fantasia, logradouro, numero, complemento, bairro, municipio, uf, cep, cMun, email, ie, fonte }.
const dig = (s) => String(s || "").replace(/\D/g, "");
const up = (s) => String(s ?? "").trim().toUpperCase();
const UA = { "User-Agent": "Mozilla/5.0 (ERP Meridian; contato@meridianpro.com.br)", Accept: "application/json" };

async function get(url, ms = 9000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { headers: UA, signal: ctl.signal, cache: "no-store" }); return { status: r.status, json: r.ok ? await r.json() : null }; }
  catch (e) { return { status: 0, erro: e.message }; }
  finally { clearTimeout(t); }
}
// BrasilAPI e Minha Receita usam o mesmo formato (dados abertos da Receita)
const deAberto = (j, d, fonte) => ({ doc: d, nome: up(j.razao_social), fantasia: up(j.nome_fantasia), logradouro: up([j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(" ")),
  numero: up(j.numero), complemento: up(j.complemento), bairro: up(j.bairro), municipio: up(j.municipio), uf: up(j.uf), cep: dig(j.cep),
  cMun: j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : "", email: String(j.email || "").toLowerCase(), ie: "", fonte });

export async function consultarReceita(cnpj) {
  let d = dig(cnpj);
  if (d.length > 11 && d.length < 14) d = d.padStart(14, "0");
  if (d.length !== 14) return { error: "CNPJ com 14 dígitos." };
  const tent = [];
  let r = await get(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
  if (r.json?.razao_social) return { dados: deAberto(r.json, d, "BrasilAPI") };
  if (r.status === 404) return { error: "CNPJ não encontrado na Receita." };
  tent.push(`BrasilAPI ${r.status || r.erro}`);
  r = await get(`https://minhareceita.org/${d}`);
  if (r.json?.razao_social) return { dados: deAberto(r.json, d, "Minha Receita") };
  tent.push(`Minha Receita ${r.status || r.erro}`);
  r = await get(`https://publica.cnpj.ws/cnpj/${d}`);
  const j = r.json, e = j?.estabelecimento;
  if (j?.razao_social && e) {
    const ie = (e.inscricoes_estaduais || []).find((x) => x.ativo && x.estado?.sigla === e.estado?.sigla)?.inscricao_estadual || "";
    return { dados: { doc: d, nome: up(j.razao_social), fantasia: up(e.nome_fantasia), logradouro: up([e.tipo_logradouro, e.logradouro].filter(Boolean).join(" ")), numero: up(e.numero),
      complemento: up(e.complemento), bairro: up(e.bairro), municipio: up(e.cidade?.nome), uf: up(e.estado?.sigla), cep: dig(e.cep), cMun: e.cidade?.ibge_id ? String(e.cidade.ibge_id) : "",
      email: String(e.email || "").toLowerCase(), ie: dig(ie), fonte: "CNPJ.ws" } };
  }
  tent.push(`CNPJ.ws ${r.status || r.erro}`);
  return { error: `Consulta do CNPJ falhou (${tent.join(" · ")}). Preencha o endereço à mão.` };
}
