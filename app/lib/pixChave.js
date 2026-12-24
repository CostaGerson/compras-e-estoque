// v1762 — o que é uma chave PIX (serve no servidor e na tela). Sem dependências.
const dig = (s) => String(s || "").replace(/\D/g, "");
const igual = (d) => /^(\d)\1+$/.test(d);
export function cpfOk(s) {
  const d = dig(s); if (d.length !== 11 || igual(d)) return false;
  for (const n of [9, 10]) { let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * (n + 1 - i); if ((t * 10) % 11 % 10 !== Number(d[n])) return false; }
  return true;
}
export function cnpjOk(s) {
  const d = dig(s); if (d.length !== 14 || igual(d)) return false;
  for (const n of [12, 13]) { let t = 0, p = n - 7; for (let i = 0; i < n; i++) { t += Number(d[i]) * p; p = p === 2 ? 9 : p - 1; } const r = t % 11 < 2 ? 0 : 11 - (t % 11); if (r !== Number(d[n])) return false; }
  return true;
}
// celular com DDD (9 na frente) ou fixo com DDD; não aceita número de enfeite (31000000000, 31999999999)
export function foneOk(s) {
  let d = dig(s); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return /^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(d) && !igual(d.slice(-8)) && !igual(d.slice(2));
}
export const copiaCola = (s) => /^000201/.test(String(s || "").replace(/\s/g, ""));
// tipo da chave, ou null se não é chave válida
export function tipoPix(v) {
  const s = String(v || "").trim(), d = dig(s);
  if (!s) return null;
  if (copiaCola(s)) return "COPIA_COLA";
  if (s.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? "EMAIL" : null;
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(s)) return "ALEATORIA";
  if (/[a-z]/i.test(s)) return null;
  if (cpfOk(s)) return "CPF";
  if (cnpjOk(s)) return "CNPJ";
  return foneOk(s) ? "TELEFONE" : null;
}
export const pixValido = (v) => !!tipoPix(v);
// forma única de guardar: números sem pontuação, e-mail minúsculo. Chave que não reconheço fica como está.
export function normPix(v) {
  const s = String(v || "").trim(), t = tipoPix(s);
  if (["CPF", "CNPJ"].includes(t)) return dig(s);
  if (t === "TELEFONE") { const d = dig(s); return d.length >= 12 && d.startsWith("55") ? d.slice(2) : d; }
  return t === "EMAIL" || t === "ALEATORIA" ? s.toLowerCase() : s;
}
export const mesmoPix = (a, b) => normPix(a) === normPix(b);
export const ERRO_PIX = "Essa chave PIX não é válida: confira os números (CPF, CNPJ, celular com DDD, e-mail ou chave aleatória).";
