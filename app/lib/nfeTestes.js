// v1245 — NF-e de TESTE em homologação (sem valor fiscal): vendas dentro de MG da Meridian para a SEGURA UNIFORMES e para a NORT,
//   variando forma de pagamento, modalidade de frete, transportadora (Braspress), valor de frete e volumes (caixa, fardo, rolo).
import { prisma } from "@/lib/prisma";
import { dadosTributarios } from "@/lib/tributario";
import { emitir } from "@/lib/nfeEmissao";
import { ibgeMunicipio } from "@/lib/nfePedido";
import { transportadoras } from "@/lib/nfeTransp";

const RET = "Empresa detentora de Regime Especial de Tributacao do Estado de Minas Gerais conforme e-PTA-RE 45.000047072-14";
const so = (s) => String(s || "").replace(/\D/g, "");
const dia = (n) => { const d = new Date(Date.now() - 3 * 3600e3 + n * 86400e3); return d.toISOString().slice(0, 10); };

async function segura() {
  // v1248 — "SEGURA" sozinho pegava a GRABER SEGURANCA: procura "SEGURA UNIFORMES"
  const c = await prisma.cliente.findFirst({ where: { OR: [{ razaoSocial: { contains: "SEGURA UNIFORMES", mode: "insensitive" } }, { nomeFantasia: { contains: "SEGURA UNIFORMES", mode: "insensitive" } }] }, orderBy: { id: "asc" } });
  if (!c) throw new Error("Cliente SEGURA UNIFORMES não encontrado no cadastro de clientes.");
  const uf = String(c.uf || "MG").toUpperCase();
  const d = { cnpj: so(c.cnpj), nome: c.razaoSocial, ie: c.inscricaoEstadual || "", logradouro: c.logradouro, numero: c.numero, complemento: c.complemento, bairro: c.bairro,
    municipio: c.municipio, uf, cep: so(c.cep), codigoMunicipio: ibgeMunicipio(c.municipio, uf) || "" };
  for (const k of ["cnpj", "logradouro", "bairro", "municipio", "cep", "codigoMunicipio"]) if (!d[k]) throw new Error(`Cadastro da SEGURA UNIFORMES sem ${k}.`);
  if (uf !== "MG") throw new Error(`A SEGURA UNIFORMES está cadastrada em ${uf}; os testes são de venda dentro de MG.`);
  return d;
}

const ITENS = {
  camiseta: { codigo: "CAM-PV-01", descricao: "CAMISETA MALHA PV MANGA CURTA", ncm: "61091000", qtdPadrao: 50, valorUnit: 32.9 },
  polo: { codigo: "POLO-PQ-01", descricao: "CAMISA POLO PIQUET", ncm: "62052000", qtdPadrao: 30, valorUnit: 54.5 },
  calca: { codigo: "CAL-BRIM-01", descricao: "CALCA OPERACIONAL BRIM", ncm: "61046900", qtdPadrao: 20, valorUnit: 89.9 },
  jaqueta: { codigo: "JAQ-NYL-01", descricao: "JAQUETA NYLON IMPERMEAVEL FORRADA", ncm: "61019090", qtdPadrao: 10, valorUnit: 149.0 },
  bone: { codigo: "BONE-01", descricao: "BONE BRIM BORDADO", ncm: "65050011", qtdPadrao: 40, valorUnit: 24.0 },
};
const it = (k, tam, qtd) => ({ ...ITENS[k], codigo: `${ITENS[k].codigo}${tam ? ` - ${tam}` : ""}`, qtd: qtd ?? ITENS[k].qtdPadrao, cfop: "5101", unidade: "UN" });

export async function emitirTestesVariados(quem) {
  const t = await dadosTributarios();
  const n = t.empresas.NORT;
  const nort = { cnpj: n.cnpj, nome: n.razaoSocial, ie: n.ie, logradouro: n.logradouro, numero: n.numero, complemento: n.complemento, bairro: n.bairro, municipio: n.municipio,
    uf: n.uf || "MG", cep: n.cep, codigoMunicipio: n.codigoMunicipio };
  const seg = await segura();
  const brasp = (await transportadoras()).find((x) => /BRASPRESS/i.test(x.nome)) || null;
  const total = (itens) => itens.reduce((s, i) => s + Math.round(i.qtd * i.valorUnit * 100) / 100, 0);
  const parcelas = (v, dias) => { let acum = 0; return dias.map((d, i) => { const x = i === dias.length - 1 ? Math.round((v - acum) * 100) / 100 : Math.round(v / dias.length * 100) / 100; acum += x; return { venc: dia(d), valor: x }; }); };

  const C = [];
  { const itens = [it("camiseta", "M", 30), it("camiseta", "G", 20), it("polo", "M", 15)];
    C.push({ titulo: "SEGURA · boleto 30/60 · CIF Braspress · 2 caixas", dest: seg, itens, modFrete: 0, transportadora: brasp, volumes: [{ qVol: 2, esp: "CAIXA", pesoB: 18.4 }],
      dup: parcelas(total(itens), [30, 60]), pag: [{ indPag: 1, tPag: "15" }] }); }
  { const itens = [it("calca", "42", 12), it("calca", "44", 8)];
    C.push({ titulo: "SEGURA · PIX à vista · FOB Braspress · 1 fardo", dest: seg, itens, modFrete: 1, transportadora: brasp, volumes: [{ qVol: 1, esp: "FARDO", pesoB: 21.5 }],
      pag: [{ indPag: 0, tPag: "17" }] }); }
  { const itens = [it("jaqueta", "G", 6), it("jaqueta", "GG", 4)];
    C.push({ titulo: "NORT · cartão de crédito · frete próprio (remetente) · 3 rolos", dest: nort, itens, modFrete: 3, transportadora: null, volumes: [{ qVol: 3, esp: "ROLO", pesoB: 36 }],
      pag: [{ indPag: 0, tPag: "03" }] }); }
  { const itens = [it("bone", "", 25)];
    C.push({ titulo: "NORT · dinheiro · sem frete (retirada)", dest: nort, itens, modFrete: 9, transportadora: null, volumes: [], pag: [{ indPag: 0, tPag: "01" }] }); }
  { const itens = [it("camiseta", "P", 40), it("polo", "G", 20), it("calca", "40", 10)];
    C.push({ titulo: "SEGURA · boleto 28/56/84 · CIF Braspress com frete de R$ 85,00 na nota · 2 caixas + 1 fardo", dest: seg, itens, modFrete: 0, transportadora: brasp, vFrete: 85,
      volumes: [{ qVol: 2, esp: "CAIXA", pesoB: 22.8 }, { qVol: 1, esp: "FARDO", pesoB: 17.3 }], dup: parcelas(total(itens) + 85, [28, 56, 84]), pag: [{ indPag: 1, tPag: "15" }] }); }
  { const itens = [it("camiseta", "GG", 60)];
    C.push({ titulo: "NORT · depósito/transferência · frete de terceiros Braspress · 1 fardo + 2 rolos", dest: nort, itens, modFrete: 2, transportadora: brasp,
      volumes: [{ qVol: 1, esp: "FARDO", pesoB: 15.2 }, { qVol: 2, esp: "ROLO", pesoB: 24 }], pag: [{ indPag: 0, tPag: "16" }] }); }

  const out = [];
  for (const c of C) {
    const nota = { natOp: "VENDA DE PRODUCAO DO ESTABELECIMENTO", indPres: 9, dest: c.dest, itens: c.itens, modFrete: c.modFrete, transportadora: c.transportadora,
      volumes: c.volumes, vFrete: c.vFrete || 0, dup: c.dup || [], pag: c.pag, infCpl: `TESTE ERP - ${c.titulo} | ${RET}` };
    const r = await emitir(nota, { empresa: "MERIDIAN", ambiente: "HOMOLOGACAO", quem, origem: "TESTE" }).catch((e) => ({ error: e.message }));
    out.push({ titulo: c.titulo, ok: !!r.ok, erro: r.error || null, nota: r.nota || null });
  }
  return { ok: out.every((x) => x.ok), notas: out };
}
