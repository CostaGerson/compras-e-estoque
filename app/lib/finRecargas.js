// v1806 — recargas do iFood no contas a pagar: cada recarga tem o próprio PIX/boleto, então cada uma é UMA conta.
//   A recarga do mês ocupa a conta da recorrência (IFOOD); a complementar (férias, 13º, admissão…) vira conta separada.
//   Antes, a segunda recarga do mês substituía o valor e o PIX da primeira (27/11 e 29/12/2026).
// Sem banco aqui: funções puras, usadas pelo Importar documento e pelo envio do RH.
const num = (s) => Number(String(s || "").replace(/\./g, "").replace(",", ".")) || 0;
const idN = (s) => { const x = String(s || "").replace(/^#/, "").trim().toUpperCase(); return x && x !== "?" ? x : null; };

// número e data da recarga: o ID pode ter letras (#964d)
export function lerCabecalho(t) {
  const m = String(t).match(/#(\w+)\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/);
  if (m) return { recarga: m[1], data: m[2], cnpj: m[3] };
  const id = String(t).match(/#(?=\w*\d)(\w{3,12})\b/);
  const dt = id && String(t).slice(id.index).match(/\b(\d{2}\/\d{2}\/\d{4})\b/);
  return { recarga: id?.[1] || null, data: dt?.[1] || null, cnpj: null };
}

// recargas já lançadas na conta: pela observação; se alguém a apagou, pelos relatórios anexados
//   t: { observacao, anexos?: [{ nome }] } → [{ id | null, valor | null }]
export function recargasDaConta(t) {
  const obs = String(t?.observacao || ""), out = [];
  for (const m of obs.matchAll(/iFood — recarga #(\S+) de .*?R\$ ([\d.]+,\d{2})/gi)) out.push({ id: idN(m[1]), valor: num(m[2]) });
  for (const m of obs.matchAll(/IFOOD RECARGAS · R\$ ([\d.]+,\d{2})/gi)) out.push({ id: null, valor: num(m[1]) });
  if (!out.length) for (const a of t?.anexos || []) if (/recarga/i.test(a.nome) && /\.pdf$/i.test(a.nome)) out.push({ id: null, valor: null });
  return out;
}
// a conta já guarda uma recarga que não é esta? (o mesmo número = relatório corrigido, pode atualizar)
export const temOutraRecarga = (t, recarga) => { const r = idN(recarga); return recargasDaConta(t).some((x) => !r || x.id !== r); };
export const temEstaRecarga = (t, recarga) => { const r = idN(recarga); return !!r && recargasDaConta(t).some((x) => x.id === r); };
// recarga bem menor que a previsão do mês ainda não confirmada = complementar: não ocupa a conta do mês
export const ehComplementar = (t, valor) => !!t?.previsao && Number(t.valor) > 0 && Number(valor) < Number(t.valor) * 0.5;

export const tituloRecarga = ({ nort, recarga, nomes = [] }) =>
  `${nort ? "NORT - " : ""}IFOOD — RECARGA${idN(recarga) ? ` #${idN(recarga)}` : " COMPLEMENTAR"}${nomes.length === 1 ? ` · ${nomes[0]}` : ""}`.toUpperCase().slice(0, 120);

// valor dentro do PIX copia e cola (campo 54); PIX dinâmico não traz → null
export function valorPix(pix) {
  const s = String(pix || "").trim();
  for (let i = 0; i + 4 <= s.length;) {
    const tag = s.slice(i, i + 2), n = Number(s.slice(i + 2, i + 4));
    if (!Number.isInteger(n)) return null;
    if (tag === "54") return Number(s.slice(i + 4, i + 4 + n)) || null;
    i += 4 + n;
  }
  return null;
}
// PIX de cada recarga do envio: pelo valor, pelo número no nome do arquivo ou por ser o único par possível.
//   Na dúvida não escolhe: PIX trocado paga a conta errada. → { porRecarga: Map(arquivo → pix), duvida: Set(arquivo) }
export function casarPix(recargas, pixes) {
  const porRecarga = new Map(), duvida = new Set(), usado = new Set();
  const livres = (d) => pixes.filter((p) => !usado.has(p.arquivo) && (p.empresa === d.empresa || !p.empresaNoNome));
  const usa = (d, p) => { porRecarga.set(d.arquivo, p); usado.add(p.arquivo); };
  for (const d of recargas) { const l = livres(d).filter((p) => { const v = valorPix(p.pix); return v && Math.abs(v - d.valor) <= 0.01; }); if (l.length === 1) usa(d, l[0]); }
  for (const d of recargas) {
    if (porRecarga.has(d.arquivo) || !idN(d.recarga)) continue;
    const p = livres(d).find((x) => String(x.arquivo).toUpperCase().split(/[^A-Z0-9]+/).includes(idN(d.recarga)));
    if (p) usa(d, p);
  }
  for (const emp of ["NORT", "MERIDIAN"]) {
    const rs = recargas.filter((d) => d.empresa === emp && !porRecarga.has(d.arquivo));
    if (!rs.length) continue;
    const proprios = livres(rs[0]).filter((p) => p.empresaNoNome && p.empresa === emp);
    const l = proprios.length ? proprios : livres(rs[0]);
    const outras = proprios.length ? [] : recargas.filter((d) => d.empresa !== emp && !porRecarga.has(d.arquivo));   // PIX sem empresa no nome serve às duas
    if (rs.length === 1 && l.length === 1 && !outras.length) usa(rs[0], l[0]);
    else if (l.length) for (const d of rs) duvida.add(d.arquivo);
  }
  return { porRecarga, duvida };
}
