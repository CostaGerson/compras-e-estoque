"use client";
import EntradaManualEstoque, { EtiquetasArtigo, LixeiraEstoque } from "./estoqueManual";   // v1152 · v1173 etiquetas do artigo
import React, { useState, useEffect, useRef, useMemo } from "react";
import AnaliticoArtigo, { BotaoA } from "./estoqueAnalitico";   // v1205
import { useMobile, useGaveta } from "./useMobile";   // v550
import { COMPONENTES, TAMANHOS } from "@/lib/componentesPedido";   // v1006
import { ETIQUETAS } from "@/lib/msgEtiquetas";   // v862
import {
  LayoutList, Trello, Wallet, LayoutDashboard, CalendarDays, Package, ShoppingCart,
  FileText, ClipboardList, Boxes, ArrowLeftRight, Users2, Plus, Database, Trash2, Printer, RefreshCw as IcoSubst,
  ChevronRight, ChevronLeft, Eye, EyeOff, Mountain, CheckCircle2, Workflow, Camera, Pencil, X,
  Bell, Inbox, LogOut, Send, AlertTriangle, Briefcase, Landmark, Compass, Factory, Truck, Building2, Tags, ChevronDown,
} from "lucide-react";
import { ThO, BuscaLista, SEL_BRANCO } from "./listaPadrao";   // v994
import CatalogoCard from "./catalogoCard";
import { CardFmeModal } from "./fmeCard";   // v1705   // v1165
import ArtesLayouts from "./artesLayouts";   // v1003
import { Image as ImageIco, Tag as TagIco, Search } from "lucide-react";
import { RotateCw } from "lucide-react";   // v1340
import Comercial from "./comercial";
import Financeiro, { DadosFinanceiros } from "./financeiro";
import Gestao from "./gestao";
import Prestadores from "./prestadores";
import Rh from "./rh";
import Uploads from "./uploads";
import MovimentoFiscal, { DemandasAdm } from "./adm";
import { instalarAtualizacaoAuto, instalarAvisoVersao } from "./atualizacao";   // v1376
import FaccoesPcp from "./faccoesPcp";   // v501
import Rotas, { Destinatarios } from "./rotas";   // v425 · v430
import MotoristaApp from "./motorista";   // v452 — usuário do setor Logística (motorista): só a rota dele, no celular
import NfRegistro from "./nfRegistro";
import { ComprasPedidos, Levantamento, Atendidos, Avulsas, FASES_COMPRAS, PicCompras, OrdensCompra, Cotacoes, PainelCompras } from "./compras";
import ProducaoGestao from "./producaoGestao";   // v420   // v404 · v415 fases
import { Layers, Loader2 } from "lucide-react";
import { ClipboardCheck, Receipt, ListChecks, Route as IcoRota } from "lucide-react";
import { FolderUp, ArrowLeft as IcoVoltar } from "lucide-react";
import { Contact as IcoRH } from "lucide-react";
import { KeyRound, ShieldCheck, Lightbulb, ArrowRight, UserRound, Lock } from "lucide-react";
import Desenvolvimento, { SugestaoBotao } from "./desenvolvimento";
import { AnexosAviso, CampoAviso } from "./avisoAnexos";   // v1713
import Tarefas, { Agenda, StatusPessoa, TarefaDetalhe } from "./tarefas";
import { imprimirPedido } from "./impressaoPedido";   // v615
import { gruposDuplicados, internoDe, semInterno } from "@/lib/artigoConsolidar";   // v640
import { SeletorTipo, ehCategoriaTipo, ArtigosInternosPane } from "./artigosInternos";   // v625
import Tributario from "./tributario";   // v628
import Parceiros from "./parceiros";   // v1212
import ItensPadrao from "./itensPadrao";   // v647
import ItensKm from "./itensKm";   // v670
import { Acervo, EmpresaMeridian } from "./acervo";   // v780 — #22
import { ChaveDemo, useModoDemo } from "./modoDemo";   // v636
function ModoDemo({ tudo }) { useModoDemo(tudo); return null; }
import { ouvirColar } from "./colarPdf";
import AnaliseCorte, { AnalisePersonalizacao } from "./analisesOp";
import CustoImpressao from "./custoImpressao";   // v923
import { calcMetro as calcMetroCI } from "@/lib/custoImpressao";   // v924
import AnaliseLogistica from "./analiseLogistica";
import { Truck as IcoLog } from "lucide-react";
import { BarChart3 as IcoAnalise, Scissors as IcoCorte, Paintbrush as IcoPers, Sparkles as IcoBordado, Shirt as IcoCostura, PackageCheck as IcoExped } from "lucide-react";
import { CalendarDays as IcoAgenda, ListTodo, CalendarRange } from "lucide-react";
import { soEstoque } from "@/lib/acesso";   // v1197
import { SETORES as SETORES_ACESSO, SETOR_NOME, ehMaster as ehMasterU, ehDiretor, veFinanceiro, podeImportar, gerencial, tem, temAlguma, tipoDe, TIPO_NOME, PERMISSOES, PERMS_DO_TIPO, VISAO_DO_TIPO, veRHCompleto, lancaPP, vePP, veValoresPP, soTarefas } from "@/lib/acesso";
import { alerta, confirmar, perguntar } from "./dialogo";   // v424 — popups do sistema
import PedidoEditor from "./pedidoEditor";
import Integracoes from "./integracoes";   // v732
import PecasProntas from "./pecasProntas";   // v906
import ClientesNort from "./clientesNort";   // v1467
import Devolucoes from "./devolucoesCompras";   // v1086
import Sistemas, { PortalInterno } from "./sistemas";   // v907
import Vendedores from "./vendedores";   // v747
import EnderecosParticulares from "./tarefaLocal";   // v1043 — #101
import PortalCliente from "./portalCliente";   // v699 — portal do cliente (Loja Way)   // v595 — lançamento de pedido sem o KM
import { partesTecido } from "@/lib/pedidoLanc";   // v809

/* ============================================================
   MERIDIAN — Protótipo (v2 · tema claro estilo Asana + laranja Meridian)
   ============================================================ */
const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC",
  text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", yellow: "#C08401",
  sidebar: "#001E41", sidebarLine: "#0C2C52", sidebarSub: "#9FB0C7",
};

const PEDIDOS = [
  { id: "26040015", cliente: "ANAC BRASÍLIA", pecas: "Camiseta, Calça", qtd: 240, status: "Em produção", entrega: "12/08" },
  { id: "25100242", cliente: "ANAC BRASÍLIA", pecas: "Jaqueta", qtd: 80, status: "Em compras", entrega: "18/08" },
  { id: "26060068", cliente: "ULTRASONIC", pecas: "Jaleco, Polo", qtd: 150, status: "Aguardando estoque", entrega: "20/08" },
  { id: "26070073", cliente: "SEGURA", pecas: "Camisa", qtd: 60, status: "Em produção", entrega: "22/08" },
  { id: "26070040", cliente: "ATRATIVA SERVICE", pecas: "Avental", qtd: 120, status: "Lançamento OP", entrega: "26/08" },
  { id: "25100215", cliente: "NORT CAMPINAS", pecas: "Camiseta", qtd: 300, status: "Concluído", entrega: "05/07" },
];
const STATUS_COL = ["Lançamento OP", "Em compras", "Aguardando estoque", "Em produção", "Concluído"];
const STATUS_COLOR = {
  "Lançamento OP": C.yellow, "Em compras": C.blue, "Aguardando estoque": C.accent,
  "Em produção": C.green, "Concluído": C.sub,
};
const ARTIGOS = [
  { id: 1, fab: "Malharia SP", nome: "Malha PV", cor: "Tutti Frutti", tec: "MALHA", larg: 1.8, valor: 32.9 },
  { id: 2, fab: "Têxtil MG", nome: "Oxford", cor: "Azul Marinho", tec: "PLANO", larg: 1.5, valor: 18.5 },
  { id: 3, fab: "Coats", nome: "Linha 120", cor: "Branca", tec: null, larg: null, valor: 6.2 },
  { id: 4, fab: "Zíperes RJ", nome: "Zíper 6mm", cor: "Preto", tec: null, larg: null, valor: 1.9 },
];
const ESTOQUE = [
  { art: "Malha PV — Tutti Frutti", end: "Corredor A · Célula 3", saldo: "420 kg", origem: "NF 12.334", val: 13818 },
  { art: "Oxford — Azul Marinho", end: "Corredor A · Célula 7", saldo: "180 m", origem: "NF 12.401", val: 3330 },
  { art: "Zíper 6mm — Preto", end: "Corredor B · Célula 1", saldo: "1.500 un", origem: "NF 12.410", val: 2850 },
];
// v1006 — COMPONENTES foi para lib/componentesPedido.js (a tela de serviço do PCP também usa)
const PERFIS = ["FINANCEIRO", "PCP", "COMPRAS", "ESTOQUE"];
const TODOS = ["FINANCEIRO", "PCP", "COMPRAS", "ESTOQUE"];
// v167 — setores novos
const PROD = ["PRODUCAO"];                                             // produção: como o PCP
const OFICINAS = ["CORTE", "BORDADO", "SILK", "COSTURA", "EXPEDICAO"];   // saldo de estoque e FME
const GESTAO_TODOS = [...TODOS, ...PROD, ...OFICINAS, "COMERCIAL", "LOGISTICA", "NORT", "ADMINISTRATIVO"];
// Menu em árvore: grupos (com filhos) abrem uma tela de cards; folhas abrem o módulo.
const MENU = [
  { key: "desenvolvimento", label: "Desenvolvimento", icon: Lightbulb, perfis: ["FINANCEIRO"], desc: "Sugestões de melhoria enviadas pelos usuários: acatar ou recusar" },
  { key: "gestao", label: "Gestão", icon: Compass, perfis: GESTAO_TODOS, desc: "KPIs do mês contra a meta e relatório do ano" },
  // v226 — Agenda saiu do menu lateral: abre pelo ícone de calendário ao lado da foto (topo); Tarefas é um botão dentro da Agenda
  { key: "comercial", label: "Comercial", icon: Briefcase, perfis: ["FINANCEIRO", "COMERCIAL"], desc: "Clientes, propostas e vendas" },
  { key: "financeiro", label: "Financeiro", icon: Landmark, perfis: ["FINANCEIRO"], desc: "Análise mensal, matriz de custos, contas e DFC" },
  { key: "adm", label: "Administrativo", icon: ClipboardCheck, desc: "Movimento fiscal (NFs de entrada e saída), demandas administrativas e rotas", filhos: [
    { key: "movfiscal", label: "Movimento fiscal", icon: Receipt, perfis: ["FINANCEIRO"], desc: "Importar NFs de entrada (contas a pagar) e de saída (contas a receber) — XML e PDF" },
    { key: "faccoesPcp", label: "Facções a pagar (PCP)", icon: Receipt, perfis: ["FINANCEIRO"], desc: "OS de facção fechadas no Cronograma: conferir e lançar nos terceirizados da semana" },   // v501
    { key: "documentacao", label: "Documentação", icon: FileText, perfis: ["FINANCEIRO", "ADMINISTRATIVO"], desc: "Contratos e documentos administrativos com anexos e validade" },   // v780 — #22
    { key: "demandas", label: "Demandas ADM", icon: ListChecks, perfis: ["FINANCEIRO", "ADMINISTRATIVO"], desc: "Tarefas administrativas para a auxiliar administrativa cumprir" },
    // v448 — Rota saiu da aba Logística (removida) e entrou no ADM
    { key: "rota", label: "Rota", icon: IcoRota, perfis: [...TODOS, "ADMINISTRATIVO", ...PROD, "LOGISTICA", "COMERCIAL", "NORT"], desc: "Demandas de rota, mapa do dia, montagem e despacho das rotas aos motoristas" },
  ] },
  { key: "rh", label: "Recursos Humanos", icon: IcoRH, perfis: ["FINANCEIRO", "RH"], desc: "Matriz de pessoal, carômetro, documentos do mês e calendário de obrigações" },
  { key: "producao", label: "Operação", icon: Factory, pagina: true, desc: "Pedidos de produção, análises, compras e estoque", filhos: [   // v420 — abre a Gestão da produção
    { key: "compras", label: "Compras", icon: ShoppingCart, desc: "Pedidos por item com a FPP base, levantamento, PIC e ordens de compra", filhos: [
      { key: "comprasPedidos", label: "Sincronização de pedidos", icon: ClipboardList, desc: "Pedidos do KM em lista: situação no PCP, itens com FPP e ligação de cada item à FPP base" },
      { key: "comprasAvulsas", label: "Compras avulsas", icon: ShoppingCart, desc: "Demandas de compra avulsa (operação ou complemento de pedido): lançar, editar e marcar comprada" },   // v468
      { key: "levantamento", label: "Levantamento", icon: Layers, desc: "Demandas registradas, equiparações, cruzamento com o estoque (autorizar ou reprovar) e atendidos pelo estoque" },
      { key: "pic", label: "PIC", icon: ClipboardList, perfis: ["FINANCEIRO", "PCP", ...PROD], desc: "Itens que o estoque não atende: fornecedor e valor de cada artigo e geração das OCs" },
      { key: "comprasCotacoes", label: "Cotações", icon: FileText, perfis: ["FINANCEIRO", "PCP", ...PROD], desc: "Cotações enviadas aos fornecedores, respostas e aplicação do preço no PIC" },   // v478
      { key: "oc", label: "Ordens de compra", icon: ShoppingCart, perfis: ["FINANCEIRO", "COMPRAS"], desc: "PICs consolidados por fornecedor" },
      { key: "devolucoes", label: "Devoluções", icon: Wallet, perfis: ["FINANCEIRO", "COMPRAS"], desc: "Itens devolvidos aos fornecedores, ordens de devolução (OD) e crédito por fornecedor" },   // v1086
    ] },
    // v182 — análises operacionais por setor (custo por peça × meta × terceirizar)
    { key: "analisesOp", label: "Análises operacionais", icon: IcoAnalise, desc: "Custo por peça de cada setor: corte, silk, bordado, costura, expedição e logística", filhos: [
      { key: "anCorte", label: "Corte", icon: IcoCorte, desc: "Peças cortadas no mês, custo do setor (folha + freelancers) e comparação com a meta e com terceirizar" },
      // v293 — silk e bordado em cards próprios
      { key: "anSilk", label: "Silk", icon: IcoPers, desc: "Silk por nº de cores (R$ 0,80 por cor): folha, freelancers, tinta e peças estampadas dentro" },
      { key: "anBordado", label: "Bordado", icon: IcoBordado, desc: "Bordado por peça (valor terceirizado médio do mês): folha, freelancers, insumo e peças bordadas dentro" },
      { key: "anSublimacao", label: "Sublimação", icon: IcoPers, desc: "Custo do metro linear (equipamento, cabeças e insumos) e custo por peça de cada arte" },   // v923
      { key: "anDtf", label: "DTF", icon: IcoPers, desc: "Custo do metro linear (equipamento, cabeças, filme, tintas e cola) e custo por peça de cada arte" },   // v923
      { key: "anCostura", label: "Costura", icon: IcoCostura, desc: "Peças costuradas dentro por tipo, folha + freelancers e comparação com a facção" },
      { key: "anExpedicao", label: "Expedição", icon: IcoExped, desc: "Custo da expedição por peça" },
      { key: "anLogistica", label: "Logística", icon: IcoLog, desc: "Custo logístico por peça (folha da Matriz + custos da DRE do mês), cobrado na FPP sem o frete de entrega" },
    ] },
    { key: "estoqueGrp", label: "Estoque", icon: Boxes, pagina: true, desc: "Saldo de estoque e fichas de movimentação", filhos: [   // v1701 — abre direto no saldo
      { key: "artigosRegistrados", label: "Artigos registrados", icon: Database, perfis: ["FINANCEIRO", "ESTOQUE", ...PROD, ...OFICINAS], desc: "Todos os artigos cadastrados (catálogo, NF, FPP, manual), com ou sem saldo: usados nas FPPs e afins" },   // v1156
      { key: "pecasProntas", label: "Peças prontas", icon: Boxes, desc: "Estoque de peças prontas da loja NORT por depósito (SEDE/LOJA), com custo pela FPP e estoque mínimo" },   // v906
      { key: "fme", label: "FME", icon: ArrowLeftRight, perfis: ["FINANCEIRO", "ESTOQUE", ...PROD, ...OFICINAS], desc: "Saídas, retornos e ajustes por setor" },
    ] },
  ] },
  { key: "dados", label: "Dados", icon: Database, desc: "Cadastros: clientes, fornecedores, artigos, freelancers, terceirizados, notas fiscais, dados financeiros e uploads", filhos: [
    { key: "empresa", label: "Meridian", icon: Building2, perfis: ["FINANCEIRO", "ADMINISTRATIVO"], desc: "Dados da empresa e documentos de constituição (contrato social, cartão CNPJ, alvarás, certidões)" },   // v780 — #22
    { key: "clientes", label: "Clientes", icon: Building2, perfis: ["FINANCEIRO", "PCP", "COMPRAS", ...PROD, "COMERCIAL", "NORT"], desc: "Cadastro de clientes" },
    { key: "clientesNort", label: "Clientes NORT", icon: Users2, perfis: ["FINANCEIRO", "PCP", "COMPRAS", ...PROD, "COMERCIAL", "NORT"], desc: "Clientes finais da NORT: entram sozinhos pelos pedidos e preenchem o cliente no próximo pedido pelo nome ou CPF/CNPJ" },   // v1467
    { key: "fornecedores", label: "Fornecedores", icon: Truck, perfis: ["FINANCEIRO", "PCP", "COMPRAS", ...PROD], desc: "Fabricantes e seus CNPJs" },
    { key: "artigos", label: "Artigos", icon: Tags, perfis: ["FINANCEIRO", "PCP", "COMPRAS", ...PROD], desc: "Malhas, tecidos, aviamentos e outros" },
    { key: "itensKm", label: "Itens", icon: Database, perfis: ["FINANCEIRO", "PCP", "COMPRAS", ...PROD, "COMERCIAL"], desc: "Todos os itens cadastrados no KM com os detalhes: parâmetros de produção, NCM, GTIN e último preço (só leitura)" },   // v670
    { key: "itensPadrao", label: "Itens padrão", icon: Tags, perfis: ["FINANCEIRO", "PCP", "COMPRAS", ...PROD, "COMERCIAL"], desc: "Itens de alto giro ou padronizados por cliente: nome interno, nome NF, FPP, preço, NCM, layout e tabela de medidas" },   // v647
    { key: "freelancers", label: "Freelancers", icon: Users2, perfis: ["FINANCEIRO", "PCP", ...PROD], desc: "Quem presta serviço por diária: setor, PIX e capacidade" },
    { key: "terceirizados", label: "Terceirizados", icon: Truck, perfis: ["FINANCEIRO", "PCP", ...PROD], desc: "Facções e serviços: PIX, endereço e capacidade" },
    { key: "vendedores", label: "Vendedores", icon: Users2, desc: "Vendedores comissionados: dados, PIX e fechamento da comissão (mensal ou spot)" },   // v747
    { key: "artes", label: "Artes e layouts", icon: ImageIco, desc: "Layouts, artes de personalização e mockups do designer, guardados no Google Drive (uma pasta por pedido)" },   // v1003
    { key: "enderecosParticulares", label: "Endereços particulares", icon: IcoRota, desc: "Seus pontos de saída (casa, fábrica…) para calcular a hora de sair nas tarefas com endereço — só você vê" },   // v1043 — #101
    { key: "destinatarios", label: "Destinatários", icon: IcoRota, desc: "Locais das demandas de rota (fora dos cadastros de fornecedores, terceirizados e clientes)" },
    { key: "notasfiscais", label: "Notas fiscais", icon: Receipt, perfis: ["FINANCEIRO"], desc: "Registro geral das NFs de entrada e de saída, com filtros" },
    { key: "dadosfin", label: "Dados financeiros", icon: Landmark, perfis: ["FINANCEIRO"], desc: "Plano de contas, palavras-chave e senhas de PDF" },
    { key: "parceiros", label: "Parceiros", icon: Landmark, perfis: ["FINANCEIRO"], desc: "Factorings, FIDCs, gestoras e bancos: nome, CNPJ, contato, e-mail e área de atuação" },   // v1212
    { key: "tributario", label: "Tributário", icon: Receipt, perfis: ["FINANCEIRO"], desc: "Naturezas de operação, NCM dos produtos e emitente — dados para emitir a NF-e pelo Bling" },   // v628
    { key: "uploads", label: "Uploads", icon: FolderUp, perfis: [...GESTAO_TODOS, "RH"], desc: "Todos os documentos enviados ao sistema e backup diário" },
    { key: "integracoes", label: "Integrações", icon: KeyRound, desc: "PCP (token da API e endereços), agenda (API das tarefas), comprovantes (WhatsApp da empresa e atalho do iPhone), NORT e e-mail (Resend)" },   // v732 · v1032
  ] },
  { key: "usuarios", label: "Usuários", icon: Users2, perfis: ["FINANCEIRO"], desc: "Acessos, setores e permissões" },
];
// v170 — quem vê cada item do menu (tipo de usuário + permissões ligadas; master e diretoria veem tudo)
const T = (u, ...tipos) => tipos.includes(tipoDe(u));
// v1170 — sugestão #109: diretoria do setor comercial (Pedro) não vê compras (menu, telas e alertas de compra)
const comercialDir = (u) => !ehMasterU(u) && u?.setor === "COMERCIAL";
const PODE = {
  desenvolvimento: (u) => ehMasterU(u),
  usuarios: (u) => ehMasterU(u),
  integracoes: (u) => lancaPP(u),   // v732
  gestao: (u) => gerencial(u) || T(u, "COMERCIAL", "LIDER"),   // v1126 — PCP, compras e estoque não veem KPIs, metas e reuniões de gestão
  agenda: () => true,
  tarefas: () => true,
  comercial: (u) => temAlguma(u, "fpp", "proposta", "crm", "pedidoVenda"),
  financeiro: (u) => temAlguma(u, "contasPagar", "contasReceber", "docsFinanceiros"),
  movfiscal: (u) => temAlguma(u, "nfEntrada", "faturamento", "contasReceber"),
  faccoesPcp: (u) => temAlguma(u, "contasPagar"),   // v501
  demandas: (u) => gerencial(u) || T(u, "ADMINISTRATIVO"),
  rh: (u) => veRHCompleto(u) || tem(u, "docsRH") || tipoDe(u) === "ADMINISTRATIVO",   // v1355 — administrativo: documentos e calendário de obrigações
  pp: (u) => vePP(u),
  pic: (u) => !comercialDir(u) && (tem(u, "pic")),
  comprasCotacoes: (u) => !comercialDir(u) && (tem(u, "pic")),   // v478
  producao: (u) => gerencial(u) || T(u, "PRODUCAO", "LIDER") || tem(u, "pic") || vePP(u),   // v420 — gestão da produção
  comprasPedidos: (u) => !comercialDir(u) && (gerencial(u) || T(u, "PRODUCAO") || tem(u, "pic")),   // v404
  levantamento: (u) => !comercialDir(u) && (gerencial(u) || T(u, "PRODUCAO") || tem(u, "pic")),
  comprasCruzamento: (u) => !comercialDir(u) && (gerencial(u) || T(u, "PRODUCAO") || tem(u, "pic")),   // v415
  comprasAvulsas: (u) => !comercialDir(u) && (gerencial(u) || T(u, "PRODUCAO") || tem(u, "pic")),   // v468 — mesmo acesso de Pedidos
  comprasAtendidos: (u) => !comercialDir(u) && (gerencial(u) || T(u, "PRODUCAO") || tem(u, "pic")),
  oc: (u) => !comercialDir(u) && (gerencial(u) || T(u, "PRODUCAO")),
  devolucoes: (u) => gerencial(u) || T(u, "PRODUCAO"),   // v1086
  estoque: (u) => gerencial(u) || T(u, "PRODUCAO", "LIDER"),
  estoqueGrp: (u) => ["estoque", "fme", "artigosRegistrados", "pecasProntas"].some((k) => !!PODE[k]?.(u)),   // v1701 — a tela do Estoque é o saldo
  artigosRegistrados: (u) => gerencial(u) || T(u, "PRODUCAO", "LIDER"),   // v1156
  pecasProntas: (u) => gerencial(u) || T(u, "PRODUCAO", "LIDER", "COMPRAS", "NORT") || tem(u, "pic"),   // v906
  fme: (u) => tem(u, "fme"),
  anCorte: (u) => gerencial(u), anPersonalizacao: (u) => gerencial(u), anSilk: (u) => gerencial(u), anBordado: (u) => gerencial(u), anCostura: (u) => gerencial(u), anExpedicao: (u) => gerencial(u), anLogistica: (u) => gerencial(u), anSublimacao: (u) => gerencial(u), anDtf: (u) => gerencial(u),
  rota: () => true,
  destinatarios: () => true,   // v430
  enderecosParticulares: () => true,   // v1043 — #101
  artes: () => true,   // v1003
  empresa: (u) => gerencial(u) || T(u, "FINANCEIRO", "ADMINISTRATIVO"),   // v780
  documentacao: (u) => gerencial(u) || T(u, "FINANCEIRO", "ADMINISTRATIVO"),   // v780
  vendedores: (u) => gerencial(u) || lancaPP(u) || T(u, "FINANCEIRO", "ADMINISTRATIVO", "COMERCIAL"),   // v747
  clientes: (u) => gerencial(u) || T(u, "COMERCIAL", "PRODUCAO", "ADMINISTRATIVO", "FINANCEIRO"),
  clientesNort: (u) => gerencial(u) || T(u, "COMERCIAL", "PRODUCAO", "ADMINISTRATIVO", "FINANCEIRO", "NORT"),   // v1467
  fornecedores: (u) => gerencial(u) || T(u, "PRODUCAO", "ADMINISTRATIVO"),
  artigos: (u) => gerencial(u) || T(u, "PRODUCAO", "ADMINISTRATIVO"),
  itensKm: (u) => gerencial(u) || T(u, "PRODUCAO", "ADMINISTRATIVO", "COMERCIAL"),   // v670
  itensPadrao: (u) => gerencial(u) || T(u, "PRODUCAO", "ADMINISTRATIVO", "COMERCIAL"),   // v654 — faltava (o menu não mostrava Itens padrão)
  freelancers: (u) => gerencial(u) || T(u, "PRODUCAO", "ADMINISTRATIVO", "FINANCEIRO"),
  terceirizados: (u) => gerencial(u) || T(u, "PRODUCAO", "ADMINISTRATIVO", "FINANCEIRO"),
  notasfiscais: (u) => temAlguma(u, "nfEntrada", "contasPagar", "contasReceber", "faturamento"),
  dadosfin: (u) => temAlguma(u, "docsFinanceiros", "contasPagar", "contasReceber"),
  tributario: (u) => temAlguma(u, "docsFinanceiros", "contasPagar", "contasReceber"),   // v629
  parceiros: (u) => temAlguma(u, "docsFinanceiros", "contasPagar", "contasReceber"),   // v1224
  uploads: () => true,
};
function menuDoUsuario(u) {
  if (soEstoque(u)) return [   // v1197 — usuário estoque: só a guia Estoque
    { key: "estoqueGrp", label: "Estoque", icon: Boxes, pagina: true, desc: "Saldo de estoque e fichas de movimentação", filhos: [
      { key: "artigosRegistrados", label: "Artigos registrados", icon: Database, desc: "Todos os artigos cadastrados, com ou sem saldo" },
      { key: "pecasProntas", label: "Peças prontas", icon: Boxes, desc: "Estoque de peças prontas da loja NORT por depósito" },
      { key: "fme", label: "FME", icon: ArrowLeftRight, desc: "Saídas, retornos e ajustes por setor" },
    ] },
  ];
  if (soTarefas(u)) return [   // v733 — só tarefas e agenda
    { key: "tarefas", label: "Minhas tarefas", icon: ListTodo, desc: "Suas tarefas" },
    { key: "agenda", label: "Agenda", icon: IcoAgenda, desc: "Sua agenda" },
    { key: "enderecosParticulares", label: "Endereços particulares", icon: IcoRota, desc: "Seus pontos de saída para as tarefas com endereço" },   // v1043
  ];
  const f = (l) => l.map((n) => (n.filhos ? { ...n, filhos: f(n.filhos) } : n)).filter((n) => (n.pagina ? !!PODE[n.key]?.(u) : n.filhos ? n.filhos.length > 0 : !!PODE[n.key]?.(u)));
  return f(MENU);
}
const folhas = (l) => l.flatMap((n) => (n.filhos ? [...(n.pagina ? [n.key] : []), ...folhas(n.filhos)] : [n.key]));
// caminho (lista de nós) até a chave
function caminhoMenu(lista, key, acc = []) {
  for (const n of lista) {
    if (n.key === key) return [...acc, n];
    if (n.filhos) { const r = caminhoMenu(n.filhos, key, [...acc, n]); if (r) return r; }
  }
  return null;
}

// sessão do usuário logado (guardada no navegador)
function lerSessao() {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(localStorage.getItem("ce_user") || "null"); } catch { return null; }
}
function sessaoId() { return lerSessao()?.id || null; }

let _ultimoTitulo = null;   // v835 — título da guia do navegador definido pela tela (as guias internas refinam)
// v1451 — a tela só monta no navegador: o HTML do servidor (sem sessão, fuso UTC) divergia do primeiro desenho do cliente
//   e o React acusava erro de hidratação (#418/#423/#425) a cada carga
export default function Home() {
  const [montado, setMontado] = useState(false);
  useEffect(() => { setMontado(true); }, []);
  return montado ? <HomeApp /> : null;
}
function HomeApp() {
  useEffect(() => { instalarAtualizacaoAuto(); instalarAvisoVersao(); }, []);   // v1412 aviso de versão nova   // v1376
  const [user, setUser] = useState(null);
  const [carregouSessao, setCarregouSessao] = useState(false);
  const [view, setView] = useState("gestao");
  const viewAnt = useRef(null); const viewAtual = useRef("gestao");   // v944 — tela anterior (Voltar da Agenda, Notificações, Mensagens e Tarefas)
  useEffect(() => { if (viewAtual.current !== view) { viewAnt.current = viewAtual.current; viewAtual.current = view; } }, [view]);
  const [pedidoAgenda, setPedidoAgenda] = useState(null);   // v592 — botões Agenda / Mês do topo no celular
  const [modoAgenda, setModoAgenda] = useState("semana");
  const [finInicial, setFinInicial] = useState(null);   // v219: Gestão → Matriz de custos direto
  const [gestaoInicial, setGestaoInicial] = useState(null);
  const [fppInicial, setFppInicial] = useState(null);
  const [pedidoInicial, setPedidoInicial] = useState(null);   // v450 — tarefa FATURAR → abre o pedido na Gestão da produção
  const [ppEdit, setPpEdit] = useState(null);   // v728 — editar o pedido (tela de lançamento) a partir do card do pedido em produção
  const [rotaInicial, setRotaInicial] = useState(null);       // v450 — tarefa PROGRAMAR ENTREGA → demanda de rota preenchida   // v420   // v220: Matriz → Metas da Gestão direto
  useEffect(() => { if (view !== "financeiro") setFinInicial(null); if (view !== "gestao") setGestaoInicial(null); if (view !== "comercial") setFppInicial(null); }, [view]);   // v513 — FPP aberta de fora não reabre sozinha
  // v365 — outras telas pedem para abrir o contas a pagar/receber já filtrado (ex.: NF lançada pela crítica do movimento fiscal)
  useEffect(() => {
    const f = (e) => { const d = e.detail || {}; if (d.v === "pagrec") { setFinInicial({ v: "pagrec", rec: d.rec || null, t: Date.now() }); setView("financeiro"); }
      if (d.v === "fpp" && d.fppId) { setFppInicial({ id: d.fppId, voltar: d.voltar || null, t: Date.now() }); setView("comercial"); }
      if (d.v === "pedido" && d.numero) { setPedidoInicial({ numero: d.numero, t: Date.now() }); setView("producao"); }
      if (d.v === "editarPedido" && (d.ppId || d.novo)) setPpEdit({ ppId: d.ppId || null, numero: d.numero || null, nort: d.nort || null, t: Date.now() });   // v729 — novo: Lançar pedido da Produção
      if (d.v === "reuniao") { setGestaoInicial({ v: "reunioes", mes: d.mes || null, t: Date.now() }); setView("gestao"); }   // v785 — tarefa da reunião → apresentação
      if (d.v === "rota" && d.nova) { setRotaInicial({ ...d.nova, t: Date.now() }); setView("rota"); } };   // v420 — Gestão da produção → editar a FPP
    window.addEventListener("ce:ir", f); return () => window.removeEventListener("ce:ir", f);
  }, []);
  const [tab, setTab] = useState("lista");
  useEffect(() => { try { sessionStorage.setItem("ce_tab", tab); } catch {} }, [tab]);   // v490
  const [collapsed, setCollapsed] = useState(false);
  const mobile = useMobile();   // v550 — no celular o menu vira gaveta sobre a tela e começa fechado
  const gaveta = useGaveta();   // v882 — iPad: menu em gaveta também
  useEffect(() => { if (gaveta) setCollapsed(true); }, [gaveta, view]);   // v885 — trocar de tela (inclusive por atalho) fecha a gaveta
  const [perfilAberto, setPerfilAberto] = useState(false);
  const [badgeTick, setBadgeTick] = useState(0);
  const [resetTick, setResetTick] = useState(0);   // clicar no título remonta o módulo na tela inicial dele
  const bumpBadges = () => setBadgeTick((x) => x + 1);

  const [tokenReset, setTokenReset] = useState(null);   // v167 — link "redefinir senha" do e-mail
  // v490 — ao atualizar a página, volta para a tela em que estava (guardada nesta aba do navegador)
  useEffect(() => { try { const v = sessionStorage.getItem("ce_view"); if (v) setView(v); const t = sessionStorage.getItem("ce_tab"); if (t) setTab(t);
    const sp = new URLSearchParams(window.location.search), q = sp.get("v"); if (q === "agenda") { setView("agenda"); window.history.replaceState(null, "", "/"); }
    if (q === "pedido" && sp.get("numero")) { setPedidoInicial({ numero: sp.get("numero"), t: Date.now() }); setView("producao"); window.history.replaceState(null, "", "/"); }   // v828 — "conferir origem" da conta
    if (q === "fpp" && Number(sp.get("id"))) { setFppInicial({ id: Number(sp.get("id")), t: Date.now() }); setView("comercial"); window.history.replaceState(null, "", "/"); }   // v1089 — FPP em nova guia (Compras)
    if (q === "matriz") { setFinInicial({ v: "matriz", id: Number(sp.get("id")) || null, t: Date.now() }); setView("financeiro"); window.history.replaceState(null, "", "/"); }   // v1011 — link da reunião abre a Matriz em outra guia
    if (q === "fornecedores") { setView("fornecedores"); window.history.replaceState(null, "", "/"); }   // v1154 — cadastro de fornecedores em outra guia (entrada manual)
    if (q === "rota") { setView("rota"); if (sp.get("demanda")) sessionStorage.setItem("ce_abrir_demanda", `${sp.get("demanda")}|${sp.get("data") || ""}`); window.history.replaceState(null, "", "/"); } } catch {} }, []);   // v725 — link da demanda (PCP) abre a rota   // v551 — notificação abre a agenda
  useEffect(() => { try { sessionStorage.setItem("ce_view", view); } catch {} }, [view]);
  useEffect(() => { if (view === "pp") setView("producao"); }, [view]);   // v729 — a guia Lançar pedido saiu: o lançamento é pela Produção
  // v565 — no celular o sistema abre direto na agenda (uma vez por aba: depois volta para a tela em que estava)
  useEffect(() => {
    if (!user?.id) return;
    if (soEstoque(user)) return;   // v1197
    if (soTarefas(user)) { try { if (!sessionStorage.getItem("ce_tar_ini")) { sessionStorage.setItem("ce_tar_ini", "1"); setView("tarefas"); } } catch {} return; }   // v733
    try { if (window.innerWidth < 768 && !sessionStorage.getItem("ce_mob_ini")) { sessionStorage.setItem("ce_mob_ini", "1"); setView("agenda"); } } catch {}
  }, [user?.id]);
  useEffect(() => {
    setUser(lerSessao()); setCarregouSessao(true);
    try { setTokenReset(new URLSearchParams(window.location.search).get("redefinir")); } catch {}
  }, []);
  // v167 — atualiza a sessão com o cadastro atual (setor, chave Diretoria, bloqueio)
  useEffect(() => {
    if (!user?.id) return;
    // v901 — confere de novo a cada minuto e ao voltar para a aba: usuário inativado pelo master sai na hora
    const conferir = () => fetch(`/api/usuarios/${user.id}`).then((r) => (r.ok ? r.json() : null)).then((u) => {
      if (!u) return;
      if (!u.ativo) { localStorage.removeItem("ce_user"); setUser(null); return; }
      if (lerSessao()?.login && u.login !== lerSessao().login) { localStorage.removeItem("ce_user"); setUser(null); return; }   // v1774 — login trocado (cadastro passou para outra pessoa): sai deste aparelho
      const mudou = ["setor", "isMaster", "diretoria", "nome", "sobrenome", "email", "login"].some((k) => u[k] !== user[k]) || JSON.stringify(u.permissoes ?? null) !== JSON.stringify(user.permissoes ?? null);
      if (mudou || lerSessao()?.senha) { localStorage.setItem("ce_user", JSON.stringify(u)); setUser(u); }
    }).catch(() => {});
    conferir();
    const t = setInterval(conferir, 60000);
    const vis = () => { if (document.visibilityState === "visible") conferir(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [user?.id]);

  const entrar = (u) => { localStorage.setItem("ce_user", JSON.stringify(u)); setUser(u); setView(soEstoque(u) ? "estoqueGrp" : soTarefas(u) ? "tarefas" : u.setor === "RH" && !u.isMaster ? "rh" : "gestao"); try { sessionStorage.setItem("ce_tar_ini", "1"); } catch {} };
  const sair = () => { fetch("/api/login", { method: "DELETE" }).catch(() => {}); localStorage.removeItem("ce_user"); setUser(null); };
  const atualizarUser = (u) => { localStorage.setItem("ce_user", JSON.stringify(u)); setUser(u); };

  if (!carregouSessao) return null;
  if (tokenReset) return <RedefinirSenha token={tokenReset} onFim={() => { try { window.history.replaceState(null, "", window.location.pathname); } catch {} setTokenReset(null); }} />;
  if (!user) return <Login onEntrar={entrar} />;
  // v452 — motorista (setor Logística, sem chave master/diretoria) vê só o app da rota dele
  if (user.setor === "LOGISTICA" && !user.isMaster && !user.diretoria) return <MotoristaApp user={user} onSair={sair} />;
  // v699 — usuário do portal do cliente (ex.: Loja Way): só o lançamento reduzido e os pedidos do próprio cliente
  if (user.setor === "CLIENTE") return <PortalCliente user={user} onSair={sair} tamanhos={TAMANHOS} />;

  const masterReal = ehMasterU(user);              // v170 — só a chave "Usuário master": gerencia usuários e permissões
  const diretor = ehDiretor(user);                 // chave Diretoria: todos os painéis e funções
  const master = veFinanceiro(user);               // painéis gerenciais e valores (master e diretoria)
  const tipo = tipoDe(user);
  const perfil = masterReal ? "FINANCEIRO" : diretor && user.setor !== "COMERCIAL" ? "DIRETORIA" : user.setor;   // v1170 — diretoria comercial recebe os alertas do comercial   // usado por alertas e FME
  const menu = menuDoUsuario(user);
  const liberadas = folhas(menu);
  const pode = (k) => liberadas.includes(k);
  // tela que o usuário não tem: vai para a primeira que ele tem
  if (!(soEstoque(user) ? [] : ["mensagens", "notificacoes", "agenda", "tarefas"]).concat(...(pode("gestao") ? [["sistemas", "portalWay", "portalNort"]] : [])).includes(view) && !pode(view) && !caminhoMenu(menu, view)?.length) setTimeout(() => setView(pode("gestao") ? "gestao" : tipo === "RH" && pode("rh") ? "rh" : liberadas[0] || "agenda"), 0);
  if (view === "estoque") setTimeout(() => setView("estoqueGrp"), 0);   // v1701 — o saldo é a tela do Estoque
  const inicio = soEstoque(user) ? "estoqueGrp" : soTarefas(user) ? "tarefas" : perfil === "RH" ? "rh" : "gestao";   // v733
  const caminho = caminhoMenu(menu, view) || [];
  const podeDemo = masterReal || diretor || pode("financeiro") || pode("gestao");   // v636 — chave do modo demonstração
  const noAtual = caminho[caminho.length - 1];
  // v833 — guia do navegador mostra a tela atual: "ERP Meridian - Agenda"
  if (typeof document !== "undefined") { const nomeTela = noAtual?.label || { notificacoes: "Notificações", mensagens: "Mensagens", agenda: "Agenda", tarefas: "Tarefas" }[view] || ""; const tt = nomeTela ? `ERP Meridian - ${nomeTela}` : "ERP Meridian"; window.__ceTituloBase = tt; if (_ultimoTitulo !== tt) { _ultimoTitulo = tt; document.title = tt; } }   // v835 — só ao trocar de tela: a guia interna (ex.: Contas a pagar) pode refinar   // (sem hook: fica depois dos retornos antecipados)
  const ir = (k) => { setView(k); setTab("lista"); };
  const fasesCompras = FASES_COMPRAS.map(([k]) => k).filter((k) => pode(k));   // v415
  // clicar em qualquer parte do caminho volta para a tela inicial daquele módulo
  const irInicio = (k) => { setView(k); setTab("lista"); setResetTick((t) => t + 1); };
  // v944/v1229 — destino do Voltar: sobe um nível no menu; fora do menu volta para a tela anterior
  const paiVoltar = () => caminho.length > 1 ? caminho[caminho.length - 2].key : !caminho.length && ["notificacoes", "mensagens", "agenda", "tarefas"].includes(view) && view !== inicio ? (viewAnt.current && viewAnt.current !== view ? viewAnt.current : inicio) : null;
  const money = (v) => (master ? `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "•••••");

  // v561 — caminho da tela (cabeçalho): no celular vai para a 2ª linha
  const migalha = (
            <div className={`font-semibold flex items-center gap-1 ${mobile ? "min-w-0 overflow-x-auto whitespace-nowrap" : ""}`}>
              {caminho.length && fasesCompras.includes(view) ? (
                // v416 — fases de compras no próprio cabeçalho: a atual em negrito, as demais normais
                <>
                  {caminho.slice(0, -1).map((n) => (
                    <React.Fragment key={n.key}>
                      <button onClick={() => irInicio(n.key)} className="hover:underline font-normal" style={{ color: C.sub }}>{n.label}</button>
                      <ChevronRight size={14} style={{ color: C.sub }} />
                    </React.Fragment>
                  ))}
                  {FASES_COMPRAS.filter(([k]) => fasesCompras.includes(k)).map(([k, l], i) => (
                    <React.Fragment key={k}>
                      {i > 0 && <ChevronRight size={14} style={{ color: C.sub }} />}
                      <button onClick={() => k !== view && ir(k)} className={`hover:underline ${k === view ? "font-bold" : "font-normal"}`}
                        style={{ color: k === view ? C.text : C.sub }}>{l}</button>
                    </React.Fragment>
                  ))}
                </>
              ) : caminho.length ? caminho.map((n, i) => (
                <React.Fragment key={n.key}>
                  {i > 0 && <ChevronRight size={14} style={{ color: C.sub }} />}
                  <button onClick={() => irInicio(n.key)} title="Voltar ao início desta página"
                    className={`hover:underline ${i < caminho.length - 1 ? "font-normal" : "font-semibold"}`}
                    style={{ color: i < caminho.length - 1 ? C.sub : C.text }}>{n.label}</button>
                </React.Fragment>
              )) : (view === "notificacoes" ? "Notificações" : view === "mensagens" ? "Mensagens" : view === "agenda" ? "Agenda" : view === "tarefas" ? "Tarefas" : view === "sistemas" ? "Sistemas do grupo" : view === "portalWay" ? "Portal Way" : "")}
              {/* v907 — botão S: sistemas do grupo (PCP, CRM, dashboard NORT) */}
              {view === "gestao" && pode("gestao") && <button onClick={() => setView("sistemas")} title="Sistemas do grupo Meridian (PCP, CRM, NORT)"
                className="ml-2 flex items-center justify-center rounded-md font-extrabold text-xs" style={{ width: 24, height: 24, background: "#0C2342", color: "#7DD3FC", boxShadow: "0 0 10px rgba(59,130,246,.55)" }}>S</button>}
            </div>
  );
  return (
    <div style={{ background: C.bg, color: C.text, height: "100dvh", overflow: "hidden", fontFamily: "Montserrat, system-ui, sans-serif" }} className="flex text-sm">
      {gaveta && !collapsed && <div onClick={() => setCollapsed(true)} className="fixed inset-0 z-40 ce-fundo-gaveta" style={{ background: "rgba(0,30,65,.45)" }} />}
      <div className={`shrink-0 h-full transition-all duration-300 ease-in-out overflow-hidden ${gaveta ? "fixed left-0 top-0 z-50 shadow-2xl" : ""}`} style={{ width: collapsed ? 0 : gaveta ? "min(280px, 85vw)" : 240 }}>
      <aside data-demo-livre style={{ background: C.sidebar, width: gaveta ? "min(280px, 85vw)" : 240 }} className="h-full flex flex-col">
        <div className="flex items-center shrink-0" style={{ borderBottom: `1px solid ${C.sidebarLine}` }}>
          <button onClick={() => irInicio(inicio)} className="px-4 py-4 flex items-center flex-1" style={{ background: C.sidebar }}>
            <img src="/meridian-logo.svg" alt="MERIDIAN" style={{ height: 24, width: "auto" }} />
          </button>
          <SeloVersao />
          <button onClick={() => setCollapsed(true)} title="Recolher menu"
            className="px-3 py-4 flex items-center justify-center" style={{ color: C.sidebarSub }}>
            <ChevronLeft size={20} />
          </button>
        </div>
        <nav className="flex-1 py-2 overflow-y-auto scroll-escuro">
          <MenuArvore itens={menu} view={view} caminho={caminho} ir={(k) => { irInicio(k); if (gaveta) setCollapsed(true); }} />
        </nav>
        {/* v706 — Sair no rodapé do menu lateral (computador e celular) */}
        <div className="px-3 py-2.5 shrink-0 flex items-center gap-2" style={{ borderTop: `1px solid ${C.sidebarLine}` }}>
          <span className="text-xs flex-1 truncate" style={{ color: C.sidebarSub }}>{user.nome} · Sistema de Gestão</span>
          <button onClick={sair} title="Sair do sistema" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0"
            style={{ color: "#fff", border: `1px solid ${C.sidebarLine}`, background: "rgba(255,255,255,.06)" }}><LogOut size={14} /> Sair</button>
        </div>
      </aside>
      </div>

      <main className="flex-1 flex flex-col min-w-0">
        <ModoDemo tudo={["gestao", "financeiro", "comercial", "rh"].includes(caminho[0]?.key)} />   {/* v636 */}
        {mobile ? (
          /* v561 — celular: cabeçalho em duas linhas, mais alto, com a Agenda em destaque e a foto maior */
          <header data-demo-livre className="flex flex-col px-2 pt-2 pb-1.5 gap-1.5" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel }}>
            <div className="flex items-center gap-2">
              <button onClick={() => setCollapsed(false)} title="Menu" className="flex items-center justify-center rounded-lg shrink-0" style={{ background: C.sidebar, color: "#fff", width: 40, height: 40 }}>
                <ChevronRight size={22} />
              </button>
              <button onClick={() => { setView("agenda"); setPedidoAgenda((x) => ({ modo: "semana", n: (x?.n || 0) + 1 })); }} className="flex items-center gap-1.5 px-3 rounded-lg font-semibold text-sm shrink-0"
                style={{ height: 40, background: view === "agenda" && modoAgenda !== "mes" ? "#4573D2" : "#EAF0FB", color: view === "agenda" && modoAgenda !== "mes" ? "#fff" : "#4573D2" }}>
                <IcoAgenda size={18} /> Agenda
              </button>
              {/* v592 — atalho para a agenda mensal */}
              <button onClick={() => { setView("agenda"); setPedidoAgenda((x) => ({ modo: "mes", n: (x?.n || 0) + 1 })); }} className="flex items-center gap-1.5 px-3 rounded-lg font-semibold text-sm shrink-0"
                style={{ height: 40, background: view === "agenda" && modoAgenda === "mes" ? "#4573D2" : "#EAF0FB", color: view === "agenda" && modoAgenda === "mes" ? "#fff" : "#4573D2" }}>
                <CalendarRange size={18} /> Mês
              </button>
              <div className="flex-1" />
              <TopoUsuario mobile user={user} perfil={perfil} badgeTick={badgeTick} tela={noAtual?.label || view}
                onAbrirPerfil={() => setPerfilAberto(true)} onSair={sair}
                onIrNotificacoes={() => setView("notificacoes")} onIrMensagens={() => setView("mensagens")} demo={podeDemo} />
            </div>
            <div className="flex items-center gap-2 px-1"><div className="text-sm flex-1 min-w-0">{migalha}</div><SugestaoBotao user={user} tela={noAtual?.label || view} /></div>
          </header>
        ) : (
        <header data-demo-livre className={`flex items-center justify-between ${mobile ? "px-2 py-1 gap-1" : "px-5 py-1.5"}`} style={{ borderBottom: `1px solid ${C.line}`, background: C.panel }}>   {/* v385 — mais baixa */}
          <div className="flex items-center gap-2 min-w-0">
            {collapsed && (
              <button onClick={() => setCollapsed(false)} title="Expandir menu"
                className="flex items-center justify-center rounded shrink-0" style={{ background: C.sidebar, color: "#fff", padding: mobile ? 8 : 4 }}>
                <ChevronRight size={mobile ? 20 : 18} />
              </button>
            )}
            {!mobile && migalha}
          </div>
          <div className="flex items-center gap-3">
            <TopoUsuario user={user} perfil={perfil} badgeTick={badgeTick} tela={noAtual?.label || view}
              onAbrirPerfil={() => setPerfilAberto(true)} onSair={sair}
              onIrNotificacoes={() => setView("notificacoes")} onIrMensagens={() => setView("mensagens")} onIrAgenda={() => setView("agenda")} agendaAtiva={view === "agenda"} demo={podeDemo} />
          </div>
        </header>
        )}

        <div className={`ce-conteudo flex-1 overflow-auto ${mobile ? "px-2 py-2" : gaveta ? "px-3 py-3" : "px-5 py-3"}`}>
          <div key={`${view}-${resetTick}`} className="anim-entrar">
          {/* v944 — Voltar em todas as telas (como o do Financeiro): sobe um nível no menu; fora do menu volta para a tela anterior */}
          {(() => {
            const pai = paiVoltar();
            if (view === "agenda") return null;   // v1229 — a Agenda ocupa a tela toda (cobria o botão): o Voltar fica no cabeçalho dela
            return pai && <button onClick={() => irInicio(pai)} className="flex items-center gap-1 mb-2 px-2 py-0.5 rounded text-[13px]" style={{ color: "#001E41" }}><IcoVoltar size={14} /> Voltar</button>;
          })()}
          {noAtual?.filhos && !noAtual.pagina && <CardsGrupo grupo={noAtual} ir={ir} user={user} />}
          {view === "compras" && (pode("pic") || pode("comprasPedidos")) && <PainelCompras ir={ir} />}   {/* v486 */}
          {view === "sistemas" && pode("gestao") && <Sistemas user={user} onVoltar={() => setView("gestao")} onPortal={(k) => setView(k === "PORTAL_NORT" ? "portalNort" : "portalWay")} />}
          {view === "portalWay" && pode("gestao") && <PortalInterno user={user} tamanhos={TAMANHOS} Portal={PortalCliente} onVoltar={() => setView("sistemas")} />}
          {view === "portalNort" && pode("gestao") && <PortalInterno nort user={user} tamanhos={TAMANHOS} Portal={PortalCliente} onVoltar={() => setView("sistemas")} />}   {/* v1083 */}
          {view === "gestao" && pode("gestao") && <Gestao key={gestaoInicial?.t || "ges"} telaInicial={gestaoInicial} user={user} master={master} money={money} irMatriz={pode("financeiro") && gerencial(user) ? (id) => { setFinInicial({ v: "matriz", id: typeof id === "number" ? id : null, t: Date.now() }); setView("financeiro"); } : null} />}
          {view === "rh" && pode("rh") && <Rh user={user} />}
          {view === "movfiscal" && pode("movfiscal") && <MovimentoFiscal user={user} componentes={COMPONENTES} veVal={veValoresPP(user)} />}
          {view === "faccoesPcp" && pode("faccoesPcp") && <FaccoesPcp user={user} />}
          {view === "demandas" && pode("demandas") && <DemandasAdm user={user} master={master} />}
          {view === "rota" && pode("rota") && <Rotas user={user} nova={rotaInicial} />}
          {view === "destinatarios" && pode("destinatarios") && <Destinatarios user={user} />}
          {view === "artes" && pode("artes") && <ArtesLayouts user={user} />}   {/* v1003 */}
          {view === "empresa" && pode("empresa") && <EmpresaMeridian user={user} />}
          {view === "documentacao" && pode("documentacao") && <Acervo user={user} area="ADM" />}
          {view === "pedidos" && <Pedidos tab={tab} setTab={setTab} money={money} />}
          {view === "comercial" && pode("comercial") && <Comercial key={fppInicial?.t || "com"} user={user} master={master || tipo === "COMERCIAL"} fppInicial={fppInicial} componentes={COMPONENTES} />}
          {view === "financeiro" && pode("financeiro") && <Financeiro key={finInicial?.t || "fin"} user={user} telaInicial={finInicial} irMetas={pode("gestao") ? (ano) => { setGestaoInicial({ v: "metas", ano, t: Date.now() }); setView("gestao"); } : null} />}
          {view === "fabrica" && <Producao />}
          {ppEdit && <div className="fixed inset-0 z-[45] overflow-auto p-4 md:p-6" style={{ background: C.bg }}>
            <PedidoEditor key={ppEdit.t} ppId={ppEdit.ppId} nort={ppEdit.nort} podeLancar={lancaPP(user)} veVal={veValoresPP(user)} uid={user?.id} componentes={COMPONENTES} tamanhos={TAMANHOS} imprimir={imprimirPP}
              onVoltar={(num) => { const n = num || ppEdit.numero; setPpEdit(null); if (n) setTimeout(() => window.dispatchEvent(new CustomEvent("ce:ir", { detail: { v: "pedido", numero: n } })), 0); }} />
          </div>}
          {view === "producao" && pode("producao") && <ProducaoGestao user={user} ir={ir} atalhos={(noAtual?.filhos || [])} abrirPedido={pedidoInicial} componentes={COMPONENTES} veVal={veValoresPP(user)} />}
          {view === "comprasPedidos" && pode("comprasPedidos") && <ComprasPedidos user={user} veValores={veValoresPP(user)} />}
          {view === "levantamento" && pode("levantamento") && <Levantamento key="lev" user={user} veValores={veValoresPP(user)} irCruzar={() => ir("comprasCruzamento")} />}
          {view === "comprasCruzamento" && pode("comprasCruzamento") && <Levantamento key="cruz" fase="cruzamento" user={user} veValores={veValoresPP(user)} irPic={() => ir("pic")} />}
          {view === "comprasAtendidos" && pode("comprasAtendidos") && <Atendidos user={user} />}
          {view === "comprasAvulsas" && pode("comprasAvulsas") && (   // v468 — card próprio em Compras
            <div>
              <div className="text-lg font-bold mb-3" style={{ color: C.navy }}>Compras avulsas</div>
              <PainelCompras ir={ir} soAvulsas acoes={<Avulsas user={user} soBotao />} />   {/* v502 — uma lista só; o botão fica no canto */}
            </div>
          )}
          {view === "pic" && pode("pic") && <PicCompras user={user} />}   {/* v469 */}
          {view === "comprasCotacoes" && pode("comprasCotacoes") && <Cotacoes user={user} />}
          {view === "oc" && pode("oc") && <OrdensCompra user={user} />}
          {view === "devolucoes" && pode("devolucoes") && <Devolucoes user={user} />}   {/* v1086 */}
          {view === "estoqueGrp" && pode("estoqueGrp") && <EstoqueInicio grupo={noAtual} ir={ir} user={user} perfil={perfil} money={money} master={master} />}
          {view === "artigosRegistrados" && pode("artigosRegistrados") && <Estoque money={money} master={master} registrados />}
          {view === "pecasProntas" && pode("pecasProntas") && <PecasProntas user={user} veVal={master} />}
          {view === "clientesNort" && pode("clientesNort") && <ClientesNort user={user} />}
          {view === "fme" && pode("fme") && <FME user={user} perfil={perfil} />}
          {view === "anCorte" && pode("anCorte") && <AnaliseCorte key="CORTE" user={user} setor="CORTE" />}
          {view === "anPersonalizacao" && pode("anPersonalizacao") && <AnalisePersonalizacao user={user} />}
          {view === "anSilk" && pode("anSilk") && <AnaliseCorte key="silk" user={user} setor="SILK" />}
          {view === "anBordado" && pode("anBordado") && <AnaliseCorte key="bordado" user={user} setor="BORDADO" />}
          {view === "anCostura" && pode("anCostura") && <AnaliseCorte key="COSTURA" user={user} setor="COSTURA" />}
          {view === "anExpedicao" && pode("anExpedicao") && <AnaliseCorte key="EXPEDICAO" user={user} setor="EXPEDICAO" />}
          {view === "anLogistica" && pode("anLogistica") && <AnaliseLogistica user={user} />}
          {view === "anSublimacao" && pode("anSublimacao") && <CustoImpressao key="SUB" user={user} tipo="SUBLIMACAO" />}
          {view === "anDtf" && pode("anDtf") && <CustoImpressao key="DTF" user={user} tipo="DTF" />}
          {["clientes", "fornecedores", "artigos"].includes(view) && <BancoDados key={view} abaFixa={view} master={master} money={money} perfil={perfil} />}
          {view === "freelancers" && <Prestadores key="free" user={user} tipo="FREELANCER" />}
          {view === "vendedores" && pode("vendedores") && <Vendedores user={user} />}
          {view === "enderecosParticulares" && <EnderecosParticulares user={user} />}
          {view === "terceirizados" && <Prestadores key="terc" user={user} tipo="TERCEIRIZADO" />}
          {view === "notasfiscais" && pode("notasfiscais") && <NfRegistro user={user} />}
          {view === "dadosfin" && pode("dadosfin") && <DadosFinanceiros user={user} />}
          {view === "itensKm" && pode("itensKm") && <ItensKm user={user} componentes={COMPONENTES} />}
          {view === "itensPadrao" && pode("itensPadrao") && <ItensPadrao user={user} componentes={COMPONENTES} />}
          {view === "parceiros" && pode("parceiros") && <Parceiros user={user} />}
          {view === "tributario" && pode("tributario") && <Tributario user={user} tiposPeca={Object.keys(COMPONENTES)} />}
          {view === "uploads" && pode("uploads") && <Uploads user={user} />}
          {view === "usuarios" && masterReal && <Usuarios master={masterReal} />}
          {view === "integracoes" && pode("integracoes") && <Integracoes user={user} />}
          {view === "desenvolvimento" && masterReal && <Desenvolvimento user={user} />}
          {view === "agenda" && <Agenda user={user} pedidoModo={pedidoAgenda} onModo={setModoAgenda} onVoltar={paiVoltar() ? () => irInicio(paiVoltar()) : null} />}
          {view === "tarefas" && <Tarefas user={user} />}
          {view === "notificacoes" && <Notificacoes user={user} perfil={perfil} onIrEstoque={() => setView("estoqueGrp")} onMudou={bumpBadges} />}
          {view === "mensagens" && <Mensagens user={user} onMudou={bumpBadges} />}
          </div>
        </div>
      </main>
      {perfilAberto && (
        <UsuarioModal usuario={user} self onClose={() => setPerfilAberto(false)}
          onSavedUser={(u) => { atualizarUser(u); setPerfilAberto(false); }} />
      )}
    </div>
  );
}

/* ===== Menu lateral em árvore ===== */
function MenuArvore({ itens, view, caminho, ir, nivel = 0 }) {
  const abertos = new Set(caminho.map((n) => n.key));
  const [extra, setExtra] = useState({}); // grupos abertos/fechados à mão
  return itens.map((n) => {
    const Ico = n.icon;
    const on = view === n.key;
    const noCaminho = abertos.has(n.key);
    const aberto = n.filhos && (extra[n.key] ?? noCaminho);
    return (
      <div key={n.key}>
        <div className="flex items-center" style={{ background: on ? "#0C2C52" : "transparent", borderLeft: on ? `3px solid ${C.accent}` : "3px solid transparent" }}>
          <button onClick={() => { ir(n.key); if (n.filhos) setExtra((e) => ({ ...e, [n.key]: true })); }}
            className="flex-1 flex items-center gap-3 py-2 transition-colors text-left"
            style={{ paddingLeft: 16 + nivel * 16, color: on ? C.accent : noCaminho ? "#fff" : C.sidebarSub, fontSize: nivel ? 13 : 14, fontWeight: nivel === 0 && noCaminho ? 600 : 400 }}>
            <Ico size={nivel ? 15 : 17} /> <span>{n.label}</span>
          </button>
          {n.filhos && (
            <button onClick={() => setExtra((e) => ({ ...e, [n.key]: !aberto }))} className="px-3 py-2" style={{ color: C.sidebarSub }} title={aberto ? "Recolher" : "Expandir"}>
              <ChevronDown size={14} style={{ transform: aberto ? "none" : "rotate(-90deg)", transition: "transform .15s" }} />
            </button>
          )}
        </div>
        {aberto && <MenuArvore itens={n.filhos} view={view} caminho={caminho} ir={ir} nivel={nivel + 1} />}
      </div>
    );
  });
}

/* ===== Tela de um grupo: cards das subabas ===== */
// v264 — Análises operacionais: quanto volta para a operação por peça (média dos últimos 3 meses com registro)
const SETOR_DO_CARD = { anCorte: "CORTE", anSilk: "SILK", anBordado: "BORDADO", anCostura: "COSTURA", anExpedicao: "EXPEDICAO", anLogistica: "LOGISTICA" };
const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const brlV = (v) => `R$ ${(Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// v297 — explicação do cálculo só sob demanda: "i" azul ao lado do valor abre uma janelinha flutuante
function InfoCalc({ children, claro }) {   // claro = cards escuros da direita (janela abre para a esquerda)
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    if (!aberto) return;
    const f = () => setAberto(false);
    const t = setTimeout(() => window.addEventListener("click", f), 0);
    return () => { clearTimeout(t); window.removeEventListener("click", f); };
  }, [aberto]);
  return (
    <span className="relative inline-flex align-middle ml-1.5" onClick={(e) => e.stopPropagation()}>
      <span role="button" tabIndex={0} title="Como é calculado" onClick={(e) => { e.stopPropagation(); setAberto((x) => !x); }}
        className="inline-flex items-center justify-center rounded-full text-[10px] font-bold cursor-pointer select-none"
        style={{ width: 16, height: 16, background: claro ? "#fff" : "#2E7CD6", color: claro ? "#2E7CD6" : "#fff", fontStyle: "italic", fontFamily: "Georgia, serif" }}>i</span>
      {aberto && (
        <span className="absolute z-50 rounded-lg shadow-xl p-3 text-[11px] leading-4 font-normal normal-case text-left anim-modal"
          style={{ top: 22, ...(claro ? { right: -8 } : { left: -8 }), width: 280, background: "#fff", color: C.text, border: `1px solid ${C.line}`, whiteSpace: "normal" }}>
          {children}
        </span>
      )}
    </span>
  );
}
function VoltaCard({ r }) {
  if (!r || !r.meses?.length) return <div className="mt-auto pt-3 text-[11px] w-full" style={{ borderTop: `1px solid ${C.line}`, color: C.sub }}>Contribuição bruta à operação: sem análise registrada.</div>;
  const meses = r.meses.map((m) => MES_CURTO[Number(m.slice(5, 7)) - 1]).join(", ");
  return (
    <div className="mt-auto pt-3 w-full" style={{ borderTop: `1px solid ${C.line}` }}>
      <div className="text-[10px] font-semibold uppercase whitespace-nowrap" style={{ color: C.sub }} title="Contribuição bruta à operação por peça">Contrib. bruta/peça</div>
      <div className="text-lg font-bold tabular-nums flex items-center" style={{ color: C.sidebar }}>{brlV(r.valor)}
        <InfoCalc>
          {r.base === "LOGISTICA" ? <>Valor cobrado na FPP por peça (folha + custos, sem frete entrega) · média de {r.meses.length} mês(es) ({meses}).</>
            : r.base === "SETOR" ? <>Custo real do setor (pessoal + freelancers) ÷ peças operadas · média de {r.meses.length} mês(es) ({meses}).</>
            : <>Valor de mercado × quantidade ÷ peças produzidas (expedidas) · {brlV(r.porPecaSetor)} por peça feita dentro · média de {r.meses.length} mês(es) ({meses}).</>}
        </InfoCalc>
      </div>
    </div>
  );
}
// v1701 — Estoque abre no saldo: atalhos compactos em cima (como no Financeiro) + Entrada manual e FME sem sair da tela
function EstoqueInicio({ grupo, ir, user, perfil, money, master }) {
  const [entManual, setEntManual] = useState(false);
  const [fme, setFme] = useState(null);   // { artigos, usuarios, fornecedores }
  const [tick, setTick] = useState(0);
  const [lix, setLix] = useState(false);   // v1702
  const [card, setCard] = useState(null);   // v1705 — FME em card PNG
  const abrirFme = async () => {
    const [a, u, fo] = await Promise.all(["/api/artigos", "/api/usuarios/lista", "/api/fornecedores"].map((x) => fetch(x, { cache: "no-store" }).then((r) => r.json()).catch(() => [])));
    setFme({ artigos: Array.isArray(a) ? a : [], usuarios: Array.isArray(u) ? u : [], fornecedores: Array.isArray(fo) ? fo : [] });
  };
  const Ico = grupo?.icon || Boxes;
  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        <div className="rounded-xl p-2.5" style={{ background: C.sidebar }}><Ico size={22} style={{ color: C.accent }} /></div>
        <div>
          <div className="text-lg font-bold" style={{ color: C.sidebar }}>Estoque</div>
          <div className="text-xs" style={{ color: C.sub }}>Saldo de estoque e fichas de movimentação</div>
        </div>
        <div className="ml-auto flex gap-2">   {/* v1704 — mesmo padrão dos botões Lançar pedido MERIDIAN/NORT */}
          <button onClick={abrirFme} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold" style={{ background: "#fff", color: "#344054", border: "1px solid #D0D5DD" }}><ArrowLeftRight size={13} /> FME</button>
          <button onClick={() => setEntManual(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold" style={{ background: "#fff", color: "#344054", border: "1px solid #D0D5DD" }}><Plus size={13} /> Entrada manual</button>
          <button onClick={() => setLix(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold" style={{ background: "#fff", color: "#344054", border: "1px solid #D0D5DD" }}><Trash2 size={13} /> Lixeira</button>
        </div>
      </div>
      <div className="grid gap-2 mb-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", maxWidth: 900 }}>
        {(grupo?.filhos || []).map((f) => { const I = f.icon; return (
          <button key={f.key} onClick={() => ir(f.key)} title={f.desc} className="text-left rounded-xl px-3.5 py-3.5 transition-shadow hover:shadow-lg flex items-center" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.sidebar }}>
            <div className="flex items-center gap-2"><I size={19} className="shrink-0" style={{ color: C.accent }} /><div className="text-[15px] font-bold leading-tight">{f.label}</div></div>
          </button>); })}
        <CatalogoCard mini />
      </div>
      {entManual && <EntradaManualEstoque user={user} onClose={() => { setEntManual(false); setTick((t) => t + 1); }} />}
      {lix && <LixeiraEstoque user={user} onClose={() => { setLix(false); setTick((t) => t + 1); }} />}
      {fme && <NovaFmeModal user={user} perfil={perfil} artigos={fme.artigos} usuarios={fme.usuarios} fornecedores={fme.fornecedores}
        onArtigosChanged={async () => { const a = await fetch("/api/artigos").then((r) => r.json()).catch(() => []); setFme((x) => (x ? { ...x, artigos: Array.isArray(a) ? a : x.artigos } : x)); }}
        onClose={() => setFme(null)}
        onSalvo={(r) => { setFme(null); setCard({ fme: r, resp: `${user.nome} ${user.sobrenome || ""}`.trim() }); setTick((t) => t + 1); }} />}
      {card && <CardFmeModal fme={card.fme} responsavel={card.resp} onClose={() => setCard(null)} />}
      {(PODE.estoque(user) || soEstoque(user)) && <Estoque key={tick} money={money} master={master} />}
    </div>
  );
}
function CardsGrupo({ grupo, ir, user }) {
  const [volta, setVolta] = useState(null);
  const [metro, setMetro] = useState({});   // v924
  const [entManual, setEntManual] = useState(false);   // v1152
  useEffect(() => {
    if (grupo.key !== "analisesOp" || !user?.id) return;
    fetch(`/api/producao/analises?u=${user.id}&acao=resumo`).then((r) => (r.ok ? r.json() : null)).then(setVolta).catch(() => setVolta(null));
    // v924 — custo do metro linear de sublimação e DTF nos cards
    Promise.all(["SUBLIMACAO", "DTF"].map((t) => fetch(`/api/producao/custoImpressao?u=${user.id}&tipo=${t}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)))
      .then(([a, b]) => setMetro({ anSublimacao: a ? calcMetroCI("SUBLIMACAO", a.params).c.total : null, anDtf: b ? calcMetroCI("DTF", b.params).c.total : null }));
  }, [grupo.key, user?.id]);
  const Ico = grupo.icon;
  const an = grupo.key === "analisesOp";
  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <div className="rounded-xl p-2.5" style={{ background: C.sidebar }}><Ico size={22} style={{ color: C.accent }} /></div>
        <div>
          <div className="text-lg font-bold" style={{ color: C.sidebar }}>{grupo.label}</div>
          <div className="text-xs" style={{ color: C.sub }}>{grupo.desc}</div>
        </div>
        {/* v1152 — entrada manual de estoque (inventário) com etiqueta Zebra */}
        {grupo.key === "estoqueGrp" && <button onClick={() => setEntManual(true)} className="ce-bt ce-bt-p ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}><Plus size={16} /> Entrada manual</button>}
      </div>
      {entManual && <EntradaManualEstoque user={user} onClose={() => setEntManual(false)} />}

      {/* v284 — análises: 8 colunas compactas (5 setores + bruta + líquida + vaga do bordado) */}
      <div className={`grid ${an ? "gap-3" : "gap-4"}`} style={{ gridTemplateColumns: an ? "repeat(8, minmax(0, 1fr))" : grupo.key === "compras" ? "repeat(auto-fit, minmax(170px, 1fr))" : "repeat(auto-fill, minmax(240px, 1fr))" }}>
        {grupo.filhos.map((f) => {
          const I = f.icon;
          return (
            <button key={f.key} onClick={() => ir(f.key)} className={`text-left rounded-2xl ${an ? "p-3.5" : "p-5"} transition-shadow hover:shadow-lg flex flex-col min-w-0`}
              style={f.filhos ? { background: C.sidebar, color: "#fff" } : { background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-2 min-w-0"><I size={an ? 18 : 22} style={{ color: C.accent }} className="shrink-0" /><div className={`${an ? "text-sm" : "text-base"} font-bold truncate`}>{f.label}</div></div>
              <div className={`${an ? "text-[10px] leading-[14px]" : "text-xs"} mt-1 mb-3`} style={{ color: f.filhos ? C.sidebarSub : C.sub }}>{f.desc}</div>
              {volta && SETOR_DO_CARD[f.key] && <VoltaCard r={volta.setores?.[SETOR_DO_CARD[f.key]]} />}
              {metro[f.key] != null && <div className="mt-auto pt-3 w-full" style={{ borderTop: `1px solid ${C.line}` }}>
                <div className="text-[10px] font-semibold uppercase whitespace-nowrap" style={{ color: C.sub }}>Custo do metro</div>
                <div className="text-lg font-bold tabular-nums" style={{ color: C.sidebar }}>{`R$ ${metro[f.key].toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</div>
              </div>}
              {f.filhos && (
                <div className="flex flex-wrap gap-1 mt-3">
                  {f.filhos.map((x) => (
                    <span key={x.key} onClick={(e) => { e.stopPropagation(); ir(x.key); }} className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer hover:opacity-80"
                      style={{ background: "#0C2C52", color: "#fff" }}>{x.label}</span>
                  ))}
                </div>
              )}
            </button>
          );
        })}
        {grupo.key === "estoqueGrp" && <CatalogoCard card />}   {/* v1165 · v1184 — card igual aos outros */}
        {/* v266 — total ao lado do último card de setor */}
        {volta && (
          <div className="rounded-2xl p-3.5 flex flex-col min-w-0" style={{ background: C.sidebar, color: "#fff" }}>
            <div className="text-[10px] font-semibold uppercase" style={{ color: C.sidebarSub }}>Contribuição bruta total à operação por peça produzida</div>
            {/* v298 — valor no rodapé, na mesma altura dos cards dos setores */}
            <div className="mt-auto pt-3 w-full" style={{ borderTop: "1px solid rgba(255,255,255,.18)" }}>
            <div className="text-[10px] font-semibold uppercase whitespace-nowrap" style={{ color: C.sidebarSub }}>Bruta/peça</div>
            <div className="text-lg font-bold tabular-nums flex items-center">{brlV(volta.total)}
            <InfoCalc claro>
              Soma das etapas, média dos últimos 6 meses encerrados com registro. Contribuição bruta: corte e expedição = custo real do setor (pessoal + freelancers); costura, silk e bordado = valor de mercado × quantidade (silk: R$ 0,80 × cores; bordado: terceirizado médio por peça); logística = valor cobrado na FPP por peça (folha + custos, sem frete entrega).
              Corte e expedição: por peça do setor (todas passam por eles). Costura, silk e bordado: por peça produzida (expedida), pois só parte das peças passa por eles.
            </InfoCalc></div></div>
          </div>
        )}
        {/* v267 — contribuição líquida: bruta × (1 − % freelancer da mão de obra operacional) */}
        {volta && (
          <div className="rounded-2xl p-3.5 flex flex-col min-w-0" style={{ background: C.accent, color: "#fff" }}>
            <div className="text-[10px] font-semibold uppercase" style={{ color: "#FFE3D1" }}>Contribuição líquida à operação precificada por peça</div>
            <div className="mt-auto pt-3 w-full" style={{ borderTop: "1px solid rgba(255,255,255,.3)" }}>
            <div className="text-[10px] font-semibold uppercase whitespace-nowrap" style={{ color: "#FFE3D1" }}>Líquida/peça</div>
            <div className="text-lg font-bold tabular-nums flex items-center">{brlV(volta.liquida)}
            <InfoCalc claro>
              <b>Produção {brlV(volta.producao ?? volta.total)} − {(volta.freelancer.pct * 100).toFixed(2).replace(".", ",")}% de freelancers{volta.logistica ? ` + logística ${brlV(volta.logistica)}` : ""}.</b><br />
              % freelancers oficial (o mesmo da Capacidade e da Matriz) = freelancers ÷ (folha + freelancers) de todos os setores
              {volta.freelancer.meses.length ? ` em ${volta.freelancer.meses.map((m) => MES_CURTO[Number(m.slice(5, 7)) - 1]).join(", ")}` : ""}:
              folha {brlV(volta.freelancer.folha)} · freelancers {brlV(volta.freelancer.freelancer)}. Folha pela Matriz; freelancers só do extrato identificado (os mesmos das análises).
            </InfoCalc></div></div>
          </div>
        )}
      </div>
    </div>
  );
}

function Login({ onEntrar }) {
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [entrando, setEntrando] = useState(false);
  const [esqueci, setEsqueci] = useState(false);   // v167
  if (esqueci) return <EsqueciSenha inicial={login} onVoltar={() => setEsqueci(false)} />;

  const submit = async (e) => {
    e?.preventDefault?.();
    setErro("");
    if (!login.trim()) return setErro("Informe usuário e senha.");   // v1197 — senha em branco: o servidor decide (usuário estoque)
    setEntrando(true);
    try {
      const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login, senha }) });
      const d = await r.json();
      if (!r.ok) { setErro(d.error || "Não foi possível entrar."); setEntrando(false); return; }
      onEntrar(d);
    } catch { setErro("Falha de conexão."); setEntrando(false); }
  };

  return (
    <LoginMoldura titulo="Entre com seu usuário e senha" onSubmit={submit}>
      <label className="lg-lbl">Usuário</label>
      <div className="lg-campo"><UserRound /><input value={login} onChange={(e) => setLogin(e.target.value)} autoFocus autoComplete="username" autoCapitalize="none" placeholder="Seu usuário" className="lg-inp" /></div>
      <label className="lg-lbl">Senha</label>
      <div className="lg-campo"><Lock /><input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" placeholder="Sua senha" className="lg-inp" /></div>
      {erro && <div className="lg-erro">{erro}</div>}
      <button type="submit" disabled={entrando} className="lg-btn">{entrando ? "Entrando…" : <>Entrar <ArrowRight size={16} /></>}</button>
      <button type="button" onClick={() => setEsqueci(true)} className="lg-link">Esqueci minha senha</button>
    </LoginMoldura>
  );
}

// v458 — moldura das telas de acesso: painel azul-marinho à esquerda (estilo Bidfy) e card à direita, identidade da Meridian
function LoginMoldura({ titulo, icone, children, onSubmit }) {
  return (
    <div className="lg">
      <aside className="lg-painel">
        <div className="lg-aneis" /><div className="lg-faixa f1" /><div className="lg-faixa f2" />
        <svg className="lg-fio" viewBox="0 0 1000 120" preserveAspectRatio="none"><path d="M0 90 C 220 20, 420 120, 640 60 S 920 10, 1000 40" /></svg>
        <img src="/meridian-emblema.svg" alt="" className="lg-emb" />
        <div className="lg-eyebrow">ERP · uso interno</div>
        <h1>Bem-vindo ao <span className="o">ERP Meridian</span></h1>
        <p className="lg-sub">Compras, estoque, produção, rotas e financeiro da fábrica num só lugar, do pedido à entrega.</p>
        <div className="lg-rodape">19°55′14″S 43°56′57″W<br /><b>MERIDIAN</b> — BELO HORIZONTE / MG</div>
      </aside>
      <main className="lg-lado">
        <form onSubmit={onSubmit} className="lg-card">
          <div className="lg-topo">
            <img src="/meridian-wordmark.svg" alt="MERIDIAN" className="lg-logo" />
            <div className="lg-k">ERP</div>
            <div className="lg-tit">{icone}{titulo}</div>
          </div>
          {children}
        </form>
      </main>
    </div>
  );
}

/* ===== v167 — redefinir senha pelo e-mail cadastrado ===== */
function CaixaLogin({ titulo, children, onSubmit }) {
  return <LoginMoldura titulo={titulo} icone={<KeyRound size={16} style={{ color: "#ee6500" }} />} onSubmit={onSubmit}>{children}</LoginMoldura>;   // v457
}

function EsqueciSenha({ inicial, onVoltar }) {
  const [chave, setChave] = useState(inicial || "");
  const [st, setSt] = useState(null);   // null | "enviando" | { ok, texto }
  const enviar = async (e) => {
    e?.preventDefault?.();
    if (!chave.trim()) return setSt({ ok: false, texto: "Informe seu usuário ou e-mail." });
    setSt("enviando");
    try {
      const r = await fetch("/api/senha/esqueci", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave }) });
      const d = await r.json().catch(() => ({}));
      setSt({ ok: !!d.ok, texto: d.msg || d.erro || "Não foi possível enviar." });
    } catch { setSt({ ok: false, texto: "Falha de conexão." }); }
  };
  const enviado = st && st !== "enviando" && st.ok;
  return (
    <CaixaLogin titulo="Esqueci minha senha" onSubmit={enviar}>
      {!enviado && <>
        <p className="lg-txt">Informe seu usuário ou e-mail. Enviamos um link para o e-mail cadastrado para você criar uma nova senha.</p>
        <label className="lg-lbl">Usuário ou e-mail</label>
        <input value={chave} onChange={(e) => setChave(e.target.value)} autoFocus className="lg-inp" />
      </>}
      {st && st !== "enviando" && <div className="lg-erro" style={st.ok ? { color: "#0f7a3d", background: "#e7f6ee" } : undefined}>{st.texto}</div>}
      {!enviado && <button type="submit" disabled={st === "enviando"} className="lg-btn">{st === "enviando" ? "Enviando…" : "Enviar link"}</button>}
      <button type="button" onClick={onVoltar} className="lg-link">Voltar para o login</button>
    </CaixaLogin>
  );
}

function RedefinirSenha({ token, onFim }) {
  const [valido, setValido] = useState(null);   // null carregando | { ok, login, erro }
  const [senha, setSenha] = useState("");
  const [conf, setConf] = useState("");
  const [ver, setVer] = useState(false);
  const [st, setSt] = useState(null);
  useEffect(() => {
    fetch(`/api/senha/redefinir?token=${encodeURIComponent(token)}`).then((r) => r.json()).then(setValido).catch(() => setValido({ ok: false, erro: "Falha de conexão." }));
  }, [token]);
  const salvar = async (e) => {
    e?.preventDefault?.();
    if (senha.length < 6) return setSt({ ok: false, texto: "A senha precisa ter pelo menos 6 caracteres." });
    if (senha !== conf) return setSt({ ok: false, texto: "As duas senhas não conferem." });
    setSt("salvando");
    try {
      const r = await fetch("/api/senha/redefinir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, senha, confirma: conf }) });
      const d = await r.json().catch(() => ({}));
      setSt({ ok: !!d.ok, texto: d.msg || d.erro || "Não foi possível salvar." });
    } catch { setSt({ ok: false, texto: "Falha de conexão." }); }
  };
  const feito = st && st !== "salvando" && st.ok;
  return (
    <CaixaLogin titulo="Criar nova senha" onSubmit={salvar}>
      {valido === null && <p className="lg-txt">Conferindo o link…</p>}
      {valido && !valido.ok && <div className="lg-erro">{valido.erro}</div>}
      {valido?.ok && !feito && <>
        <p className="lg-txt">Usuário <b style={{ color: "#0c2342" }}>{valido.login}</b></p>
        <label className="lg-lbl">Nova senha</label>
        <div className="lg-inp flex items-center gap-2" style={{ padding: "0 14px 0 0" }}>
          <input type={ver ? "text" : "password"} value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus className="flex-1 outline-none" style={{ background: "transparent", color: "#0c2342", padding: "13px 16px", font: "inherit", fontSize: 15 }} />
          <button type="button" onClick={() => setVer((v) => !v)} style={{ color: C.sub }}>{ver ? <EyeOff size={15} /> : <Eye size={15} />}</button>
        </div>
        <label className="lg-lbl">Repita a nova senha</label>
        <input type={ver ? "text" : "password"} value={conf} onChange={(e) => setConf(e.target.value)} className="lg-inp" />
      </>}
      {st && st !== "salvando" && <div className="lg-erro" style={st.ok ? { color: "#0f7a3d", background: "#e7f6ee" } : undefined}>{st.texto}</div>}
      {valido?.ok && !feito && <button type="submit" disabled={st === "salvando"} className="lg-btn">{st === "salvando" ? "Salvando…" : "Salvar nova senha"}</button>}
      <button type="button" onClick={onFim} className="lg-link">Ir para o login</button>
    </CaixaLogin>
  );
}

/* ===== Topo: sino de alertas + caixa de mensagens + avatar ===== */
function Badge({ n }) {
  if (!n) return null;
  return (
    <span style={{ position: "absolute", top: -5, right: -5, minWidth: 17, height: 17, padding: "0 4px", borderRadius: 9, background: "#E5484D", color: "#fff", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", lineHeight: 1 }}>{n > 99 ? "99+" : n}</span>
  );
}

// v772 — ao lado da logo: bolinha verde (última versão no ar) ou amarela (build em andamento) + número da versão
function SeloVersao() {
  const [v, setV] = useState(null);
  const aberta = useRef(null);   // versão que esta página carregou
  const ultimo = useRef(null);
  const [desatual, setDesatualS] = useState(false);
  const desatualRef = useRef(false);
  const setDesatual = (x) => { desatualRef.current = x; setDesatualS(x); };
  useEffect(() => {
    let vivo = true;
    // v1226 — a página sabe qual código carregou (arquivo da página com hash); se o servidor serve outro, está velha
    const meu = () => ([...document.scripts].map((x) => x.src).find((x) => /\/app\/page-[a-f0-9]+\.js/.test(x)) || "").match(/page-[a-f0-9]+\.js/)?.[0] || null;
    const conferir = () => fetch("/", { cache: "no-store" }).then((r) => r.text()).then((h) => { const srv = (h.match(/page-[a-f0-9]+\.js/) || [])[0]; const m = meu(); if (vivo && srv && m && srv !== m) setDesatual(true); }).catch(() => {});
    const ler = () => fetch("/api/versao", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!vivo) return; if (!aberta.current && j.rodando) aberta.current = j.rodando.commit; if (ultimo.current && j.rodando?.commit !== ultimo.current) conferir(); ultimo.current = j.rodando?.commit; setV(j); }).catch(() => {});
    ler(); conferir(); const t = setInterval(ler, 10000);
    // voltou para a aba com a página velha: recarrega sozinho
    const vis = () => { if (document.visibilityState === "visible") conferir().then(() => { if (desatualRef.current) location.reload(); }); };
    document.addEventListener("visibilitychange", vis);
    return () => { vivo = false; clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, []);
  if (!v?.rodando && !v?.deploy) return null;
  const r = v.rodando, d = v.deploy;
  const hora = (s) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
  const construindo = d?.estado === "CONSTRUINDO" && d.commit !== r?.commit;
  const falhou = d?.estado === "ERRO" && d.commit !== r?.commit;
  const velha = !construindo && ((r && aberta.current && r.commit !== aberta.current) || desatual);   // nova versão no ar, página aberta antes dela
  const cor = falhou ? "#F04438" : construindo ? "#FDB022" : "#32D583";
  const tip = falhou ? `Falha no deploy da ${d.versao}. Log na VPS: tail -50 /var/log/ce-auto-deploy.log`
    : construindo ? `Construindo a ${d.versao} desde ${hora(d.em)}: ${d.mensagem}`
    : velha ? `A ${r.versao} já está no ar. Clique para recarregar a página.`
    : `${r?.versao || ""} no ar desde ${hora(r?.construidoEm)}${d?.mensagem ? ` — ${d.mensagem}` : ""}`;
  return (
    <button onClick={velha ? () => location.reload() : undefined} title={tip} className="flex items-center gap-1.5 pr-1 shrink-0 text-[11px] font-semibold"
      style={{ color: C.sidebarSub, cursor: velha ? "pointer" : "default", background: "transparent" }}>
      <span className={construindo ? "animate-pulse" : ""} style={{ width: 8, height: 8, borderRadius: 9, background: cor, display: "inline-block", boxShadow: `0 0 6px ${cor}` }} />
      {String((construindo ? d.versao : r?.versao || d?.versao) || "").split("+")[0]}
      {velha && <RotateCw size={12} strokeWidth={2.5} style={{ color: "#FDB022" }} aria-label="atualizar" />}   {/* v1340 — setinha redonda discreta */}
    </button>
  );
}

function TopoUsuario({ user, perfil, badgeTick, tela, onAbrirPerfil, onSair, onIrNotificacoes, onIrMensagens, onIrAgenda, agendaAtiva, mobile, demo }) {
  const [naoVistos, setNaoVistos] = useState(0);
  const [naoLidas, setNaoLidas] = useState(0);
  const nomeCompleto = `${user.nome} ${user.sobrenome || ""}`.trim();

  const carregar = async () => {
    try {
      const a = await fetch(`/api/alertas?usuarioId=${user.id}&setor=${encodeURIComponent(perfil)}`).then((r) => r.json());
      setNaoVistos(a?.naoVistos || 0);
    } catch {}
    try {
      const m = await fetch(`/api/mensagens?usuarioId=${user.id}`).then((r) => r.json());
      setNaoLidas(m?.naoLidas || 0);
    } catch {}
  };
  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 45000);
    return () => clearInterval(t);
  }, [user.id, perfil, badgeTick]);

  return (
    <div className={`flex items-center ${mobile ? "gap-2.5" : "gap-4"}`}>
      {demo && <ChaveDemo mobile={mobile} />}
      <button onClick={onIrNotificacoes} title="Notificações" className={mobile ? "flex items-center justify-center" : ""} style={{ position: "relative", color: naoVistos ? "#E5484D" : C.sub, ...(mobile ? { width: 34, height: 40 } : {}) }}>
        <Bell size={mobile ? 22 : 20} /><Badge n={naoVistos} />
      </button>
      <button onClick={onIrMensagens} title="Mensagens" className={mobile ? "flex items-center justify-center" : ""} style={{ position: "relative", color: naoLidas ? C.accent : C.sub, ...(mobile ? { width: 34, height: 40 } : {}) }}>
        <Inbox size={mobile ? 22 : 20} /><Badge n={naoLidas} />
      </button>
      {onIrAgenda && <button onClick={onIrAgenda} title="Agenda" className="flex items-center justify-center rounded-lg" style={{ width: 34, height: 34, background: agendaAtiva ? "#EAF0FB" : "transparent", color: agendaAtiva ? "#4573D2" : C.sub }}>
        <IcoAgenda size={20} />
      </button>}
      <button onClick={onAbrirPerfil} title="Meu perfil" className="flex items-center gap-2 shrink-0">
        <Avatar foto={user.fotoBase64} nome={nomeCompleto} size={mobile ? 40 : 34} />
        <div className="text-left leading-tight hidden md:block">
          <div className="text-sm font-medium" style={{ color: C.text }}>{user.nome}</div>
          <div className="text-xs" style={{ color: C.sub }}>{SETOR_NOME[user.setor] || user.setor}{user.isMaster ? " · master" : user.diretoria ? " · diretoria" : ""}</div>
        </div>
      </button>
      {!mobile && <StatusPessoa user={user} />}   {/* v703 — no celular o status sai do topo (ficava apertado) */}
      {!mobile && <SugestaoBotao user={user} tela={tela} />}
      <button onClick={onSair} title="Sair" className={mobile ? "flex items-center justify-center rounded-lg shrink-0" : ""}
        style={{ color: C.sub, ...(mobile ? { width: 36, height: 40, border: `1px solid ${C.line}` } : {}) }}><LogOut size={mobile ? 20 : 18} /></button>
    </div>
  );
}

const quandoData = (d) => { try { return new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };

/* ===== Notificações (tela cheia) ===== */
function Notificacoes({ user, perfil, onIrEstoque, onMudou }) {
  // v862 — no estilo da caixa de mensagens (Gmail): pastas à esquerda, uma linha por notificação, seleção e ações em lote
  const [dados, setDados] = useState({ pendentes: [], resolvidas: [], naoVistos: 0 });
  const [aba, setAba] = useState("pendentes");
  const [aberta, setAberta] = useState(null); // id expandido
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState([]);
  const [lim, setLim] = useState(100);
  const mob = useMobile();

  const carregar = async () => {
    try {
      const d = await fetch(`/api/alertas?usuarioId=${user.id}&setor=${encodeURIComponent(perfil)}`).then((r) => r.json());
      setDados(d && d.pendentes ? d : { pendentes: [], resolvidas: [], naoVistos: 0 });
    } catch {}
    setLoading(false);
  };
  useEffect(() => { carregar(); }, []);

  const acao = async (body) => {
    await fetch("/api/alertas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    await carregar(); onMudou && onMudou();
  };
  const lote = async (tipo, ids) => { if (!ids.length) return; await acao({ acao: "lote", tipo, ids }); setSel([]); setAberta(null); };
  const abrir = (a) => {
    const novo = aberta === a.id ? null : a.id;
    setAberta(novo);
    if (novo && !a.visto && aba === "pendentes") acao({ acao: "visto", id: a.id });
  };
  const vistarTudo = () => acao({ acao: "vistoTudo", usuarioId: user.id, setor: perfil });

  if (loading) return <div style={{ color: C.sub }}>Carregando…</div>;
  const t = q.trim().toLowerCase();
  const lista = (aba === "pendentes" ? dados.pendentes : dados.resolvidas).filter((a) => !t || `${a.nome} ${a.categoria} ${a.nfNumero || ""} ${a.faltando.join(" ")}`.toLowerCase().includes(t));
  const vis = lista.slice(0, lim);
  const ids = lista.map((a) => a.id);
  const selAqui = sel.filter((id) => ids.includes(id));
  const todas = ids.length > 0 && selAqui.length === ids.length;
  const pastas = [["pendentes", "Pendentes", Bell, dados.naoVistos || 0, dados.pendentes.length], ["resolvidas", "Resolvidas", CheckCircle2, 0, dados.resolvidas.length]];
  const btn = { border: `1px solid ${C.line}`, color: C.text };

  return (
    <div className="flex gap-4" style={{ flexDirection: mob ? "column" : "row", alignItems: "flex-start" }}>
      <div className="shrink-0" style={{ width: mob ? "100%" : 220 }}>
        <button onClick={onIrEstoque} className="ce-bt flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-semibold mb-3 shadow-sm" style={{ background: C.accentSoft, color: C.text }}><Package size={18} /> Completar no estoque</button>
        <div className={mob ? "flex gap-1 overflow-x-auto" : ""}>
          {pastas.map(([k, l, Ico, nv, tot]) => {
            const on = aba === k;
            return (
              <button key={k} onClick={() => { setAba(k); setAberta(null); setSel([]); setLim(100); }} className="flex items-center gap-3 px-4 py-1.5 text-sm rounded-full w-full" style={{ background: on ? C.accentSoft : "transparent", color: C.text, fontWeight: on || nv ? 700 : 400, whiteSpace: "nowrap" }}>
                <Ico size={16} style={{ color: on ? C.accent : C.sub }} /> <span style={{ flex: 1, textAlign: "left" }}>{l}</span><span className="text-xs">{nv ? `${nv} novas · ` : ""}{tot}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ flex: 1, minWidth: 0, width: mob ? "100%" : undefined }}>
        <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 flex-wrap" style={{ borderBottom: `1px solid ${C.line}` }}>
            <input type="checkbox" title="Selecionar todas" checked={todas} ref={(el) => { if (el) el.indeterminate = selAqui.length > 0 && !todas; }} onChange={() => setSel(todas ? [] : ids)} style={{ width: 16, height: 16, accentColor: C.accent, cursor: "pointer" }} />
            {selAqui.length > 0 ? <div className="flex items-center gap-1 flex-wrap">
              <span className="text-xs font-semibold mr-1" style={{ color: C.text }}>{selAqui.length} selecionada{selAqui.length > 1 ? "s" : ""}</span>
              {aba === "pendentes" && <button onClick={() => lote("visto", selAqui)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={btn}>Marcar como vistas</button>}
              {aba === "pendentes" && <button onClick={() => lote("resolvido", selAqui)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={{ ...btn, color: C.green }}>Marcar resolvidas</button>}
              {aba === "resolvidas" && <button onClick={() => lote("reabrir", selAqui)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={btn}>Reabrir</button>}
            </div> : aba === "pendentes" && dados.naoVistos > 0 && <button onClick={vistarTudo} className="text-xs px-3 py-1.5 rounded-full flex items-center gap-1" style={{ ...btn, color: C.sub }}><CheckCircle2 size={13} /> Vistar tudo</button>}
            <input value={q} onChange={(e) => { setQ(e.target.value); setLim(100); }} placeholder="Pesquisar notificações" className="px-4 py-2 rounded-full text-sm outline-none" style={{ background: C.panel2, color: C.text, flex: 1, maxWidth: 520, minWidth: 160 }} />
            <button onClick={carregar} title="Atualizar" className="px-2 py-1 rounded-full text-base" style={{ color: C.sub }}>⟳</button>
            <span className="text-xs ml-auto" style={{ color: C.sub }}>{lista.length} notificaç{lista.length === 1 ? "ão" : "ões"}</span>
          </div>
          {!lista.length && <div className="px-4 py-8 text-sm text-center" style={{ color: C.sub }}>{t ? "Nada encontrado." : aba === "pendentes" ? "Nenhuma notificação pendente. Tudo cadastrado ✓" : "Nenhuma notificação resolvida."}</div>}
          {vis.map((a) => {
            const novo = aba === "pendentes" && !a.visto, on = aberta === a.id;
            return (
              <div key={a.id} style={{ borderBottom: `1px solid ${C.line}`, background: on || novo ? C.panel : C.panel2 }}>
                <div onClick={() => abrir(a)} className="group flex items-center gap-3 px-3 cursor-pointer hover:shadow-sm" style={mob ? { padding: "8px 12px", flexWrap: "wrap" } : { height: 40 }}>
                  <input type="checkbox" checked={sel.includes(a.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setSel((l) => (e.target.checked ? [...l, a.id] : l.filter((x) => x !== a.id)))} style={{ width: 16, height: 16, accentColor: C.accent, cursor: "pointer" }} />
                  <AlertTriangle size={15} className="shrink-0" style={{ color: aba === "resolvidas" ? C.sub : "#E5484D" }} />
                  <div className="truncate text-sm" style={{ width: mob ? "auto" : 260, flex: mob ? 1 : "none", color: C.text, fontWeight: novo ? 700 : 500 }}>{a.nome}</div>
                  <div className="truncate text-sm" style={{ flex: mob ? "1 1 100%" : 1, minWidth: 0, order: mob ? 3 : 0, color: C.sub }}>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded mr-2" style={{ background: C.panel2, color: C.sub, border: `1px solid ${C.line}` }}>{a.categoria}</span>
                    <span style={{ color: C.text, fontWeight: novo ? 700 : 600 }}>Falta {a.faltando.length} campo{a.faltando.length === 1 ? "" : "s"}</span> - {a.faltando.join(", ")}
                  </div>
                  <div className="shrink-0 text-xs text-right" style={{ width: 120, color: C.sub }}>
                    <span className={mob ? "" : "group-hover:hidden"}>{a.nfNumero ? `NF ${a.nfNumero}` : ""}</span>
                    {!mob && (aba === "pendentes"
                      ? <button onClick={(e) => { e.stopPropagation(); acao({ acao: "resolvido", id: a.id }); }} className="hidden group-hover:inline text-xs font-semibold" style={{ color: C.green }}>Resolver</button>
                      : <button onClick={(e) => { e.stopPropagation(); acao({ acao: "reabrir", id: a.id }); }} className="hidden group-hover:inline text-xs font-semibold" style={{ color: "#001E41" }}>Reabrir</button>)}
                  </div>
                </div>
                {on && (
                  <div className="px-4 pb-4 pt-1" style={{ paddingLeft: mob ? 16 : 72 }}>
                    <div className="text-xs mb-2" style={{ color: C.sub }}>{a.categoria}{a.nfNumero ? ` · NF ${a.nfNumero}` : ""} · campos faltando: <b style={{ color: C.text }}>{a.faltando.join(", ")}</b></div>
                    <div className="flex gap-2">
                      <button onClick={onIrEstoque} className="ce-bt ce-bt-p text-xs font-semibold px-3 py-1.5 rounded-full" style={{ background: C.accent, color: "#fff" }}>Completar no estoque</button>
                      {aba === "pendentes"
                        ? <button onClick={() => acao({ acao: "resolvido", id: a.id })} className="text-xs font-semibold px-3 py-1.5 rounded-full flex items-center gap-1" style={{ ...btn, color: C.green }}><CheckCircle2 size={13} /> Marcar resolvido</button>
                        : <button onClick={() => acao({ acao: "reabrir", id: a.id })} className="text-xs px-3 py-1.5 rounded-full" style={{ ...btn, color: C.sub }}>Reabrir</button>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {lista.length > vis.length && <button onClick={() => setLim((n) => n + 200)} className="w-full py-3 text-xs font-semibold" style={{ color: "#001E41" }}>Mostrar mais ({lista.length - vis.length})</button>}
        </div>
      </div>
    </div>
  );
}

/* ===== Mensagens (tela cheia) ===== */
// v568 — enviadas: o aviso do desenvolvedor (uma mensagem por pessoa) aparece uma vez só, com quantos deram ciente
function agruparAvisos(l) {
  const out = [], g = new Map();
  for (const m of l) {
    if (!m.aviso) { out.push(m); continue; }
    const k = `${m.texto}|${m.createdAt}`;
    if (!g.has(k)) { const x = { ...m, grupo: true, total: 0, lidos: 0 }; g.set(k, x); out.push(x); }
    const x = g.get(k); x.total++; if (m.lida) x.lidos++;
  }
  return out;
}
function Mensagens({ user, onMudou }) {
  const [dados, setDados] = useState({ recebidas: [], arquivadas: [], lixeira: [], enviadas: [], naoLidas: 0 });
  const [aba, setAba] = useState("recebidas");
  const [usuarios, setUsuarios] = useState([]);
  const [comp, setComp] = useState({ paraId: "", texto: "", aviso: false, etiqueta: "COMUNICACAO" });   // v568 — aviso: aviso do desenvolvedor (para todos)
  const [arqs, setArqs] = useState([]);   // v1713 — anexos do aviso do desenvolvedor
  const [enviando, setEnviando] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");   // v861
  const [aberta, setAberta] = useState(null);
  const [sel, setSel] = useState([]);   // v861 — selecionadas (ações em lote)
  const [fEtq, setFEtq] = useState(null);   // v862 — filtro por etiqueta
  const [tarefaMsg, setTarefaMsg] = useState(null);   // v918 — card da tarefa aberto pela mensagem
  const mob = useMobile();

  const carregar = async () => {
    try {
      const m = await fetch(`/api/mensagens?usuarioId=${user.id}`).then((r) => r.json());
      setDados(m && m.recebidas ? { lixeira: [], ...m } : { recebidas: [], arquivadas: [], lixeira: [], enviadas: [], naoLidas: 0 });
    } catch {}
    setLoading(false);
  };
  useEffect(() => {
    carregar();
    fetch("/api/usuarios/lista").then((r) => r.json()).then((u) => setUsuarios(Array.isArray(u) ? u.filter((x) => x.id !== user.id) : [])).catch(() => {});
  }, []);

  // ao abrir a aba Recebidas, marca todas como lidas
  useEffect(() => {
    if (aba === "recebidas" && dados.recebidas.some((m) => !m.lida && !m.aviso)) {   // v568 — aviso só sai com "Ciente"
      fetch("/api/mensagens/ler", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id }) })
        .then(() => { carregar(); onMudou && onMudou(); });
    }
  }, [aba, dados.naoLidas]);

  const patch = async (id, body) => {
    await fetch(`/api/mensagens/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    await carregar(); onMudou && onMudou();
  };
  const lote = async (acao, ids, etiqueta) => {   // v861
    if (!ids.length) return;
    const r = await fetch("/api/mensagens/lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ids, acao, etiqueta }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); alert(j.error || "Erro."); }
    setSel([]); setAberta(null); await carregar(); onMudou && onMudou();
  };
  const podeEnviar = comp.aviso ? !!comp.texto.trim() || arqs.length > 0 : !!comp.paraId && !!comp.texto.trim();   // v1713 — aviso pode ser só o anexo
  const enviar = async () => {
    if (!podeEnviar || enviando) return;
    setEnviando(true);
    const r = await fetch("/api/mensagens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(comp.aviso ? { deId: user.id, texto: comp.texto, aviso: true, anexos: arqs.map((a) => ({ nome: a.nome, mime: a.mime, conteudo: a.url.split(",")[1] || "" })) } : { deId: user.id, paraId: Number(comp.paraId), texto: comp.texto, etiqueta: comp.etiqueta || "COMUNICACAO" }) }).catch(() => null);
    setEnviando(false);
    if (!r?.ok) { const j = r ? await r.json().catch(() => ({})) : {}; alert(j.error || "Erro ao enviar"); return; }
    setArqs([]); setComp({ paraId: "", texto: "", aviso: false, etiqueta: "COMUNICACAO" }); setAba("enviadas"); carregar();
  };
  const responderConvite = async (m, resposta) => {
    const r = await fetch("/api/tarefas/convites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "responder", tarefaId: m.conviteTarefaId, resposta }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); alert(j.error || "Não foi possível responder"); }
    if (!m.lida) await fetch(`/api/mensagens/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lida: true }) }).catch(() => {});
    await carregar(); onMudou && onMudou();
  };
  const responder = (m) => { setComp({ paraId: String(m.de?.id || ""), texto: "", aviso: false, etiqueta: m.etiqueta || "COMUNICACAO" }); setAba("nova"); };

  if (loading) return <div style={{ color: C.sub }}>Carregando…</div>;

  // v861 — caixa no estilo Gmail: uma linha por mensagem (remetente · assunto - trecho · data); clicar abre
  const casa = (m) => { const t = q.trim().toLowerCase(); if (!t) return true; const p = m.de || m.para || {}; return `${p.nome || ""} ${p.sobrenome || ""} ${m.texto || ""}`.toLowerCase().includes(t); };
  const LinhaMsg = ({ m, chave, nome, foto, negrito, chip, acoesHover = [], detalhe, dataExtra, selecionavel }) => {
    const [a, r] = assuntoDe(m.texto);
    const on = aberta === chave;
    return (
      <div key={chave} style={{ borderBottom: `1px solid ${C.line}`, background: on || negrito ? C.panel : C.panel2 }}>
        <div onClick={() => setAberta(on ? null : chave)} className="group flex items-center gap-3 px-3 cursor-pointer hover:shadow-sm" style={mob ? { padding: "8px 12px", flexWrap: "wrap" } : { height: 40 }}>
          {selecionavel && <input type="checkbox" checked={sel.includes(m.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setSel((l) => (e.target.checked ? [...l, m.id] : l.filter((x) => x !== m.id)))} style={{ width: 16, height: 16, accentColor: C.accent, cursor: "pointer" }} />}
          <Avatar foto={foto} nome={nome} size={24} />
          <div className="truncate text-sm" style={{ width: mob ? "auto" : 190, flex: mob ? 1 : "none", color: C.text, fontWeight: negrito ? 700 : 500 }}>{nome}</div>
          <div className="truncate text-sm" style={{ flex: mob ? "1 1 100%" : 1, minWidth: 0, order: mob ? 3 : 0, color: C.sub }}>
            {(() => { const e = ETIQUETAS.find((x) => x.k === m.etiqueta); return e ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded mr-2" style={{ background: e.cor + "1A", color: e.cor }}>{e.nome}</span> : null; })()}
            {chip && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded mr-2" style={{ background: C.accentSoft, color: C.accent }}>{chip}</span>}
            {a && <span style={{ color: C.text, fontWeight: negrito ? 700 : 600 }}>{a}</span>}{a && r ? " - " : ""}{r}
          </div>
          <div className="shrink-0 text-xs text-right" style={{ width: 80, color: negrito ? C.text : C.sub, fontWeight: negrito ? 700 : 400 }}>
            <span className={acoesHover.length && !mob ? "group-hover:hidden" : ""}>{dataCurta(m.createdAt)}{dataExtra ? <span className="block text-[10px]" style={{ fontWeight: 400 }}>{dataExtra}</span> : null}</span>
            {!mob && acoesHover.map(([t, fn]) => <button key={t} onClick={(e) => { e.stopPropagation(); fn(); }} className="hidden group-hover:inline text-xs font-semibold ml-2" style={{ color: t === "Excluir" ? "#D92D20" : C.accent }}>{t}</button>)}
          </div>
        </div>
        {on && <div className="px-4 pb-4 pt-1" style={{ paddingLeft: mob ? 16 : 48 }}>{detalhe}</div>}
      </div>
    );
  };

  const abas = [
    ["recebidas", `Recebidas${dados.naoLidas ? ` (${dados.naoLidas})` : ""}`],
    ["arquivadas", `Arquivadas (${dados.arquivadas.length})`],
    ["enviadas", "Enviadas"],
    ["nova", "Nova mensagem"],
  ];

  const CartaoRecebida = (m, arquivada) => m.aviso ? (
    // v568 — aviso do desenvolvedor: destaque, fixo no topo até "Ciente"
    <div key={m.id} className="px-4 py-3 flex gap-3" style={{ borderBottom: `1px solid ${C.line}`, background: !m.lida && !arquivada ? "linear-gradient(90deg, #001E41 0%, #0B3A70 100%)" : "#EEF2F8", color: !m.lida && !arquivada ? "#fff" : C.text, borderLeft: `5px solid ${C.accent}` }}>
      <div className="shrink-0 flex items-center justify-center rounded-full" style={{ width: 38, height: 38, background: C.accent, fontSize: 18 }}>📢</div>
      <div style={{ flex: 1 }}>
        <div className="text-[11px] font-bold tracking-wide" style={{ color: !m.lida && !arquivada ? "#FFB27A" : C.accent }}>AVISO DO DESENVOLVEDOR · {quandoData(m.createdAt)}{m.lida ? " · ciente" : ""}</div>
        <div className="text-sm mt-1 whitespace-pre-wrap" style={{ fontWeight: !m.lida && !arquivada ? 600 : 400 }}>{m.texto}</div>
        <AnexosAviso user={user} anexos={m.anexos} />
        <div className="flex gap-3 mt-2">
          {!m.lida && !arquivada && <button onClick={() => patch(m.id, { lida: true })} className="ce-bt text-xs font-bold px-3 py-1 rounded" style={{ background: C.accent, color: "#fff" }}>Ciente</button>}
          {arquivada
            ? <button onClick={() => patch(m.id, { arquivada: false })} className="text-xs" style={{ color: "inherit", opacity: 0.7 }}>Desarquivar</button>
            : m.lida && <button onClick={() => patch(m.id, { arquivada: true })} className="text-xs" style={{ color: C.sub }}>Arquivar</button>}
        </div>
      </div>
    </div>
  ) : m.prioritaria && !arquivada ? (
    // v761 — mensagem prioritária: fixa no topo até arquivar; clicar leva à conta no contas a receber
    <div key={m.id} className="px-4 py-3 flex gap-3" style={{ borderBottom: `1px solid ${C.line}`, background: "#FFF4EC", borderLeft: `5px solid ${C.accent}` }}>
      <div className="shrink-0 flex items-center justify-center rounded-full" style={{ width: 38, height: 38, background: C.accent, color: "#fff", fontSize: 18 }}>!</div>
      <div style={{ flex: 1 }}>
        <div className="text-[11px] font-bold tracking-wide" style={{ color: C.accent }}>PRIORITÁRIA · {quandoData(m.createdAt)}</div>
        <div className="text-sm mt-1 whitespace-pre-wrap" style={{ color: C.text, fontWeight: 600 }}>{m.texto}</div>
        <div className="flex gap-3 mt-2 flex-wrap">
          {m.conta && <button onClick={() => { const v = String(m.conta.vencimento || "").slice(0, 10);
            window.dispatchEvent(new CustomEvent("ce:ir", { detail: { v: "pagrec", rec: { tipo: m.conta.tipo, busca: m.conta.numeroDoc || m.conta.titulo, de: v, ate: v, mes: v.slice(0, 7), tituloId: m.conta.id } } })); }}
            className="ce-bt text-xs font-bold px-3 py-1 rounded" style={{ background: C.accent, color: "#fff" }}>Ver a conta no contas a {m.conta.tipo === "PAGAR" ? "pagar" : "receber"}</button>}
          <button onClick={() => patch(m.id, { arquivada: true, lida: true })} className="text-xs font-semibold px-3 py-1 rounded" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>Boleto baixado · arquivar</button>
        </div>
      </div>
    </div>
  ) : LinhaMsg({
    m, chave: m.id, nome: `${m.de?.nome || ""} ${m.de?.sobrenome || ""}`.trim() || "?", foto: m.de?.fotoBase64, negrito: !m.lida && !arquivada, selecionavel: true,
    chip: m.convite === "PENDENTE" ? "Convite" : null,
    acoesHover: m.excluidaEm ? [["Restaurar", () => lote("restaurar", [m.id])]]
      : arquivada ? [["Desarquivar", () => lote("desarquivar", [m.id])], ["Excluir", () => lote("excluir", [m.id])]]
      : [["Arquivar", () => lote("arquivar", [m.id])], ["Excluir", () => lote("excluir", [m.id])]],
    detalhe: (
      <>
        <div className="text-xs mb-2" style={{ color: C.sub }}>{m.de?.nome} {m.de?.sobrenome} · {m.de?.setor} · {quandoData(m.createdAt)}</div>
        <div className={`text-sm whitespace-pre-wrap ${m.tarefaId ? "cursor-pointer hover:underline" : ""}`} style={{ color: C.text }} title={m.tarefaId ? "Abrir a tarefa" : undefined} onClick={m.tarefaId ? () => setTarefaMsg(m.tarefaId) : undefined}>{m.texto}</div>
        {/* v1006 — pergunta sobre a sugestão de melhoria: o autor responde aqui mesmo */}
        {m.sugestao?.souAutor && <RespostaSugestao user={user} m={m} onFeito={async () => { await carregar(); onMudou && onMudou(); }} />}
        {/* v607 — convite de evento: responde aqui mesmo; confirmado aparece na agenda da pessoa */}
        {m.convite && <div className="flex items-center gap-2 mt-3 flex-wrap">
          {m.convite === "PENDENTE" ? <>
            <button onClick={() => responderConvite(m, "CONFIRMAR")} className="ce-bt ce-bt-p text-xs font-semibold px-3 py-1.5 rounded" style={{ background: C.green, color: "#fff" }}>Confirmar</button>
            <button onClick={() => responderConvite(m, "RECUSAR")} className="text-xs font-semibold px-3 py-1.5 rounded" style={{ background: "#FDECEC", color: "#D92D20" }}>Recusar</button>
            <button onClick={() => responderConvite(m, "DEPOIS")} className="text-xs px-3 py-1.5 rounded" style={{ background: C.panel2, color: C.sub, border: `1px solid ${C.line}` }}>Decidir depois</button>
          </> : <span className="text-xs font-semibold px-2 py-1 rounded" style={m.convite === "CONFIRMADO" ? { background: C.greenSoft, color: C.green } : { background: C.panel2, color: C.sub }}>
            {m.convite === "CONFIRMADO" ? "✓ Confirmado — está na sua agenda" : m.convite === "RECUSADO" ? "Convite recusado" : m.convite === "CANCELADO" ? "Evento cancelado" : "Convite retirado"}</span>}
          {m.convite === "RECUSADO" && <button onClick={() => responderConvite(m, "CONFIRMAR")} className="text-xs" style={{ color: "#001E41" }}>Mudar para confirmar</button>}
          {m.convite === "CONFIRMADO" && <button onClick={() => responderConvite(m, "RECUSAR")} className="text-xs" style={{ color: C.sub }}>Não vou mais</button>}
        </div>}
        <div className="flex gap-2 mt-3 flex-wrap items-center">
          <select value={m.etiqueta || "COMUNICACAO"} onChange={(e) => lote("etiquetar", [m.id], e.target.value)} title="Etiqueta" className="text-xs px-2 py-1.5 rounded-full outline-none" style={{ border: `1px solid ${C.line}`, color: C.text, background: C.panel }}>
            {ETIQUETAS.map((e) => <option key={e.k} value={e.k}>🏷 {e.nome}</option>)}
          </select>
          {m.tarefaId && <button onClick={() => setTarefaMsg(m.tarefaId)} className="ce-bt ce-bt-p text-xs font-semibold px-3 py-1.5 rounded-full" style={{ background: C.accent, color: "#fff" }}>Abrir tarefa</button>}
          <button onClick={() => responder(m)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.text }}>↩ Responder</button>
          {m.excluidaEm
            ? <button onClick={() => lote("restaurar", [m.id])} className="text-xs px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Restaurar</button>
            : <>
              {arquivada
                ? <button onClick={() => lote("desarquivar", [m.id])} className="text-xs px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Desarquivar</button>
                : <button onClick={() => lote("arquivar", [m.id])} className="text-xs px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Arquivar</button>}
              <button onClick={() => lote("excluir", [m.id])} className="text-xs px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: "#D92D20" }}>Excluir</button>
            </>}
          {!m.lida && !arquivada && <button onClick={() => patch(m.id, { lida: true })} className="text-xs px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Marcar lida</button>}
        </div>
      </>
    ),
  });

  const pastas = [
    ["recebidas", "Caixa de entrada", Inbox, dados.naoLidas || 0],
    ["arquivadas", "Arquivadas", Layers, dados.arquivadas.length],
    ["enviadas", "Enviadas", Send, 0],
    ["lixeira", "Lixeira", Trash2, 0],
  ];
  const lista = (aba === "recebidas" ? dados.recebidas.filter(casa) : aba === "arquivadas" ? dados.arquivadas.filter(casa) : aba === "lixeira" ? dados.lixeira.filter(casa) : agruparAvisos(dados.enviadas).filter(casa))
    .filter((m) => !fEtq || m.etiqueta === fEtq || ((m.aviso || m.prioritaria) && aba === "recebidas"));   // v862
  const fixas = aba === "recebidas" ? lista.filter((m) => m.aviso || m.prioritaria) : aba === "arquivadas" ? lista.filter((m) => m.aviso) : [];
  const normais = lista.filter((m) => !fixas.includes(m));
  const vazio = { recebidas: "Nenhuma mensagem recebida.", arquivadas: "Nenhuma mensagem arquivada.", enviadas: "Nenhuma mensagem enviada.", lixeira: "Lixeira vazia." }[aba];
  const selVis = aba === "enviadas" ? [] : normais.map((m) => m.id);
  const selAqui = sel.filter((id) => selVis.includes(id));
  const todas = selVis.length > 0 && selAqui.length === selVis.length;

  return (
    <div className="flex gap-4" style={{ flexDirection: mob ? "column" : "row", alignItems: "flex-start" }}>
      {tarefaMsg && <TarefaDetalhe user={user} id={tarefaMsg} usuarios={usuarios} onClose={() => setTarefaMsg(null)} onMudou={() => {}} editarDireto />}
      {/* v861 — pastas à esquerda, como no Gmail */}
      <div className="shrink-0" style={{ width: mob ? "100%" : 220 }}>
        <button onClick={() => setAba("nova")} className="ce-bt flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-semibold mb-3 shadow-sm" style={{ background: C.accentSoft, color: C.text }}><Pencil size={18} /> Escrever</button>
        <div className={mob ? "flex gap-1 overflow-x-auto" : ""}>
          {pastas.map(([k, l, Ico, n]) => {
            const on = aba === k;
            return (
              <button key={k} onClick={() => { setAba(k); setAberta(null); setSel([]); setFEtq(null); }} className="flex items-center gap-3 px-4 py-1.5 text-sm rounded-full w-full" style={{ background: on && !fEtq ? C.accentSoft : "transparent", color: C.text, fontWeight: on || n ? 700 : 400, whiteSpace: "nowrap" }}>
                <Ico size={16} style={{ color: on ? C.accent : C.sub }} /> <span style={{ flex: 1, textAlign: "left" }}>{l}</span>{n ? <span className="text-xs">{n}</span> : null}
              </button>
            );
          })}
        </div>
        {/* v862 — etiquetas (filtram a pasta aberta) */}
        <div className={mob ? "flex gap-1 overflow-x-auto mt-1" : "mt-4"}>
          {!mob && <div className="px-4 pb-1 text-xs font-semibold" style={{ color: C.sub }}>Etiquetas</div>}
          {ETIQUETAS.map((e) => {
            const on = fEtq === e.k;
            const n = (aba === "nova" ? dados.recebidas : aba === "arquivadas" ? dados.arquivadas : aba === "lixeira" ? dados.lixeira : aba === "enviadas" ? dados.enviadas : dados.recebidas).filter((m) => m.etiqueta === e.k).length;
            return (
              <button key={e.k} onClick={() => { setFEtq(on ? null : e.k); if (aba === "nova") setAba("recebidas"); setSel([]); setAberta(null); }} className="flex items-center gap-3 px-4 py-1.5 text-sm rounded-full w-full" style={{ background: on ? C.accentSoft : "transparent", color: C.text, fontWeight: on ? 700 : 400, whiteSpace: "nowrap" }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: e.cor, display: "inline-block" }} /> <span style={{ flex: 1, textAlign: "left" }}>{e.nome}</span><span className="text-xs" style={{ color: C.sub }}>{n || ""}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ flex: 1, minWidth: 0, width: mob ? "100%" : undefined }}>
        {aba === "nova" ? (
          <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-xl p-4 max-w-3xl">
            <div className="text-sm font-semibold mb-3">Nova mensagem</div>
            {user.isMaster && <label className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg text-sm cursor-pointer" style={{ background: comp.aviso ? "#001E41" : C.panel2, color: comp.aviso ? "#fff" : C.text, border: `1px solid ${comp.aviso ? C.accent : C.line}` }}>
              <input type="checkbox" checked={comp.aviso} onChange={(e) => setComp((s) => ({ ...s, aviso: e.target.checked }))} />
              <span>📢 <b>Aviso do desenvolvedor</b> <span style={{ opacity: 0.75 }}>— vai para todos os usuários, em destaque e fixo no topo da caixa de entrada até cada um dar "Ciente"</span></span>
            </label>}
            {!comp.aviso && <select value={comp.paraId} onChange={(e) => setComp((s) => ({ ...s, paraId: e.target.value }))} className="w-full mb-3 px-3 py-2 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
              <option value="">Para quem…</option>
              {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome} {u.sobrenome} · {u.setor}</option>)}
            </select>}
            {!comp.aviso && <div className="flex items-center gap-2 mb-3 flex-wrap text-xs">
              <span style={{ color: C.sub }}>Etiqueta:</span>
              {ETIQUETAS.map((e) => { const on = (comp.etiqueta || "COMUNICACAO") === e.k; return (
                <button key={e.k} type="button" onClick={() => setComp((s) => ({ ...s, etiqueta: e.k }))} className="px-3 py-1 rounded-full font-semibold" style={{ border: `1px solid ${on ? e.cor : C.line}`, background: on ? e.cor + "1A" : "transparent", color: on ? e.cor : C.sub }}>{e.nome}</button>); })}
            </div>}
            {comp.aviso ? <CampoAviso texto={comp.texto} setTexto={(t) => setComp((s) => ({ ...s, texto: t }))} arqs={arqs} setArqs={setArqs} />
            : <textarea value={comp.texto} onChange={(e) => setComp((s) => ({ ...s, texto: e.target.value }))} rows={6} placeholder="Escreva a mensagem…" className="w-full px-3 py-2 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}`, resize: "vertical" }} />}
            <div className="flex gap-2 mt-3">
              <button onClick={enviar} disabled={enviando || !podeEnviar} className="px-5 py-2 rounded-full font-semibold flex items-center gap-1" style={{ background: comp.aviso ? "#001E41" : C.accent, color: "#fff", opacity: enviando || !podeEnviar ? 0.5 : 1 }}><Send size={15} /> {comp.aviso ? "Enviar aviso para todos" : "Enviar"}</button>
              <button onClick={() => setAba("recebidas")} className="px-4 py-2 rounded-full text-sm" style={{ color: C.sub }}>Descartar</button>
            </div>
          </div>
        ) : (
          <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-xl overflow-hidden">
            <div className="flex items-center gap-2 px-3 py-2 flex-wrap" style={{ borderBottom: `1px solid ${C.line}` }}>
              {aba !== "enviadas" && <input type="checkbox" title="Selecionar todas" checked={todas} ref={(el) => { if (el) el.indeterminate = selAqui.length > 0 && !todas; }} onChange={() => setSel(todas ? [] : selVis)} style={{ width: 16, height: 16, accentColor: C.accent, cursor: "pointer" }} />}
              {selAqui.length > 0 && <div className="flex items-center gap-1">
                <span className="text-xs font-semibold mr-1" style={{ color: C.text }}>{selAqui.length} selecionada{selAqui.length > 1 ? "s" : ""}</span>
                {aba === "recebidas" && <button onClick={() => lote("arquivar", selAqui)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.text }}>Arquivar</button>}
                {aba === "recebidas" && <button onClick={() => lote("lida", selAqui)} className="text-xs px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Marcar lidas</button>}
                {aba === "arquivadas" && <button onClick={() => lote("desarquivar", selAqui)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.text }}>Mover para a caixa de entrada</button>}
                <select value="" onChange={(e) => e.target.value && lote("etiquetar", selAqui, e.target.value)} className="text-xs px-2 py-1.5 rounded-full outline-none" style={{ border: `1px solid ${C.line}`, color: C.text, background: C.panel }}>
                  <option value="">🏷 Etiquetar…</option>
                  {ETIQUETAS.map((e) => <option key={e.k} value={e.k}>{e.nome}</option>)}
                </select>
                {aba === "lixeira"
                  ? <button onClick={() => lote("restaurar", selAqui)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: C.text }}>Restaurar</button>
                  : <button onClick={() => lote("excluir", selAqui)} className="text-xs font-semibold px-3 py-1.5 rounded-full" style={{ border: `1px solid ${C.line}`, color: "#D92D20" }}>Excluir</button>}
              </div>}
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar mensagens" className="px-4 py-2 rounded-full text-sm outline-none" style={{ background: C.panel2, color: C.text, flex: 1, maxWidth: 520 }} />
              <button onClick={carregar} title="Atualizar" className="px-2 py-1 rounded-full text-base" style={{ color: C.sub }}>⟳</button>
              <span className="text-xs ml-auto" style={{ color: C.sub }}>{lista.length} mensage{lista.length === 1 ? "m" : "ns"}</span>
            </div>
            {aba === "lixeira" && lista.length > 0 && <div className="px-4 py-2 text-xs" style={{ color: C.sub, background: C.panel2, borderBottom: `1px solid ${C.line}` }}>As mensagens que estão na lixeira há mais de 30 dias são apagadas de vez.</div>}
            {fixas.map((m) => CartaoRecebida(m, aba === "arquivadas"))}
            {!lista.length && <div className="px-4 py-8 text-sm text-center" style={{ color: C.sub }}>{q ? "Nada encontrado." : vazio}</div>}
            {aba !== "enviadas" && normais.map((m) => CartaoRecebida(m, aba !== "recebidas"))}
            {aba === "enviadas" && normais.map((m) => m.grupo
              ? LinhaMsg({ m, chave: `g${m.id}`, nome: "📢 Todos (aviso)", negrito: false, chip: m.anexos?.length ? `📎 ${m.anexos.length}` : null, dataExtra: `ciente ${m.lidos}/${m.total}`,
                  detalhe: <><div className="text-sm whitespace-pre-wrap" style={{ color: C.text }}>{m.texto}</div><AnexosAviso user={user} anexos={m.anexos} /></> })
              : LinhaMsg({ m, chave: m.id, nome: `Para: ${m.para?.nome || "?"} ${m.para?.sobrenome || ""}`.trim(), foto: m.para?.fotoBase64, negrito: false, dataExtra: m.lida ? "lida" : "não lida",
                  detalhe: <>
                    <div className="text-xs mb-2" style={{ color: C.sub }}>Para {m.para?.nome} {m.para?.sobrenome} · {quandoData(m.createdAt)} · {m.lida ? "lida" : "não lida"}</div>
                    <div className="text-sm whitespace-pre-wrap" style={{ color: C.text }}>{m.texto}</div>
                  </> }))}
          </div>
        )}
      </div>
    </div>
  );
}

// v861 — "🎨 APROVAÇÃO DE LAYOUT — pedido X" → ["🎨 APROVAÇÃO DE LAYOUT", "pedido X"]
function assuntoDe(t) {
  const s = String(t || "").replace(/\s+/g, " ").trim();
  let best = -1, sep = "";
  for (const x of [" — ", " · ", ": "]) { const i = s.indexOf(x); if (i > 0 && i <= 70 && (best < 0 || i < best)) { best = i; sep = x; } }
  return best < 0 ? ["", s] : [s.slice(0, best), s.slice(best + sep.length)];
}
function dataCurta(d) {
  try {
    const x = new Date(d), h = new Date();
    if (x.toDateString() === h.toDateString()) return x.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (x.getFullYear() === h.getFullYear()) return x.toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
    return x.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  } catch { return ""; }
}

function Inicio({ money, master }) {
  const areas = [
    { l: "Pedidos em aberto", v: "5", sub: "2 entregas nesta semana", c: C.accent },
    { l: "Produção", v: "3", sub: "peças em etapa ativa", c: C.blue },
    { l: "Compras", v: "2", sub: "OCs pendentes · 3 PICs hoje", c: C.yellow },
    { l: "Estoque", v: "3", sub: "artigos endereçados", c: C.green },
    ...(master ? [{ l: "Valor em estoque", v: money(19998), sub: "custo total", c: C.text }] : []),
  ];
  const bars = STATUS_COL.map((s) => ({ s, n: PEDIDOS.filter((p) => p.status === s).length }));
  const maxB = Math.max(...bars.map((b) => b.n), 1);
  const etapas = [
    { e: "Corte", n: 1 }, { e: "Personalização", n: 1 }, { e: "Costura", n: 1 }, { e: "Acabamento", n: 0 },
  ];
  const maxE = Math.max(...etapas.map((x) => x.n), 1);
  return (
    <div>
      <div className="grid gap-4 mb-6" style={{ gridTemplateColumns: `repeat(${areas.length}, minmax(0,1fr))` }}>
        {areas.map((a) => (
          <div key={a.l} className="rounded-lg p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="text-xs mb-2" style={{ color: C.sub }}>{a.l}</div>
            <div className="text-2xl font-bold" style={{ color: a.c }}>{a.v}</div>
            <div className="text-xs mt-1" style={{ color: C.sub }}>{a.sub}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="rounded-lg p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="text-sm font-semibold mb-4">Pedidos por status</div>
          {bars.map((b) => (
            <div key={b.s} className="flex items-center gap-3 mb-2">
              <div className="w-36 text-xs" style={{ color: C.sub }}>{b.s}</div>
              <div className="flex-1 h-5 rounded" style={{ background: C.panel2 }}>
                <div className="h-5 rounded flex items-center px-2 text-xs font-medium" style={{ width: `${(b.n / maxB) * 100}%`, background: STATUS_COLOR[b.s], color: "#fff", minWidth: 24 }}>{b.n}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="rounded-lg p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="text-sm font-semibold mb-4">Produção por etapa</div>
          {etapas.map((x) => (
            <div key={x.e} className="flex items-center gap-3 mb-2">
              <div className="w-36 text-xs" style={{ color: C.sub }}>{x.e}</div>
              <div className="flex-1 h-5 rounded" style={{ background: C.panel2 }}>
                <div className="h-5 rounded flex items-center px-2 text-xs font-medium" style={{ width: `${(x.n / maxE) * 100}%`, background: C.accent, color: "#fff", minWidth: 24 }}>{x.n}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Pedidos({ tab, setTab, money }) {
  const tabs = [
    { k: "lista", label: "Lista", icon: LayoutList },
    { k: "kanban", label: "Kanban", icon: Trello },
    { k: "dash", label: "Dashboard", icon: LayoutDashboard },
    { k: "cal", label: "Calendário", icon: CalendarDays },
  ];
  return (
    <div>
      <div className="flex items-center gap-1 mb-5">
        {tabs.map((t) => {
          const Ico = t.icon; const on = tab === t.k;
          return (
            <button key={t.k} onClick={() => setTab(t.k)} className="flex items-center gap-2 px-3 py-1.5 rounded-md"
              style={{ background: on ? "#E9EDF3" : C.panel, color: on ? "#001E41" : C.sub, border: `1px solid ${on ? "#C5CDD8" : C.line}` }}>
              <Ico size={15} /> {t.label}
            </button>
          );
        })}
        <button className="ce-bt ce-bt-p flex items-center gap-1 ml-auto px-3 py-1.5 rounded-md font-medium" style={{ background: C.accent, color: "#fff" }}><Plus size={15} /> Novo PV</button>
      </div>
      {tab === "lista" && <Lista />}
      {tab === "kanban" && <Kanban />}
      {tab === "dash" && <Dash money={money} />}
      {tab === "cal" && <Calendario />}
    </div>
  );
}

function Lista() {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-hidden">
      <div className="grid grid-cols-12 px-4 py-2 text-xs font-semibold" style={{ color: C.sub, borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
        <div className="col-span-2">PV</div><div className="col-span-3">Cliente</div><div className="col-span-3">Peças</div>
        <div className="col-span-1">Qtd</div><div className="col-span-2">Status</div><div className="col-span-1">Entrega</div>
      </div>
      {PEDIDOS.map((p) => (
        <div key={p.id} className="grid grid-cols-12 px-4 py-3 items-center" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="col-span-2 font-mono">{p.id}</div>
          <div className="col-span-3 font-medium">{p.cliente}</div>
          <div className="col-span-3" style={{ color: C.sub }}>{p.pecas}</div>
          <div className="col-span-1">{p.qtd}</div>
          <div className="col-span-2"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: STATUS_COLOR[p.status] + "1A", color: STATUS_COLOR[p.status] }}>{p.status}</span></div>
          <div className="col-span-1" style={{ color: C.sub }}>{p.entrega}</div>
        </div>
      ))}
    </div>
  );
}

function Kanban() {
  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {STATUS_COL.map((col) => {
        const items = PEDIDOS.filter((p) => p.status === col);
        return (
          <div key={col} className="w-64 shrink-0">
            <div className="flex items-center gap-2 mb-2 px-1">
              <span className="w-2 h-2 rounded-full" style={{ background: STATUS_COLOR[col] }} />
              <span className="font-semibold text-sm">{col}</span>
              <span className="text-xs" style={{ color: C.sub }}>{items.length}</span>
            </div>
            <div className="flex flex-col gap-2">
              {items.map((p) => (
                <div key={p.id} className="rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 1px 2px rgba(16,24,40,0.05)" }}>
                  <div className="text-xs font-mono mb-1" style={{ color: STATUS_COLOR[col] }}>{p.id}</div>
                  <div className="font-medium">{p.cliente}</div>
                  <div className="text-xs mt-1" style={{ color: C.sub }}>{p.pecas} · {p.qtd} pç</div>
                  <div className="text-xs mt-2 flex items-center gap-1" style={{ color: C.sub }}><CalendarDays size={12} /> {p.entrega}</div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Dash({ money }) {
  const cards = [
    { l: "PVs em aberto", v: "5", c: C.accent },
    { l: "PICs do dia", v: "3", c: C.blue },
    { l: "OCs pendentes", v: "2", c: C.yellow },
    { l: "Valor em estoque", v: money(19998), c: C.green },
  ];
  const bars = STATUS_COL.map((s) => ({ s, n: PEDIDOS.filter((p) => p.status === s).length }));
  const max = Math.max(...bars.map((b) => b.n), 1);
  return (
    <div>
      <div className="grid grid-cols-4 gap-4 mb-6">
        {cards.map((c) => (
          <div key={c.l} className="rounded-lg p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="text-xs mb-2" style={{ color: C.sub }}>{c.l}</div>
            <div className="text-2xl font-bold" style={{ color: c.c }}>{c.v}</div>
          </div>
        ))}
      </div>
      <div className="rounded-lg p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="text-sm font-semibold mb-4">Pedidos por status</div>
        {bars.map((b) => (
          <div key={b.s} className="flex items-center gap-3 mb-2">
            <div className="w-40 text-xs" style={{ color: C.sub }}>{b.s}</div>
            <div className="flex-1 h-5 rounded" style={{ background: C.panel2 }}>
              <div className="h-5 rounded flex items-center px-2 text-xs font-medium" style={{ width: `${(b.n / max) * 100}%`, background: STATUS_COLOR[b.s], color: "#fff", minWidth: 24 }}>{b.n}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Calendario() {
  const dias = ["SEG","TER","QUA","QUI","SEX"];
  const eventos = { QUI: [PEDIDOS[0]], SEX: [PEDIDOS[1], PEDIDOS[3]], TER: [PEDIDOS[4]] };
  return (
    <div className="grid grid-cols-5 gap-3">
      {dias.map((d, i) => (
        <div key={d} className="rounded-lg p-3 min-h-64" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold" style={{ color: C.sub }}>{d}</span>
            <span className="text-lg font-bold">{11 + i}</span>
          </div>
          {(eventos[d] || []).map((p) => (
            <div key={p.id} className="rounded-md p-2 mb-2 text-xs" style={{ background: STATUS_COLOR[p.status] + "1A", borderLeft: `3px solid ${STATUS_COLOR[p.status]}` }}>
              <div className="font-mono" style={{ color: STATUS_COLOR[p.status] }}>{p.id}</div>
              <div>{p.cliente}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Producao() {
  const etapas = ["Corte", "Personalização", "Costura", "Acabamento"];
  const exemplo = {
    "Corte": [PEDIDOS[4]],
    "Personalização": [PEDIDOS[0]],
    "Costura": [PEDIDOS[3]],
    "Acabamento": [],
  };
  return (
    <div>
      <div className="rounded-lg p-3 mb-4 text-xs" style={{ background: C.accentSoft, border: `1px solid ${C.accent}44`, color: C.text }}>
        Módulo em preparação — receberá o fluxo do cronograma (etapas do chão de fábrica), integrado aos pedidos.
      </div>
      <div className="grid grid-cols-4 gap-4">
        {etapas.map((e) => (
          <div key={e}>
            <div className="flex items-center gap-2 mb-2 px-1">
              <span className="w-2 h-2 rounded-full" style={{ background: C.accent }} />
              <span className="font-semibold text-sm">{e}</span>
              <span className="text-xs" style={{ color: C.sub }}>{exemplo[e].length}</span>
            </div>
            <div className="rounded-lg p-2 min-h-40" style={{ background: C.panel2, border: `1px dashed ${C.line}` }}>
              {exemplo[e].map((p) => (
                <div key={p.id} className="rounded-md p-2 mb-2" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                  <div className="text-xs font-mono" style={{ color: C.accent }}>{p.id}</div>
                  <div className="text-sm">{p.cliente}</div>
                  <div className="text-xs" style={{ color: C.sub }}>{p.pecas} · {p.qtd} pç</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// v1006 — TAMANHOS foi para lib/componentesPedido.js (a tela de serviço do PCP também usa)
const COND_PGTO = [
  "30% antecipado 30% entrega e 40% 30d",
  "50% antecipado e 50% entrega",
  "100% entrega",
  "prazo 30 dias",
  "prazo 30/60",
  "prazo 30/45/60",
  "prazo 30/60/90",
  "prazo 30/60/90/120",
  "prazo 30/60/90/120/150",
  "prazo 120",
];
const ppMoney = (n) => "R$ " + Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Autocomplete({ value, onChange, onPick, buscar, render, placeholder, inputStyle }) {
  const [aberto, setAberto] = useState(false);
  const [opcoes, setOpcoes] = useState([]);
  const timer = React.useRef(null);
  const onType = (v) => {
    onChange(v);
    if (timer.current) clearTimeout(timer.current);
    if (!v || v.length < 2) { setOpcoes([]); setAberto(false); return; }
    timer.current = setTimeout(async () => { const r = await buscar(v); setOpcoes(r.slice(0, 8)); setAberto(r.length > 0); }, 150);
  };
  return (
    <div style={{ position: "relative" }}>
      <input value={value} placeholder={placeholder} onChange={(e) => onType(e.target.value)}
        onFocus={() => value && value.length >= 2 && opcoes.length && setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        className="w-full px-2 py-1.5 rounded outline-none text-sm" style={inputStyle || { background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
      {aberto && (
        <div style={{ position: "absolute", zIndex: 30, top: "100%", left: 0, right: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 6, boxShadow: "0 8px 24px rgba(0,0,0,0.15)", maxHeight: 240, overflowY: "auto" }}>
          {opcoes.map((o, i) => (
            <button key={i} onMouseDown={(e) => { e.preventDefault(); onPick(o); setAberto(false); }}
              className="w-full text-left px-3 py-1.5 text-sm" style={{ borderBottom: `1px solid ${C.line}` }}
              onMouseEnter={(e) => (e.currentTarget.style.background = C.panel2)} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
              {render(o)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// v184 — chamadas do PP levam o usuário (rotas só para master, diretoria e Leandro/PCP)
let ppUid = null;
const ppFetch = (url, o = {}) => fetch(url, { ...o, headers: { ...(o.headers || {}), "x-usuario-id": String(ppUid || "") } });
function LancarPP({ user }) {
  ppUid = user?.id;
  const podeLancar = lancaPP(user), veVal = veValoresPP(user);
  const [lista, setLista] = useState([]);
  const [modo, setModo] = useState("lista"); // lista | editor
  const [ppId, setPpId] = useState(null);

  const carregar = async () => {
    try { const d = await ppFetch("/api/pp").then((r) => r.json()); setLista(Array.isArray(d) ? d : []); } catch {}
  };
  useEffect(() => { carregar(); }, []);
  // v320 — subir PV/PP do KM (botão, arrastar ou Ctrl+V): mesmo fluxo do Financeiro › Pedidos em andamento
  const [subindo, setSubindo] = useState(false);
  const [resUp, setResUp] = useState(null);
  const inpUp = React.useRef(null);
  const subir = async (files) => {
    const l = [...(files || [])].filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!l.length || !podeLancar) return;
    setSubindo(true); setResUp(null);
    try {
      const arquivos = [];
      for (const f of l) arquivos.push({ nome: f.name, base64: await new Promise((ok, nok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = nok; r.readAsDataURL(f); }) });
      const r = await ppFetch("/api/pp/importar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ arquivos }) });
      const j = await r.json(); setResUp(r.ok ? j.resultado : [{ nome: "Erro", erro: j.error }]); carregar();
    } catch (e) { setResUp([{ nome: "Erro", erro: e.message }]); }
    setSubindo(false);
  };
  const subirRef = React.useRef(subir); subirRef.current = subir;
  useEffect(() => {
    if (modo !== "lista") return;
    return ouvirColar((fs) => subirRef.current(fs), (m) => setResUp([{ nome: "Colar", erro: m }]));
  }, [modo]);
  const abrirPdf = (p, campo) => window.open(`/api/pp/${p.id}?arquivo=${campo}&_u=${user?.id}`, "_blank");

  // v595 — editor novo (lançamento sem o KM)
  if (modo === "editor") return <PedidoEditor ppId={ppId} podeLancar={podeLancar} veVal={veVal} uid={user?.id} componentes={COMPONENTES} tamanhos={TAMANHOS} imprimir={imprimirPP}
    onVoltar={() => { setModo("lista"); setPpId(null); carregar(); }} />;

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <div className="text-sm" style={{ color: C.sub }}>{lista.length} pedido(s)</div>
        <div className="flex gap-2">
          {podeLancar && <>
            <input ref={inpUp} type="file" accept="application/pdf" multiple className="hidden" onChange={(e) => { subir(e.target.files); e.target.value = ""; }} />
            <button disabled={subindo} onClick={() => inpUp.current?.click()} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold flex items-center gap-1" style={{ background: C.panel, color: C.accent, border: `1px solid ${C.accent}`, opacity: subindo ? 0.5 : 1 }}>
              {subindo ? "Lendo…" : "Subir PV e OP (KM)"}
            </button>
          </>}
          {podeLancar && <button onClick={() => { setPpId(null); setModo("editor"); }} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}>
            <Plus size={16} /> Novo pedido
          </button>}
        </div>
      </div>
      {podeLancar && <div tabIndex={0} title="Clique aqui e aperte Ctrl+V" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); subir(e.dataTransfer.files); }}
        className="rounded-lg px-4 py-2.5 mb-3 text-xs" style={{ border: `1px dashed ${C.line}`, color: C.sub, background: C.panel }}>
        Arraste ou cole (Ctrl+V) os PDFs do KM — PV (pedido de venda) e OP (ordem de produção), vários de uma vez. Os pedidos subidos no Financeiro também aparecem aqui.
      </div>}
      {resUp && <div className="rounded-lg px-4 py-2 mb-3 text-xs" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        {resUp.map((r, i) => <div key={i} style={{ color: r.erro ? "#C33" : C.text }}>{r.erro ? "✗" : "✓"} <b>{r.nome}</b> {r.erro || (r.tipo === "POSICAO" ? `Posição de Vendas · ${r.lidos} lidos, ${r.criados} novo(s)` : `${r.tipo} · pedido ${r.numero} · ${r.cliente || ""}${r.novo ? " · novo" : " · atualizado"}`)}</div>)}
        <button onClick={() => setResUp(null)} className="mt-1" style={{ color: C.sub }}>fechar</button>
      </div>}
      <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-hidden">
        <div className="flex px-4 py-2 text-xs font-semibold" style={{ color: C.sub, borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="w-28">PP nº</div>
          <div className="flex-1">Cliente</div>
          <div className="w-24">OC</div>
          <div className="w-20 text-right">Itens</div>
          {veVal && <div className="w-32 text-right">Valor</div>}
          <div className="w-40 text-center">PDFs</div>
          <div className="w-28"></div>
        </div>
        {lista.length === 0 ? (
          <div className="px-4 py-6 text-sm" style={{ color: C.sub }}>Nenhuma OP ainda.{podeLancar ? ' Clique em "Novo pedido".' : ""}</div>
        ) : lista.map((p) => (
          <div key={p.id} className="flex px-4 py-3 items-center text-sm" style={{ borderBottom: `1px solid ${C.line}` }}>
            <div className="w-28 font-medium">{p.numero || <span style={{ color: C.sub }}>rascunho</span>}
              {/* v595 — situação do lançamento */}
              <div className="text-[10px] font-semibold" style={{ color: p.status === "FATURADO" ? C.blue : p.efetivadoEm ? C.green : p.origem === "PEDIDOS" ? C.sub : C.yellow }}>
                {p.status === "FATURADO" ? "FATURADO" : p.efetivadoEm ? "LANÇADO" : p.origem === "PEDIDOS" ? "" : p.recebendoDetalhes ? "RECEBENDO DETALHES" : "RASCUNHO"}{p.interno ? " · INTERNO" : ""}</div>
              {p.portalClienteId && <div className="text-[10px] font-bold" style={{ color: p.portalStatus === "LIBERADO" && !p.efetivadoEm ? "#12A150" : "#3D6799" }} title="Pedido do portal do cliente">
                PORTAL{p.portalNumero ? ` Nº ${String(p.portalNumero).padStart(4, "0")}` : ""}{!p.efetivadoEm ? ` · ${{ EM_ABERTO: "EM ABERTO (cliente montando)", RECEBENDO_DETALHES: "RECEBENDO DETALHES", LIBERADO: "LIBERADO P/ PRODUÇÃO" }[p.portalStatus] || "CONFERIR"}` : ""}</div>}</div>
            <div className="flex-1 min-w-0">{p.clienteNome || "—"}{p.identificador ? <b style={{ color: C.accent }}> - {p.identificador}</b> : null}
              {(p.anexos || []).length > 0 && <div className="flex flex-wrap gap-1 mt-0.5">
                {p.anexos.map((a) => <button key={a.id} onClick={() => window.open(`/api/pp/${p.id}?anexo=${a.id}&_u=${user?.id}`, "_blank")} className="text-[11px] px-1.5 rounded truncate" style={{ maxWidth: 180, color: "#001E41", border: `1px solid ${C.line}` }} title={a.nome}>📎 {a.nome}</button>)}
              </div>}</div>
            <div className="w-24" style={{ color: C.sub }}>{p.oc || "—"}</div>
            <div className="w-20 text-right" style={{ color: C.sub }}>{p._count?.itens ?? 0}</div>
            {veVal && <div className="w-32 text-right" style={{ color: C.accent, fontWeight: 600 }}>{p.valorTotal != null ? ppMoney(p.valorTotal) : "—"}</div>}
            <div className="w-40 flex justify-center gap-2 text-xs font-semibold">
              {[["temPv", "arquivoPedidoPdf", "PV"], ["temOp", "arquivoOpPdf", "OP"], ["temPc", "arquivoPcPdf", "PC"], ["temLanc", "arquivoLancPdf", "SOL"]].filter(([k]) => p[k]).map(([k, campo, t]) => (
                <button key={k} onClick={() => abrirPdf(p, campo)} className="px-1.5 rounded" style={{ color: "#001E41", border: `1px solid ${C.line}` }} title="Abrir PDF">{t}</button>
              ))}
              {p.origem === "PEDIDOS" && <span className="px-1.5 rounded" style={{ color: C.sub, background: C.panel2 }} title="Veio do upload de PV/OP">KM</span>}
            </div>
            <div className="w-28 flex justify-end gap-2">
              <button onClick={() => { setPpId(p.id); setModo("editor"); }} className="ce-bt text-xs px-2 py-1 rounded" style={{ color: C.accent, border: `1px solid ${C.accent}` }}>Abrir</button>
              {podeLancar && <button title="Excluir" onClick={async () => {
                // v671 — pedido com número (KM ou lançado) vai para a lixeira de pedidos, com justificativa; rascunho sem número é apagado
                if (p.numero) {
                  const motivo = await perguntar(`Excluir o pedido ${p.numero} (${p.clienteNome || ""})?\n\nEle vai para a lixeira (Operação › Excluídos) e deixa de aparecer na produção, compras, faturamento e previsões; o KM não o recria. Dá para restaurar.\n\nJustificativa (obrigatória):`, "");
                  if (motivo === null || motivo === undefined) return;
                  if (String(motivo).trim().length < 5) return alerta("Escreva a justificativa da exclusão (mínimo 5 caracteres).");
                  const r = await ppFetch(`/api/pp/${p.id}?motivo=${encodeURIComponent(motivo)}`, { method: "DELETE" });
                  const j = await r.json().catch(() => ({})); if (!r.ok) return alerta(j.error || "Não foi possível excluir.");
                } else if (await confirmar("Excluir este rascunho?")) await ppFetch(`/api/pp/${p.id}`, { method: "DELETE" });
                else return;
                carregar();
              }} style={{ color: "#C77" }}><Trash2 size={15} /></button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function novoItem() {
  return { tipoPecaNome: "POLO", codigo: "", descricao: "", valorUnitario: "", grade: TAMANHOS.map((t) => ({ tam: t, qtd: "" })), parametros: {}, fotoBase64: "" };
}

function PpEditor({ ppId, onVoltar, podeLancar = true, veVal = true }) {
  const [f, setF] = useState({
    numero: "", clienteNome: "", clienteCnpj: "", clienteIe: "", clienteEndereco: "", clienteContato: "",
    oc: "", condicaoPagamento: "", prazoEntrega: "", dtDespacho: "", tipoPedido: "", vendedor: "", obs: "",
    arquivoPcPdf: "", arquivoLancPdf: "", arquivoPedidoPdf: "", arquivoOpPdf: "",
  });
  const [itens, setItens] = useState([novoItem()]);
  const [salvando, setSalvando] = useState(false);
  const [carregado, setCarregado] = useState(!ppId);
  const [clientes, setClientes] = useState([]);
  const [artigos, setArtigos] = useState([]);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    fetch("/api/clientes").then((r) => r.json()).then((d) => setClientes(Array.isArray(d) ? d : [])).catch(() => {});
    fetch("/api/artigos").then((r) => r.json()).then((d) => setArtigos(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  const norm = (s) => (s == null ? "" : String(s)).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const buscarCliente = async (q) => {
    const n = norm(q);
    return clientes.filter((c) => norm([c.razaoSocial, c.nomeFantasia, c.cnpj].filter(Boolean).join(" ")).includes(n));
  };
  const buscarArtigo = async (q) => {
    const n = norm(q);
    return artigos.filter((a) => norm([a.nome, a.artigoInterno, a.codigo, a.cor].filter(Boolean).join(" ")).includes(n));
  };
  const pickCliente = (c) => setF((s) => ({
    ...s,
    clienteNome: c.razaoSocial || c.nomeFantasia || "",
    clienteCnpj: fmtCnpj(c.cnpj),
    clienteIe: c.inscricaoEstadual || "",
    clienteEndereco: [c.logradouro, c.numero, c.bairro, c.municipio && `${c.municipio}${c.uf ? "/" + c.uf : ""}`, c.cep].filter(Boolean).join(", "),
    clienteContato: c.preposto || c.telefones || "",
  }));

  useEffect(() => {
    if (!ppId) return;
    ppFetch(`/api/pp/${ppId}`).then((r) => r.json()).then((d) => {
      setF({
        numero: d.numero || "", clienteNome: d.clienteNome || "", clienteCnpj: d.clienteCnpj || "", clienteIe: d.clienteIe || "",
        clienteEndereco: d.clienteEndereco || "", clienteContato: d.clienteContato || "", oc: d.oc || "",
        condicaoPagamento: d.condicaoPagamento || "", prazoEntrega: d.prazoEntrega || "", dtDespacho: d.dtDespacho || "",
        tipoPedido: d.tipoPedido || "", vendedor: d.vendedor || "", obs: d.obs || "",
        arquivoPcPdf: d.arquivoPcPdf || "", arquivoLancPdf: d.arquivoLancPdf || "", arquivoPedidoPdf: d.arquivoPedidoPdf || "", arquivoOpPdf: d.arquivoOpPdf || "",
      });
      setItens((d.itens || []).map((it) => ({
        tipoPecaNome: it.tipoPecaNome || "POLO", codigo: it.codigo || "", descricao: it.descricao || "",
        valorUnitario: it.valorUnitario != null ? String(it.valorUnitario).replace(".", ",") : "",
        grade: it.gradeJson ? JSON.parse(it.gradeJson) : TAMANHOS.map((t) => ({ tam: t, qtd: "" })),
        parametros: it.parametrosJson ? JSON.parse(it.parametrosJson) : {},
        fotoBase64: it.fotoBase64 || "",
      })));
      setCarregado(true);
    });
  }, [ppId]);

  const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result)); fr.readAsDataURL(file); });

  const aoAnexar = async (campo, file) => {
    const b64 = await readB64(file);
    set(campo, b64);
    if (campo === "arquivoPedidoPdf" || campo === "arquivoLancPdf") {
      const body = campo === "arquivoPedidoPdf" ? { pedidoBase64: b64 } : { lancBase64: b64 };
      try {
        const d = await ppFetch("/api/pp/parse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
        setF((s) => {
          const n = { ...s };
          for (const k of ["numero", "clienteNome", "clienteCnpj", "clienteIe", "clienteEndereco", "oc", "prazoEntrega", "dtDespacho", "tipoPedido", "vendedor"]) if (d[k]) n[k] = d[k];
          if (d.condicaoPagamento) { const achou = COND_PGTO.find((c) => c.toLowerCase() === String(d.condicaoPagamento).toLowerCase()); n.condicaoPagamento = achou || d.condicaoPagamento; }
          return n;
        });
        if (Array.isArray(d.itens) && d.itens.length) {
          setItens(d.itens.map((it) => ({
            tipoPecaNome: it.tipoPecaNome || "POLO", codigo: it.codigo || "", descricao: it.descricao || "",
            valorUnitario: it.valorUnitario || "",
            grade: Array.isArray(it.grade) && it.grade.length ? it.grade : TAMANHOS.map((t) => ({ tam: t, qtd: "" })),
            parametros: it.parametros || {}, fotoBase64: "",
          })));
        }
      } catch {}
    }
  };

  const somaItem = (it) => it.grade.reduce((s, g) => s + (parseFloat(String(g.qtd).replace(",", ".")) || 0), 0);
  const totalItem = (it) => somaItem(it) * (parseFloat(String(it.valorUnitario).replace(",", ".")) || 0);
  const totalGeral = itens.reduce((s, it) => s + totalItem(it), 0);
  const totalPecas = itens.reduce((s, it) => s + somaItem(it), 0);

  const upItem = (i, patch) => setItens((arr) => arr.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const upGrade = (i, gi, qtd) => setItens((arr) => arr.map((it, j) => (j === i ? { ...it, grade: it.grade.map((g, k) => (k === gi ? { ...g, qtd } : g)) } : it)));
  const upParam = (i, nome, val) => setItens((arr) => arr.map((it, j) => (j === i ? { ...it, parametros: { ...it.parametros, [nome]: val } } : it)));

  const salvar = async (imprimirDepois) => {
    setSalvando(true);
    const payload = {
      ...f, valorTotal: totalGeral,
      itens: itens.map((it) => ({
        tipoPecaNome: it.tipoPecaNome, codigo: it.codigo, descricao: it.descricao,
        quantidade: somaItem(it), valorUnitario: it.valorUnitario, valorTotal: totalItem(it),
        gradeJson: JSON.stringify(it.grade), parametrosJson: JSON.stringify(it.parametros), fotoBase64: it.fotoBase64,
      })),
    };
    const url = ppId ? `/api/pp/${ppId}` : "/api/pp";
    // sempre cria novo se não tiver id; edição simples recria via delete+create
    let novoId = ppId;
    if (ppId) { await ppFetch(`/api/pp/${ppId}`, { method: "DELETE" }); }
    const r = await ppFetch("/api/pp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const d = await r.json();
    setSalvando(false);
    if (!r.ok) { alerta(d.error || "Erro ao salvar."); return; }
    if (imprimirDepois) imprimirPP({ ...f, valorTotal: totalGeral }, itens, totalPecas, totalGeral, false);
    onVoltar();
  };

  if (!carregado) return <div style={{ color: C.sub }}>Carregando…</div>;

  const anexo = (label, campo) => (
    <div className="flex-1">
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <label className="block px-3 py-2 rounded cursor-pointer text-sm text-center" style={{ background: f[campo] ? C.greenSoft : C.panel2, color: f[campo] ? C.green : C.sub, border: `1px dashed ${f[campo] ? C.green : C.line}` }}>
        {f[campo] ? "✓ anexado (trocar)" : "Selecionar PDF"}
        <input type="file" accept=".pdf" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (file) aoAnexar(campo, file); }} />
      </label>
    </div>
  );

  return (
    <div className="pb-10">
      <div className="flex items-center justify-between mb-4">
        <button onClick={onVoltar} className="text-sm" style={{ color: C.sub }}>← Voltar</button>
        <div className="flex gap-2">
          <button onClick={() => imprimirPP({ ...f, valorTotal: totalGeral }, itens, totalPecas, totalGeral, false)} className="px-4 py-2 rounded flex items-center gap-1" style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}` }}><Printer size={16} /> Imprimir OP</button>
          {veVal && <button onClick={() => imprimirPP({ ...f, valorTotal: totalGeral }, itens, totalPecas, totalGeral, true)} className="px-4 py-2 rounded flex items-center gap-1" style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}` }}><Printer size={16} /> Imprimir PV</button>}
          {podeLancar && <button onClick={() => salvar(false)} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar OP"}</button>}
        </div>
      </div>

      {!podeLancar && <div className="rounded-lg px-4 py-2 mb-4 text-xs" style={{ background: C.panel2, color: C.sub }}>Somente leitura{veVal ? "" : " · valores do pedido ocultos"}.</div>}
      <fieldset disabled={!podeLancar} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      {/* Anexos */}
      {podeLancar && <div className="rounded-lg p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="font-semibold text-sm mb-3">Anexos do pedido</div>
        <div className="flex gap-3">
          {anexo("1 · PC do cliente", "arquivoPcPdf")}
          {anexo("2 · Solicitação de lançamento", "arquivoLancPdf")}
          {anexo("3 · Pedido (base da OP)", "arquivoPedidoPdf")}
          {anexo("4 · Ordem de produção (KM)", "arquivoOpPdf")}
        </div>
      </div>}

      {/* Cabeçalho */}
      <div className="rounded-lg p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="font-semibold text-sm mb-3">Dados do pedido</div>
        <div className="grid grid-cols-4 gap-3">
          <In label="OP nº" value={f.numero} onChange={(e) => set("numero", e.target.value)} placeholder="ex.: 26070078" />
          <In label="OC do cliente" value={f.oc} onChange={(e) => set("oc", e.target.value)} />
          <In label="Tipo de pedido" value={f.tipoPedido} onChange={(e) => set("tipoPedido", e.target.value)} />
          <In label="Vendedor" value={f.vendedor} onChange={(e) => set("vendedor", e.target.value)} />
          <div className="col-span-2">
            <div className="text-xs mb-1" style={{ color: C.sub }}>Cliente <span style={{ color: C.accent }}>· busca no banco de dados</span></div>
            <Autocomplete value={f.clienteNome} onChange={(v) => set("clienteNome", v)} buscar={buscarCliente} onPick={pickCliente}
              placeholder="Digite o nome do cliente…"
              render={(c) => <span><b>{c.razaoSocial || c.nomeFantasia}</b> <span style={{ color: C.sub }}>· {fmtCnpj(c.cnpj)}{c.municipio ? " · " + c.municipio : ""}</span></span>} />
          </div>
          <In label="CNPJ" value={f.clienteCnpj} onChange={(e) => set("clienteCnpj", e.target.value)} />
          <In label="Inscr. estadual" value={f.clienteIe} onChange={(e) => set("clienteIe", e.target.value)} />
          <div className="col-span-3"><In label="Endereço" value={f.clienteEndereco} onChange={(e) => set("clienteEndereco", e.target.value)} /></div>
          <In label="Contato" value={f.clienteContato} onChange={(e) => set("clienteContato", e.target.value)} />
          <div>
            <div className="text-xs mb-1" style={{ color: C.sub }}>Condição de pagamento</div>
            <select value={f.condicaoPagamento} onChange={(e) => set("condicaoPagamento", e.target.value)} className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
              <option value="">Selecione…</option>
              {f.condicaoPagamento && !COND_PGTO.includes(f.condicaoPagamento) && <option value={f.condicaoPagamento}>{f.condicaoPagamento} (do arquivo)</option>}
              {COND_PGTO.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <In label="Prazo de entrega" value={f.prazoEntrega} onChange={(e) => set("prazoEntrega", e.target.value)} />
          <In label="Dt. despacho" value={f.dtDespacho} onChange={(e) => set("dtDespacho", e.target.value)} />
          <div className="col-span-4">
            <div className="text-xs mb-1" style={{ color: C.sub }}>Observações</div>
            <textarea value={f.obs} onChange={(e) => set("obs", e.target.value)} rows={2} className="w-full px-3 py-2 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
          </div>
        </div>
      </div>

      {/* Itens */}
      {itens.map((it, i) => (
        <div key={i} className="rounded-lg p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="flex items-center justify-between mb-3">
            <div className="font-semibold text-sm">Peça {i + 1}</div>
            {podeLancar && <button onClick={() => setItens((arr) => arr.filter((_, j) => j !== i))} style={{ color: "#C77" }}><Trash2 size={16} /></button>}
          </div>
          <div className="grid grid-cols-5 gap-3 mb-3">
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Tipo de peça</div>
              <select value={it.tipoPecaNome} onChange={(e) => upItem(i, { tipoPecaNome: e.target.value, parametros: {} })} className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
                {Object.keys(COMPONENTES).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <In label="Código" value={it.codigo} onChange={(e) => upItem(i, { codigo: e.target.value })} />
            <div className="col-span-2"><In label="Descrição do produto" value={it.descricao} onChange={(e) => upItem(i, { descricao: e.target.value })} /></div>
            {veVal ? <In label="Valor unitário (R$)" value={it.valorUnitario} onChange={(e) => upItem(i, { valorUnitario: e.target.value })} placeholder="0,00" /> : <div />}
          </div>

          <div className="flex gap-4">
            {/* Foto */}
            <div className="w-40 shrink-0">
              <div className="text-xs mb-1" style={{ color: C.sub }}>Foto da peça</div>
              <label className="block rounded cursor-pointer overflow-hidden" style={{ border: `1px dashed ${C.line}`, height: 150, background: C.panel2 }}>
                {it.fotoBase64
                  ? <img src={it.fotoBase64} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : <div className="flex items-center justify-center h-full text-xs text-center px-2" style={{ color: C.sub }}>Clique para adicionar foto</div>}
                <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (file) upItem(i, { fotoBase64: await readB64(file) }); }} />
              </label>
              {it.fotoBase64 && <button onClick={() => upItem(i, { fotoBase64: "" })} className="text-xs mt-1" style={{ color: "#C77" }}>remover foto</button>}
            </div>

            {/* Grade + Parâmetros */}
            <div className="flex-1 min-w-0">
              <div className="text-xs mb-1" style={{ color: C.sub }}>Grade (quantidade por tamanho) · total {somaItem(it)} pç{veVal ? ` · ${ppMoney(totalItem(it))}` : ""}</div>
              <div className="grid grid-cols-9 gap-1 mb-3">
                {it.grade.map((g, gi) => (
                  <div key={g.tam}>
                    <div className="text-center text-xs font-semibold py-0.5" style={{ color: C.sub }}>{g.tam}</div>
                    <input value={g.qtd} onChange={(e) => upGrade(i, gi, e.target.value)} className="w-full px-1 py-1 rounded outline-none text-center text-sm" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
                  </div>
                ))}
              </div>

              <div className="text-xs mb-1" style={{ color: C.sub }}>Parâmetros — {it.tipoPecaNome}</div>
              <div className="grid grid-cols-2 gap-2">
                {COMPONENTES[it.tipoPecaNome].map((comp) => (
                  <ParamLinha key={comp} comp={comp} valor={it.parametros[comp]} onChange={(v) => upParam(i, comp, v)} buscarArtigo={buscarArtigo} />
                ))}
              </div>
            </div>
          </div>
        </div>
      ))}

      {podeLancar && <button onClick={() => setItens((arr) => [...arr, novoItem()])} className="ce-bt ce-bt-p px-4 py-2 rounded font-medium flex items-center gap-1" style={{ background: C.panel, color: C.accent, border: `1px solid ${C.accent}` }}>
        <Plus size={16} /> Adicionar peça
      </button>}
      </fieldset>

      <div className="mt-4 flex justify-end text-sm" style={{ color: C.sub }}>
        Total do pedido: <b className="ml-2" style={{ color: C.accent }}>{totalPecas} peças{veVal ? ` · ${ppMoney(totalGeral)}` : ""}</b>
      </div>
    </div>
  );
}

function ParamLinha({ comp, valor, onChange, buscarArtigo }) {
  const isTecido = comp === "TECIDO";
  if (isTecido) {
    const v = valor && typeof valor === "object" ? valor : { tipo: "MALHA", artigo: "", medida: "" };
    const pick = (a) => {
      const tipo = a.categoria === "MALHA" ? "MALHA" : "PLANO";
      const medida = tipo === "MALHA"
        ? (a.rendimento ? `Rend. ${a.rendimento}` : "")
        : (a.largura ? `Larg. ${a.largura}` : "");
      onChange({ tipo, artigo: a.nome || "", medida, artigoId: a.id, composicao: a.composicao || "" });
    };
    return (
      <div className="col-span-2 flex items-center gap-2">
        <span className="w-40 text-sm" style={{ color: C.sub }}>{comp}</span>
        <select value={v.tipo} onChange={(e) => onChange({ ...v, tipo: e.target.value })} className="px-2 py-1 rounded outline-none text-sm" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
          <option>MALHA</option><option>PLANO</option>
        </select>
        <div className="flex-1">
          <Autocomplete value={v.artigo} onChange={(t) => onChange({ ...v, artigo: t })} buscar={buscarArtigo} onPick={pick}
            placeholder="Artigo (busca no estoque)…"
            render={(a) => <span><b>{a.nome}</b> <span style={{ color: C.sub }}>· {a.categoria}{a.cor ? " · " + a.cor : ""}{a.largura ? " · " + a.largura : ""}{a.rendimento ? " · rend " + a.rendimento : ""}</span></span>} />
        </div>
        <input placeholder={v.tipo === "MALHA" ? "Rendimento" : "Consumo/Largura"} value={v.medida} onChange={(e) => onChange({ ...v, medida: e.target.value })} className="w-36 px-2 py-1 rounded outline-none text-sm" style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}66` }} />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <span className="w-40 text-sm truncate" style={{ color: C.sub }} title={comp}>{comp}</span>
      <input value={valor || ""} onChange={(e) => onChange(e.target.value)} className="flex-1 px-2 py-1 rounded outline-none text-sm" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
    </div>
  );
}

// v615 — impressão no padrão novo: PP (sem valores) e PV (com valores) — app/impressaoPedido.js
function imprimirPP(f, itens, totalPecas, totalGeral, comValores = true) { return imprimirPedido(comValores ? "PV" : "PP", f, itens, { componentes: COMPONENTES, alerta }); }
function imprimirPPAntigo(f, itens, totalPecas, totalGeral, comValores = true) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const money = (n) => "R$ " + Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const soma = (it) => it.grade.reduce((s, g) => s + (parseFloat(String(g.qtd).replace(",", ".")) || 0), 0);
  const vun = (it) => parseFloat(String(it.valorUnitario).replace(",", ".")) || 0;

  const itensHtml = itens.map((it, idx) => {
    const grade = it.grade.filter((g) => String(g.qtd).trim() && Number(String(g.qtd).replace(",", ".")) > 0)
      .map((g) => `<span class="cell"><b>${esc(g.tam)}</b> ${esc(g.qtd)}</span>`).join("");
    const params = COMPONENTES[it.tipoPecaNome].map((comp) => {
      let val = it.parametros[comp];
      if (comp === "TECIDO" && val && typeof val === "object") {
        val = `${partesTecido(val).map(esc).join(" · ")}${val.fpp ? " (FPP " + esc(String(val.fpp).padStart(5, "0")) + ")" : ""}`;
      } else { val = esc(val || "—"); }
      return `<tr><td class="pk">${esc(comp)}</td><td>${val}</td></tr>`;
    }).join("");
    const foto = it.fotoBase64 ? `<img class="foto" src="${it.fotoBase64}"/>` : `<div class="foto vazio">sem foto</div>`;
    return `
      <div class="peca">
        <div class="peca-head"><span class="badge">${idx + 1}</span> <b>${esc(it.tipoPecaNome)}</b> — ${esc(it.descricao || "")} ${it.codigo ? `<span class="cod">${esc(it.codigo)}</span>` : ""}</div>
        <div class="peca-body">
          ${foto}
          <div class="peca-info">
            <div class="linha-valor">${soma(it)} pç${comValores ? ` &nbsp;·&nbsp; unit. ${money(vun(it))} &nbsp;·&nbsp; <b>${money(soma(it) * vun(it))}</b>` : ""}</div>
            <div class="grade">${grade || '<span class="cell">—</span>'}</div>
            <table class="params">${params}</table>
          </div>
        </div>
      </div>`;
  }).join("");

  const html = `<!doctype html><html lang="pt-br"><head><meta charset="utf-8"><title>PP ${esc(f.numero || "")}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Montserrat', Arial, sans-serif; color: #1F2733; margin: 0; }
    .top { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #FF6B1A; padding-bottom:10px; margin-bottom:14px; }
    .top img { height: 46px; }
    .top .t { text-align:right; }
    .top .t h1 { color:#001E41; margin:0; font-size:20px; letter-spacing:1px; }
    .top .t .pp { color:#FF6B1A; font-weight:700; font-size:15px; }
    .hdr { display:grid; grid-template-columns: repeat(4, 1fr); gap:6px 16px; font-size:11px; margin-bottom:6px; }
    .hdr .lbl { color:#667085; text-transform:uppercase; font-size:9px; letter-spacing:.5px; }
    .hdr .val { font-weight:600; }
    .fat { background:#F5F6F8; border:1px solid #E4E7EC; border-radius:6px; padding:8px 10px; margin:8px 0 14px; font-size:11px; }
    .peca { border:1px solid #E4E7EC; border-radius:8px; margin-bottom:12px; overflow:hidden; page-break-inside:avoid; }
    .peca-head { background:#001E41; color:#fff; padding:7px 10px; font-size:12px; }
    .peca-head .badge { background:#FF6B1A; color:#fff; border-radius:50%; padding:1px 7px; font-weight:700; margin-right:4px; }
    .peca-head .cod { color:#9db3cc; font-size:10px; margin-left:6px; }
    .peca-body { display:flex; gap:12px; padding:10px; }
    .foto { width:150px; height:150px; object-fit:cover; border-radius:6px; border:1px solid #E4E7EC; }
    .foto.vazio { display:flex; align-items:center; justify-content:center; color:#aab; font-size:10px; }
    .peca-info { flex:1; }
    .linha-valor { font-size:12px; margin-bottom:6px; }
    .grade { display:flex; flex-wrap:wrap; gap:4px; margin-bottom:8px; }
    .grade .cell { border:1px solid #E4E7EC; border-radius:4px; padding:2px 7px; font-size:11px; background:#F5F6F8; }
    .grade .cell b { color:#FF6B1A; }
    table.params { width:100%; border-collapse:collapse; font-size:10.5px; }
    table.params td { border:1px solid #EEF0F3; padding:3px 6px; }
    table.params td.pk { color:#667085; width:38%; text-transform:uppercase; font-size:9.5px; }
    .totais { text-align:right; font-size:13px; margin-top:8px; }
    .totais b { color:#FF6B1A; }
    .obs { font-size:11px; margin-top:10px; }
    .rod { margin-top:16px; border-top:1px solid #E4E7EC; padding-top:6px; font-size:9px; color:#98A2B3; text-align:center; }
  </style></head><body>
    <div class="top">
      <img src="${origin}/meridian-logo.png" onerror="this.style.display='none'"/>
      <div class="t"><h1>PEDIDO DE PRODUÇÃO</h1><div class="pp">PP ${esc(f.numero || "")}</div></div>
    </div>
    <div class="hdr">
      <div><div class="lbl">Cliente</div><div class="val">${esc(f.clienteNome || "—")}</div></div>
      <div><div class="lbl">CNPJ</div><div class="val">${esc(f.clienteCnpj || "—")}</div></div>
      <div><div class="lbl">Insc. estadual</div><div class="val">${esc(f.clienteIe || "—")}</div></div>
      <div><div class="lbl">OC cliente</div><div class="val">${esc(f.oc || "—")}</div></div>
      <div><div class="lbl">Condição pgto</div><div class="val">${esc(f.condicaoPagamento || "—")}</div></div>
      <div><div class="lbl">Prazo entrega</div><div class="val">${esc(f.prazoEntrega || "—")}</div></div>
      <div><div class="lbl">Dt. despacho</div><div class="val">${esc(f.dtDespacho || "—")}</div></div>
      <div><div class="lbl">Vendedor</div><div class="val">${esc(f.vendedor || "—")}</div></div>
    </div>
    <div class="fat"><b>Endereço:</b> ${esc(f.clienteEndereco || "—")} &nbsp;·&nbsp; <b>Contato:</b> ${esc(f.clienteContato || "—")} &nbsp;·&nbsp; <b>Tipo:</b> ${esc(f.tipoPedido || "—")}</div>
    ${itensHtml}
    <div class="totais">Total do pedido: <b>${totalPecas} peças${comValores ? ` · ${money(totalGeral)}` : ""}</b></div>
    ${f.obs ? `<div class="obs"><b>Obs.:</b> ${esc(f.obs)}</div>` : ""}
    ${f.entregasTexto ? `<div class="obs"><b>Locais de entrega:</b><br/>${esc(f.entregasTexto).replace(/\n/g, "<br/>")}</div>` : ""}
    ${f.obsNfTexto ? `<div class="obs"><b>Obs. da NF:</b> ${esc(f.obsNfTexto)}</div>` : ""}
    <div class="rod">MERIDIAN · Confecção de uniformes — documento interno de produção</div>
    <script>window.onload=function(){setTimeout(function(){window.print();},300);}</script>
  </body></html>`;

  const w = window.open("", "_blank");
  if (!w) { alerta("Permita pop-ups para imprimir a OP."); return; }
  w.document.write(html); w.document.close();
}

function PIC() {
  const itens = [
    { art: "Malha PV — Tutti Frutti", pv: "26070040", qtd: "310 kg" },
    { art: "Oxford — Azul Marinho", pv: "25100242", qtd: "120 m" },
    { art: "Zíper 6mm — Preto", pv: "25100242", qtd: "80 un" },
  ];
  return (
    <div className="max-w-3xl">
      <p className="text-sm mb-4" style={{ color: C.sub }}>PIC gerado ao fim do dia com a demanda consolidada de todos os PVs lançados.</p>
      <Tabela cols={["Artigo", "PV origem", "Demanda"]} rows={itens.map((i) => [i.art, i.pv, i.qtd])} />
      <button className="ce-bt ce-bt-p mt-4 px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff" }}>Gerar PIC · enviar a Compras</button>
    </div>
  );
}
function OC({ money }) {
  return (
    <div className="max-w-3xl">
      <p className="text-sm mb-4" style={{ color: C.sub }}>PICs consolidados por fornecedor em ordens de compra.</p>
      <div className="rounded-lg p-4 mb-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex justify-between mb-2"><span className="font-semibold">OC 4471 · Malharia SP</span><span className="font-semibold" style={{ color: C.accent }}>{money(10199)}</span></div>
        <div className="text-xs" style={{ color: C.sub }}>Malha PV Tutti Frutti · 310 kg · fat. 30d · fábrica 05/08 · entrega 08/08</div>
      </div>
      <div className="rounded-lg p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex justify-between mb-2"><span className="font-semibold">OC 4472 · Têxtil MG</span><span className="font-semibold" style={{ color: C.accent }}>{money(2220)}</span></div>
        <div className="text-xs" style={{ color: C.sub }}>Oxford Azul Marinho · 120 m · fat. à vista · fábrica 06/08 · entrega 09/08</div>
      </div>
    </div>
  );
}
// v1534 — crítica do estoque: NFs de compra importadas aguardando a sincronização (item da NF × artigo interno × catálogo) e a entrada
function EntradasNfPendentes({ onMudou }) {
  const [l, setL] = useState([]);
  const [abrir, setAbrir] = useState(null);
  const [Param, setParam] = useState(null);
  const ler = () => fetch(`/api/fiscal/estoque?u=${sessaoId()}`, { cache: "no-store" }).then((r) => r.json()).then((x) => setL(Array.isArray(x.pendentes) ? x.pendentes : [])).catch(() => {});
  useEffect(() => { ler(); import("./parametrizarNf").then((m) => setParam(() => m.default)).catch(() => {}); }, []);
  if (!l.length) return null;
  return (
    <div className="rounded-xl p-3 mb-3" style={{ background: "#FFF7ED", border: "1px solid #FDBA74" }}>
      <div className="flex items-center gap-2 mb-2 text-sm font-bold" style={{ color: "#9A3412" }}><AlertTriangle size={16} /> ENTRADA POR NF aguardando sincronização · {l.length} nota(s)</div>
      <div className="text-xs mb-2" style={{ color: "#9A3412" }}>Case cada item da NF com o artigo interno e o catálogo do fornecedor para a mercadoria entrar no estoque.</div>
      <div className="flex flex-col gap-1">
        {l.map((n) => (
          <div key={n.id} className="flex items-center gap-3 text-xs px-2 py-1.5 rounded-lg" style={{ background: "#fff" }}>
            <b style={{ color: C.navy, minWidth: 70 }}>NF {n.numero}</b>
            <span className="flex-1 truncate">{n.parceiro || "—"}</span>
            <span style={{ color: C.sub }}>{n.emissao ? String(n.emissao).slice(0, 10).split("-").reverse().join("/") : ""}</span>
            <span className="font-semibold" style={{ minWidth: 90, textAlign: "right" }}>{n.valor != null ? Number(n.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : ""}</span>
            <button onClick={() => setAbrir(n.id)} disabled={!Param} className="ce-bt px-2.5 py-1 rounded-lg font-semibold" style={{ background: C.accent, color: "#fff" }}>Sincronizar</button>
            <button onClick={async () => {   /* v1695 — a NF não precisa entrar no estoque */
              const m = await perguntar(`Ignorar a NF ${n.numero} (${n.parceiro || ""}) no estoque?\nEla sai desta lista e não entra no estoque (a nota e as contas continuam no Movimento fiscal).\n\nMotivo (opcional):`, "Coberta pelo inventário de 27/11");
              if (m === null) return;
              const r = await fetch("/api/fiscal/estoque", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId(), acao: "ignorar", id: n.id, motivo: m }) });
              const x = await r.json().catch(() => ({})); if (!r.ok) return alerta(x.error || "Erro."); ler();
            }} className="px-2.5 py-1 rounded-lg font-semibold" style={{ background: "#fff", color: C.sub, border: `1px solid ${C.line}` }}>Ignorar</button>
          </div>))}
      </div>
      {abrir && Param && <Param user={{ id: sessaoId() }} id={abrir} onFim={(x) => { setAbrir(null); ler(); if (x) onMudou?.(); }} />}
    </div>
  );
}
function Estoque({ money, master, registrados }) {   // v1156 — registrados: todos os artigos cadastrados, sem filtro de saldo
  const [fornecedores, setFornecedores] = useState([]);
  const [artigos, setArtigos] = useState([]);
  const [loading, setLoading] = useState(true);
  // v1201 — recarregar (após excluir/substituir/entrada) não desmonta a lista: filtros, guia e ordenação continuam
  const carregar = async (primeira = false) => {
    if (primeira) setLoading(true);
    try {
      const [f, a] = await Promise.all([
        fetch("/api/fornecedores").then((r) => r.json()),
        fetch(registrados ? "/api/artigos" : "/api/artigos?estoque=1").then((r) => r.json()),
      ]);
      setFornecedores(Array.isArray(f) ? f : []);
      setArtigos(Array.isArray(a) ? a : []);
    } catch {}
    setLoading(false);
  };
  useEffect(() => { carregar(true); }, [registrados]);
  const [entM, setEntM] = useState(false), [lix, setLix] = useState(false);   // v1199
  if (loading) return <div style={{ color: C.sub }}>Carregando…</div>;
  return (
    <div>
      {/* v1702 — Lixeira e Entrada manual ficam no cabeçalho do Estoque (EstoqueInicio) */}
      {!registrados && <EntradasNfPendentes onMudou={() => carregar()} />}
      {entM && <EntradaManualEstoque user={{ id: sessaoId() }} onClose={() => { setEntM(false); carregar(); }} />}
      {lix && <LixeiraEstoque user={{ id: sessaoId() }} onClose={() => { setLix(false); carregar(); }} />}
      <div className="text-xs mb-3" style={{ color: C.sub }}>
        {registrados ? "Todos os artigos cadastrados (catálogo, NF, FPP e manual), com ou sem saldo. Ficam salvos para as FPPs e afins; o saldo de estoque só mostra o que entrou por NF ou lançamento manual."
          : "Só o que está em estoque: entra por NF ou lançamento manual (estoque zerado em 27/11/2026 para o inventário). Os artigos cadastrados ficam em Artigos registrados."}
      </div>
      {registrados ? <ArtigosPaneBase artigos={artigos} fornecedores={fornecedores} master={master} money={money} onSaved={carregar} />
        : <ArtigosPane artigos={artigos.filter((a) => Math.abs(Number(a.quantidade) || 0) > 0.0005)} fornecedores={fornecedores} master={master} money={money} onSaved={carregar} modoEstoque />}
    </div>
  );
}
/* ===== FME · Ficha de Movimentação de Estoque ===== */
const FME_SETORES = ["CORTE", "COSTURA", "BORDADO", "SILK", "SUBLIMACAO", "DTF", "EXPEDICAO", "PRODUCAO", "PCP", "ESTOQUE", "COMPRAS", "LOGISTICA", "COMERCIAL", "NORT", "ADMINISTRATIVO", "FINANCEIRO"];
// totais de uma FME por unidade: retirado, devolvido e consumido (retirado - devolvido)
function totaisFmeUn(itens) {
  const ret = {}, dev = {}, cons = {};
  for (const it of (itens || [])) {
    const u = it.unidade || it.artigo?.unidade || "UN";
    const r = Number(it.qtdRetirada) || 0, d = Number(it.qtdDevolvida) || 0;
    ret[u] = (ret[u] || 0) + r; dev[u] = (dev[u] || 0) + d; cons[u] = (cons[u] || 0) + (r - d);
  }
  return { ret, dev, cons };
}
function fmtUn(obj) {
  const e = Object.entries(obj).filter(([, v]) => Math.abs(v) > 0.0001);
  return e.length ? e.map(([u, v]) => `${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${u}`).join(" · ") : "—";
}
const rotuloQtd = (u) => (u === "M" ? "Metragem (m)" : u === "KG" ? "Quantidade (kg)" : "Quantidade (un)");

async function gerarPdfFme(fme, responsavelNome) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a5" }); // 210 x 148 (meia folha)
  const W = 210, M = 10;
  let y = 12;
  const data = (() => { try { return new Date(fme.data || fme.createdAt).toLocaleDateString("pt-BR"); } catch { return ""; } })();

  // cabeçalho
  doc.setFillColor(0, 30, 65); doc.rect(0, 0, W, 7, "F");
  doc.setFontSize(14); doc.setTextColor(0, 30, 65); doc.setFont(undefined, "bold");
  doc.text("MERIDIAN", M, y);
  doc.setFontSize(10); doc.setTextColor(90, 90, 90); doc.setFont(undefined, "normal");
  doc.text("Ficha de Movimentação de Estoque", M + 34, y);
  doc.setFontSize(13); doc.setTextColor(255, 107, 26); doc.setFont(undefined, "bold");
  doc.text(String(fme.numero || ""), W - M, y, { align: "right" });
  y += 7;
  doc.setDrawColor(210, 210, 210); doc.line(M, y, W - M, y); y += 6;

  // dados
  doc.setFontSize(9); doc.setFont(undefined, "normal"); doc.setTextColor(40, 40, 40);
  doc.text(`Data: ${data}`, M, y);
  doc.text(`Solicitante: ${fme.responsavelSetor || "—"}`, M + 130, y);
  y += 5;
  doc.text(`Responsável estoque: ${responsavelNome || "—"}`, M, y);
  y += 5;

  // tabela de itens
  const cols = [
    { t: "Item", x: 10, w: 54 },
    { t: "Cor", x: 64, w: 22 },
    { t: "Pedido", x: 86, w: 20 },
    { t: "Un", x: 106, w: 9 },
    { t: "Qtd retir.", x: 115, w: 22 },
    { t: "Qtd devol.", x: 137, w: 22 },
    { t: "Data dev.", x: 159, w: 22 },
    { t: "Obs", x: 181, w: 19 },
  ];
  doc.setFillColor(241, 243, 245); doc.rect(M, y, W - 2 * M, 7, "F");
  doc.setFontSize(7); doc.setTextColor(90, 90, 90); doc.setFont(undefined, "bold");
  cols.forEach((c) => doc.text(c.t, c.x + 1.2, y + 4.6));
  y += 7;
  doc.setFont(undefined, "normal"); doc.setTextColor(30, 30, 30); doc.setFontSize(8);
  const itens = fme.itens || [];
  itens.forEach((it) => {
    const rowH = 8;
    const nome = it.nomeItem || it.artigo?.nome || "";
    const cor = it.cor || it.artigo?.cor || "";
    const un = it.unidade || it.artigo?.unidade || "";
    const qtd = Number(it.qtdRetirada || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    doc.setDrawColor(225, 225, 225); doc.rect(M, y, W - 2 * M, rowH);
    cols.forEach((c) => { if (c.x > M) doc.line(c.x, y, c.x, y + rowH); });
    doc.text(doc.splitTextToSize(nome, cols[0].w - 3)[0] || "", cols[0].x + 1.5, y + 5.2);
    doc.text(doc.splitTextToSize(cor, cols[1].w - 3)[0] || "", cols[1].x + 1.5, y + 5.2);
    doc.text(String(it.pedidoNumero || it.pedidoProducao || ""), cols[2].x + 1.5, y + 5.2);
    doc.text(String(un), cols[3].x + 1.5, y + 5.2);
    doc.text(qtd, cols[4].x + 1.5, y + 5.2);
    // Qtd devolvida e Obs ficam EM BRANCO (preenchimento à mão)
    y += rowH;
  });
  y += 10;

  // assinaturas
  const sigY = Math.max(y, 118);
  const half = W / 2;
  doc.setDrawColor(120, 120, 120);
  doc.line(M + 6, sigY, half - 8, sigY);
  doc.line(half + 8, sigY, W - M - 6, sigY);
  doc.setFontSize(8); doc.setTextColor(90, 90, 90);
  doc.text("Assinatura do retirante", (M + 6 + half - 8) / 2, sigY + 5, { align: "center" });
  doc.text("Assinatura do estoque", (half + 8 + W - M - 6) / 2, sigY + 5, { align: "center" });

  doc.save(`${fme.numero || "FME"}.pdf`);
}

function AutocompleteArtigo({ artigos, onPick, onNovo, prioritarios = [], fornecedores = [] }) {   // v1698 — prioritarios: artigos das FPPs do pedido (vêm primeiro)
  const [q, setQ] = useState("");
  const [aberto, setAberto] = useState(false);
  const norm = (s) => (s == null ? "" : String(s)).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  // busca por qualquer palavra: todos os termos digitados precisam aparecer (em qualquer ordem/campo) · v1698 — fornecedor também
  const tokens = norm(q).trim().split(/\s+/).filter(Boolean);
  const pri = new Set((prioritarios || []).map(Number));
  const nomeForn = (a) => { const f = a.fornecedor || (fornecedores || []).find((x) => x.id === a.fornecedorId); return f ? `${f.nome || ""} ${f.nomeFantasia || ""} ${f.razaoSocial || ""}` : ""; };
  const disp = artigos.filter((a) => (Number(a.quantidade) || 0) > 0).sort((x, y) => (pri.has(y.id) ? 1 : 0) - (pri.has(x.id) ? 1 : 0));
  const matches = (tokens.length
    ? disp.filter((a) => {
        const hay = norm(`${a.nome} ${a.artigoInterno || ""} ${a.cor || ""} ${a.composicao || ""} ${a.codigo || ""} ${a.especificacao || ""} ${a.unidade || ""} ${a.categoria || ""} ${nomeForn(a)}`);
        return tokens.every((t) => hay.includes(t));
      })
    : disp).slice(0, 40);
  return (
    <div style={{ position: "relative" }}>
      <input value={q} onChange={(e) => { setQ(e.target.value); setAberto(true); }} onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)} placeholder="Digite qualquer palavra do material…"
        className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
      {aberto && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 38, maxHeight: 340, overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, borderRadius: 8, zIndex: 30, boxShadow: "0 8px 24px rgba(0,0,0,.12)" }}>
          {matches.length === 0 && <div className="px-3 py-2 text-xs" style={{ color: C.sub }}>Nenhum material em estoque com esse nome.</div>}
          {matches.map((a) => (
            <button key={a.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(a); setQ(""); setAberto(false); }}
              className="w-full text-left px-3 py-2" style={{ borderBottom: `1px solid ${C.line}` }}>
              <div className="text-sm font-medium" style={{ color: C.text }}>{pri.has(a.id) && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded mr-1.5" style={{ background: C.accentSoft, color: C.accent }}>DO PEDIDO</span>}{a.nome}{a.artigoInterno ? ` · ${a.artigoInterno}` : ""}</div>
              <div className="text-xs flex items-center gap-1" style={{ color: C.sub }}>
                <Bolinha cor={a.cor} hex={a.corHex} mescla={a.corMescla} /> {a.cor || "—"}{nomeForn(a).trim() ? ` · ${(a.fornecedor?.nome || a.fornecedor?.nomeFantasia || (fornecedores || []).find((x) => x.id === a.fornecedorId)?.nome || "")}` : ""} · saldo {Number(a.quantidade).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} {a.unidade}
              </div>
            </button>
          ))}
          {onNovo && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onNovo(); setAberto(false); }}
              className="w-full text-left px-3 py-2 flex items-center gap-1 text-sm font-medium" style={{ color: "#001E41", background: C.accentSoft, position: "sticky", bottom: 0 }}>
              <Plus size={14} /> Cadastrar novo artigo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function FME({ user, perfil }) {
  // v1698 — FME por item: cada material retirado é uma linha (pedido, material, retirado, devolvido, consumido, custo) com a devolução no fim
  const [fmes, setFmes] = useState([]);
  const [artigos, setArtigos] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [novo, setNovo] = useState(false);
  const [hist, setHist] = useState(null);     // fme id para ver histórico
  const [q, setQ] = useState("");
  const [ocup, setOcup] = useState(null);
  const [lixo, setLixo] = useState(null);   // v1699 — FMEs na lixeira
  const [card, setCard] = useState(null);   // v1705 — FME em card PNG
  const [edit, setEdit] = useState(null);   // v1750 — FME em edição

  const verLixeira = () => fetch("/api/fme?lixeira=1", { cache: "no-store" }).then((r) => r.json()).then((l) => setLixo(Array.isArray(l) ? l : [])).catch(() => setLixo([]));
  const excluirFme = async (f) => {
    const its = (f.itens || []).map((it) => `• ${it.nomeItem || it.artigo?.nome}${it.cor ? ` · ${it.cor}` : ""}: ${fmtNum((Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0))} ${it.unidade || ""} volta ao estoque`).join("\n");
    if (!(await confirmar(`Excluir a ${f.numero}?\n\n${its}\n\nOs movimentos dela saem do estoque, o custo sai da DRE do(s) pedido(s) e a FME fica 30 dias na lixeira.`))) return false;
    const r = await fetch(`/api/fme/${f.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id }) });
    const x = await r.json().catch(() => ({})); if (!r.ok) return alerta(x.error || "Erro ao excluir.");
    carregar(); await alerta(x.texto); return true;
  };
  const restaurarFme = async (f) => {
    if (!(await confirmar(`Restaurar a ${f.numero}? O material sai do estoque de novo e o custo volta para o(s) pedido(s).`))) return;
    const r = await fetch(`/api/fme/${f.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "restaurar" }) });
    const x = await r.json().catch(() => ({})); if (!r.ok) return alerta(x.error || "Erro ao restaurar.");
    verLixeira(); carregar();
  };

  const carregar = async () => {
    try {
      const [f, a, u, fo] = await Promise.all([
        fetch("/api/fme", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/artigos").then((r) => r.json()),
        fetch("/api/usuarios/lista").then((r) => r.json()),
        fetch("/api/fornecedores").then((r) => r.json()),
      ]);
      setFmes(Array.isArray(f) ? f : []);
      setArtigos(Array.isArray(a) ? a : []);
      setUsuarios(Array.isArray(u) ? u : []);
      setFornecedores(Array.isArray(fo) ? fo : []);
    } catch {}
    setLoading(false);
  };
  const recarregarArtigos = async () => {
    try { const a = await fetch("/api/artigos").then((r) => r.json()); setArtigos(Array.isArray(a) ? a : []); } catch {}
  };
  useEffect(() => { carregar(); }, []);

  const nomeResp = (id) => { const u = usuarios.find((x) => x.id === id); return u ? `${u.nome} ${u.sobrenome || ""}`.trim() : ""; };
  const quando = (d) => { try { return new Date(d).toLocaleDateString("pt-BR"); } catch { return ""; } };
  const fmtNum = (n) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const brlN = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const normB = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

  const linhas = useMemo(() => fmes.flatMap((f) => (f.itens || []).map((it) => {
    const ret = Number(it.qtdRetirada) || 0, dev = Number(it.qtdDevolvida) || 0, vu = Number(it.valorUnitario ?? it.artigo?.valorUnitario ?? 0) || 0;
    return { f, it, ret, dev, cons: ret - dev, custo: (ret - dev) * vu, pedido: it.pedidoNumero || it.pedidoProducao || "" };
  })), [fmes]);
  const toks = normB(q).split(/\s+/).filter(Boolean);
  const vis = toks.length ? linhas.filter((l) => { const h = normB([l.f.numero, l.f.responsavelSetor, l.pedido, l.it.nomeItem, l.it.artigo?.nome, l.it.cor].join(" ")); return toks.every((t) => h.includes(t)); }) : linhas;

  const devolver = async (l) => {
    const resta = l.ret - l.dev;
    const v = await perguntar(`Devolução ao estoque · ${l.it.nomeItem || l.it.artigo?.nome}${l.it.cor ? ` · ${l.it.cor}` : ""}${l.pedido ? ` · pedido ${l.pedido}` : ""}\nRetirado ${fmtNum(l.ret)} ${l.it.unidade || ""} · já devolvido ${fmtNum(l.dev)} · pode devolver até ${fmtNum(resta)}.\n\nQuantidade devolvida:`, "");
    if (v === null || !String(v).trim()) return;
    setOcup(l.it.id);
    const r = await fetch(`/api/fme/${l.f.id}/devolucao`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens: [{ fmeItemId: l.it.id, qtd: v }], usuarioId: user.id, perfil, quem: `${user.nome || ""} ${user.sobrenome || ""}`.trim().toUpperCase() }) });
    setOcup(null);
    if (!r.ok) { const j = await r.json().catch(() => ({})); return alerta(j.error || "Erro ao registrar a devolução."); }
    carregar();
  };

  if (loading) return <div style={{ color: C.sub }}>Carregando…</div>;
  const G = { display: "grid", gridTemplateColumns: "90px 90px minmax(0,1fr) 100px minmax(0,1.6fr) 110px 110px 110px 110px 116px", columnGap: 12, alignItems: "center" };

  return (
    <div>
      <div className="flex justify-between items-center gap-3 mb-3">
        <div className="flex items-center gap-2 px-2 rounded" style={{ border: `1px solid ${C.line}`, background: C.panel, width: 320 }}>
          <Search size={14} style={{ color: C.sub }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: FME, pedido, material, cor, solicitante…" className="py-1.5 text-sm outline-none flex-1 bg-transparent" />
          {q && <button onClick={() => setQ("")} style={{ color: C.sub }}><X size={13} /></button>}
        </div>
        <div className="text-xs flex-1" style={{ color: C.sub }}>{linhas.length} retirada(s) em {fmes.length} FME(s) · saída por FME e volta por devolução, tudo como movimento do estoque</div>
        <button onClick={verLixeira} className="px-3 py-1.5 rounded-md text-sm flex items-center gap-1" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}><Trash2 size={14} /> Lixeira</button>
        <button onClick={() => setNovo(true)} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md font-medium text-sm flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}><Plus size={15} /> Nova FME</button>
      </div>

      <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-x-auto">
        <div style={{ minWidth: 1100 }}>
          <div className="px-4 py-2 text-xs font-semibold text-center" style={{ ...G, color: C.sub, borderBottom: `1px solid ${C.line}`, background: C.panel2, textTransform: "uppercase" }}>
            <div>FME</div><div>Data</div><div>Solicitante</div><div>Pedido</div><div>Material</div><div>Retirado</div><div>Devolvido</div><div>Consumido</div><div>{veFinanceiro(user) ? "Custo" : ""}</div><div>Ações</div>
          </div>
          {vis.length === 0 && <div className="px-4 py-6 text-sm" style={{ color: C.sub }}>{linhas.length ? "Nada com essa busca." : "Nenhuma FME ainda. Clique em “Nova FME”."}</div>}
          {vis.map((l) => (
            <div key={l.it.id} className="px-4 py-2.5 text-sm text-center" style={{ ...G, borderBottom: `1px solid ${C.line}` }}>
              <button onClick={() => setHist(l.f.id)} className="font-semibold hover:underline" style={{ color: "#001E41" }} title="Histórico da FME">{l.f.numero}</button>
              <div style={{ color: C.sub }}>{quando(l.f.data || l.f.createdAt)}</div>
              <div className="truncate" style={{ color: C.text }} title={l.f.responsavelSetor || ""}>{l.f.responsavelSetor || "—"}</div>
              <div className="font-semibold" style={{ color: l.pedido ? C.navy || C.text : C.sub }}>{l.pedido || "—"}</div>
              <div className="min-w-0 flex items-center justify-center gap-1"><span className="truncate" title={l.it.nomeItem || l.it.artigo?.nome}>{l.it.nomeItem || l.it.artigo?.nome}</span>{(l.it.cor || l.it.artigo?.cor) && <span className="text-xs shrink-0" style={{ color: C.sub }}>· {l.it.cor || l.it.artigo?.cor}</span>}</div>
              <div style={{ color: C.text }}>{fmtNum(l.ret)} {l.it.unidade}</div>
              <div style={{ color: l.dev ? C.green : C.sub }}>{l.dev ? `${fmtNum(l.dev)} ${l.it.unidade || ""}` : "—"}</div>
              <div className="font-semibold" style={{ color: C.accent }}>{fmtNum(l.cons)} {l.it.unidade}</div>
              <div style={{ color: C.text }}>{!veFinanceiro(user) ? "" : l.custo ? brlN(l.custo) : "—"}</div>
              <div className="flex items-center justify-center gap-2">
                {l.ret - l.dev > 0.0001
                  ? <button disabled={ocup === l.it.id} onClick={() => devolver(l)} title="Devolução: o que sobrou volta para o estoque (e sai do custo do pedido)" className="inline-flex items-center justify-center rounded-full" style={{ width: 26, height: 26, background: C.greenSoft, color: C.green, border: `1px solid ${C.green}` }}><IcoSubst size={13} /></button>
                  : <span className="text-[10px]" style={{ color: C.sub }}>devolvido</span>}
                <button onClick={() => setCard({ fme: l.f, resp: nomeResp(l.f.responsavelEstoque) })} title="Card da FME (PNG)" style={{ color: C.sub }}><Printer size={14} /></button>
                <button onClick={() => setEdit(l.f)} title="Editar a FME: quantidades e pedido" style={{ color: C.sub }}><Pencil size={14} /></button>
                <button onClick={() => excluirFme(l.f)} title="Excluir a FME (lixeira): o material volta ao estoque e o custo sai do pedido" style={{ color: C.sub }}><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {novo && <NovaFmeModal user={user} perfil={perfil} artigos={artigos} usuarios={usuarios} fornecedores={fornecedores}
        onArtigosChanged={recarregarArtigos}
        onClose={() => setNovo(false)}
        onSalvo={(fme) => { setNovo(false); setCard({ fme, resp: `${user.nome} ${user.sobrenome || ""}`.trim() }); carregar(); }} />}
      {card && <CardFmeModal fme={card.fme} responsavel={card.resp} onClose={() => setCard(null)} />}
      {hist && <HistoricoFmeModal key={`${hist}-${edit ? 1 : 0}`} fmeId={hist} usuarios={usuarios} user={user} onMudou={carregar} onEditar={(f) => setEdit(f)}
        onExcluir={async (f) => { if (await excluirFme(f) === true) setHist(null); }} onClose={() => setHist(null)} />}
      {edit && <EditarFmeModal fme={edit} user={user} perfil={perfil} onClose={() => setEdit(null)} onSalvo={() => { setEdit(null); carregar(); }} />}
      {lixo && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(0,0,0,.4)", paddingTop: 16 }} onClick={() => setLixo(null)}>
          <div className="rounded-xl w-full max-w-3xl" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
              <div className="font-semibold">Lixeira de FMEs <span className="text-xs font-normal" style={{ color: C.sub }}>· ficam 30 dias e depois somem</span></div>
              <button onClick={() => setLixo(null)} style={{ color: C.sub }}><X size={18} /></button>
            </div>
            <div className="p-5">
              {!lixo.length && <div className="text-sm" style={{ color: C.sub }}>A lixeira está vazia.</div>}
              {lixo.map((f) => (
                <div key={f.id} className="flex items-start gap-3 py-2 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
                  <div className="flex-1">
                    <b style={{ color: C.accent }}>{f.numero}</b> <span style={{ color: C.sub }}>· {quandoData(f.data || f.createdAt)} · {f.responsavelSetor || "—"} · excluída por {f.excluidoPorNome || "—"} em {quandoData(f.excluidoEm)}</span>
                    <div className="text-xs" style={{ color: C.sub }}>{(f.itens || []).map((it) => `${it.pedidoNumero ? `ped. ${it.pedidoNumero} · ` : ""}${it.nomeItem || it.artigo?.nome} ${fmtNum((Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0))} ${it.unidade || ""}`).join(" · ")}</div>
                  </div>
                  <button onClick={() => restaurarFme(f)} className="ce-bt px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}` }}>Restaurar</button>
                </div>))}
            </div>
          </div>
        </div>)}
    </div>
  );
}

function DevolucaoModal({ fme, user, perfil, onClose, onSalvo }) {
  const [linhas, setLinhas] = useState(() => (fme.itens || []).map((it) => ({ it, dev: "" })));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (i, v) => setLinhas((s) => s.map((l, idx) => (idx === i ? { ...l, dev: v } : l)));
  const decLocal = (v) => { let s = String(v).replace(/\s/g, ""); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); const n = parseFloat(s); return isNaN(n) ? null : n; };
  const fmtNum = (n) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const restante = (it) => (Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0);

  const salvar = async () => {
    setErro("");
    const itens = [];
    for (const l of linhas) {
      const q = decLocal(l.dev);
      if (!q) continue;
      if (q <= 0) return setErro("Quantidade de devolução inválida.");
      if (q > restante(l.it) + 1e-9) return setErro(`Devolução maior que o retirado em ${l.it.nomeItem || l.it.artigo?.nome} (resta ${fmtNum(restante(l.it))}).`);
      itens.push({ fmeItemId: l.it.id, qtd: l.dev });
    }
    if (!itens.length) return setErro("Informe a quantidade a devolver em pelo menos um item.");
    setSalvando(true);
    const r = await fetch(`/api/fme/${fme.id}/devolucao`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens, usuarioId: user.id, perfil }) });
    setSalvando(false);
    if (!r.ok) { const j = await r.json().catch(() => ({})); return setErro(j.error || "Erro ao registrar devolução."); }
    onSalvo();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(0,0,0,.4)", paddingTop: 16 }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-4xl" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold">Registrar devolução · {fme.numero}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5">
          <div className="text-xs mb-3" style={{ color: C.sub }}>As quantidades retiradas ficam congeladas. Informe só o que está voltando pro estoque — o resto conta como <b>consumido</b> (retirado − devolvido). O saldo é atualizado e o retorno entra no histórico.</div>
          <div style={{ border: `1px solid ${C.line}`, borderRadius: 8 }} className="overflow-x-auto">
            <div style={{ minWidth: 720 }}>
              <div className="flex items-center gap-4 px-3 py-2 text-xs font-semibold" style={{ color: C.sub, background: C.panel2, textTransform: "uppercase" }}>
                <div className="flex-1">Material</div><div className="w-24">Cor</div><div className="w-24 text-right">Retirado</div><div className="w-24 text-right">Devolvido</div><div className="w-32">Devolver agora</div><div className="w-24 text-right">Consumido</div>
              </div>
              {linhas.map((l, i) => {
                const retir = Number(l.it.qtdRetirada) || 0;
                const jaDev = Number(l.it.qtdDevolvida) || 0;
                const agora = decLocal(l.dev) || 0;
                const consumido = retir - jaDev - agora;
                const podeDevolver = restante(l.it) > 0.0001;
                return (
                  <div key={l.it.id} className="flex items-center gap-4 px-3 py-2" style={{ borderTop: `1px solid ${C.line}` }}>
                    <div className="flex-1 text-sm" style={{ color: C.text }}>{l.it.nomeItem || l.it.artigo?.nome}</div>
                    <div className="w-24 text-sm flex items-center gap-1" style={{ color: C.sub }}><Bolinha cor={l.it.cor || l.it.artigo?.cor} /> {(l.it.cor || l.it.artigo?.cor) || "—"}</div>
                    <div className="w-24 text-right text-sm" style={{ color: C.sub }}>{fmtNum(retir)} {l.it.unidade}</div>
                    <div className="w-24 text-right text-sm" style={{ color: C.green }}>{fmtNum(jaDev)}</div>
                    <div className="w-32">
                      {podeDevolver
                        ? <input value={l.dev} onChange={(e) => set(i, e.target.value)} inputMode="decimal" placeholder={`0 ${l.it.unidade || ""}`} className="w-full px-2 py-1 rounded outline-none text-sm" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
                        : <span className="text-xs" style={{ color: C.sub }}>—</span>}
                    </div>
                    <div className="w-24 text-right text-sm font-semibold" style={{ color: C.accent }}>{fmtNum(consumido)}</div>
                  </div>
                );
              })}
            </div>
          </div>
          {erro && <div className="text-xs mt-2" style={{ color: "#D64545" }}>{erro}</div>}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Registrar devolução"}</button>
        </div>
      </div>
    </div>
  );
}

function HistoricoFmeModal({ fmeId, usuarios, user, onMudou, onEditar, onExcluir, onClose }) {
  const [fme, setFme] = useState(null);
  const [loading, setLoading] = useState(true);
  const ler = () => fetch(`/api/fme/${fmeId}`, { cache: "no-store" }).then((r) => r.json()).then((d) => { setFme(d && d.id ? d : null); setLoading(false); }).catch(() => setLoading(false));
  useEffect(() => { ler(); }, [fmeId]);
  // v1750 — corrigir ou apagar um movimento da FME (o estoque recebe a diferença)
  const mov = async (m, excluir) => {
    const saida = m.tipo === "SAIDA", nome = `${saida ? "saída" : "retorno"} de ${fmtNum(m.quantidade)} ${m.artigo?.unidade || ""} · ${m.artigo?.nome}`;
    let quantidade;
    if (excluir) {
      if (!(await confirmar(`Excluir a ${nome}?\n\n${saida ? "O material sai da FME e volta ao estoque, com as devoluções dele." : "A quantidade devolvida sai do estoque e volta a contar como consumida."}`))) return;
    } else {
      quantidade = await perguntar(`Corrigir a ${nome}\n\nQuantidade certa:`, Number(m.quantidade).toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 3 }));
      if (quantidade === null || !String(quantidade).trim()) return;
    }
    const r = await fetch(`/api/fme/${fmeId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, movId: m.id, ...(excluir ? { excluir: true } : { quantidade }) }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) return alerta(j.error || "Erro ao salvar.");
    ler(); onMudou?.();
  };
  const nomeUser = (id) => { const u = (usuarios || []).find((x) => x.id === id); return u ? `${u.nome} ${u.sobrenome || ""}`.trim() : (id ? "—" : "—"); };
  const dataHora = (d) => { try { return new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
  const fmtNum = (n) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(0,0,0,.4)", paddingTop: 16 }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-2xl" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold">Histórico · {fme?.numero || "FME"}</div>
          <div className="flex items-center gap-2">
            {fme && !fme.excluidoEm && <>
              <button onClick={() => onEditar(fme)} className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.text }}><Pencil size={13} /> Editar</button>
              <button onClick={() => onExcluir(fme)} className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.red || "#D92D20" }}><Trash2 size={13} /> Excluir</button></>}
            <button onClick={onClose} className="ml-1" style={{ color: C.sub }}><X size={18} /></button>
          </div>
        </div>
        <div className="p-5">
          {loading && <div style={{ color: C.sub }}>Carregando…</div>}
          {!loading && !fme && <div style={{ color: C.sub }}>Não foi possível carregar.</div>}
          {fme && (
            <>
              <div className="text-xs mb-4" style={{ color: C.sub }}>{fme.setorDemandante} · Solicitante {fme.responsavelSetor || "—"} · Data {dataHora(fme.data || fme.createdAt)}</div>
              {(() => { const t = totaisFmeUn(fme.itens); return (
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div className="rounded-lg p-2" style={{ background: C.panel2, border: `1px solid ${C.line}` }}><div className="text-xs" style={{ color: C.sub }}>Retirado</div><div className="text-sm font-bold" style={{ color: C.text }}>{fmtUn(t.ret)}</div></div>
                  <div className="rounded-lg p-2" style={{ background: C.greenSoft, border: `1px solid ${C.green}44` }}><div className="text-xs" style={{ color: C.green }}>Devolvido</div><div className="text-sm font-bold" style={{ color: C.text }}>{fmtUn(t.dev)}</div></div>
                  <div className="rounded-lg p-2" style={{ background: C.accentSoft, border: `1px solid ${C.accent}44` }}><div className="text-xs" style={{ color: C.accent }}>Consumido</div><div className="text-sm font-bold" style={{ color: C.text }}>{fmtUn(t.cons)}</div></div>
                </div>
              ); })()}
              <div className="text-xs font-semibold mb-2" style={{ color: C.sub, textTransform: "uppercase" }}>Itens</div>
              <div style={{ border: `1px solid ${C.line}`, borderRadius: 8 }} className="overflow-hidden mb-4">
                <div className="flex px-3 py-2 text-xs font-semibold" style={{ color: C.sub, background: C.panel2, textTransform: "uppercase" }}>
                  <div className="flex-1">Material</div><div className="w-24 text-right">Retirado</div><div className="w-24 text-right">Devolvido</div><div className="w-24 text-right">Consumido</div>
                </div>
                {(fme.itens || []).map((it) => {
                  const cons = (Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0);
                  return (
                    <div key={it.id} className="flex px-3 py-2 items-center text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
                      <div className="flex-1" style={{ color: C.text }}>{it.nomeItem || it.artigo?.nome} <span style={{ color: C.sub }}>· {(it.cor || it.artigo?.cor) || "—"}</span></div>
                      <div className="w-24 text-right" style={{ color: C.sub }}>{fmtNum(it.qtdRetirada)} {it.unidade}</div>
                      <div className="w-24 text-right" style={{ color: C.green }}>{fmtNum(it.qtdDevolvida)}</div>
                      <div className="w-24 text-right font-medium" style={{ color: C.accent }}>{fmtNum(cons)}</div>
                    </div>
                  );
                })}
              </div>
              <div className="text-xs font-semibold mb-2" style={{ color: C.sub, textTransform: "uppercase" }}>Movimentações</div>
              <div style={{ border: `1px solid ${C.line}`, borderRadius: 8 }} className="overflow-hidden">
                {(fme.movimentacoes || []).length === 0 && <div className="px-3 py-3 text-sm" style={{ color: C.sub }}>Sem movimentações.</div>}
                {(fme.movimentacoes || []).map((m) => {
                  const saida = m.tipo === "SAIDA";
                  return (
                    <div key={m.id} className="flex px-3 py-2 items-center gap-2 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: saida ? C.accentSoft : C.greenSoft, color: saida ? C.accent : C.green }}>{saida ? "↓ Saída" : "↑ Retorno"}</span>
                      <span style={{ color: C.text, flex: 1 }}>{m.artigo?.nome}{m.artigo?.cor ? ` · ${m.artigo.cor}` : ""}</span>
                      <span style={{ color: C.sub }}>{fmtNum(m.quantidade)} {m.artigo?.unidade}</span>
                      <span className="w-40 text-right text-xs" style={{ color: C.sub }}>{nomeUser(m.usuarioId)} · {dataHora(m.createdAt)}</span>
                      {!fme.excluidoEm && <span className="flex items-center gap-2 pl-1 shrink-0">
                        <button onClick={() => mov(m)} title="Corrigir a quantidade" style={{ color: C.sub }}><Pencil size={13} /></button>
                        <button onClick={() => mov(m, true)} title="Excluir este movimento" style={{ color: C.sub }}><Trash2 size={13} /></button></span>}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// v1750 — editar a FME: retirado, devolvido e pedido de cada material (o estoque recebe só a diferença)
function EditarFmeModal({ fme, user, perfil, onClose, onSalvo }) {
  const n = (v) => Number(v || 0).toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 3 });
  const [l, setL] = useState(() => (fme.itens || []).map((it) => ({ it, retirado: n(it.qtdRetirada), devolvido: Number(it.qtdDevolvida) ? n(it.qtdDevolvida) : "", pedido: it.pedidoNumero || "", remover: false })));
  const [erro, setErro] = useState(""), [salvando, setSalvando] = useState(false);
  const set = (i, x) => setL((v) => v.map((y, k) => (k === i ? { ...y, ...x } : y)));
  const mudou = (x) => x.remover || x.retirado !== n(x.it.qtdRetirada) || (x.devolvido || "0") !== n(x.it.qtdDevolvida) || x.pedido.trim() !== (x.it.pedidoNumero || "");
  const salvar = async () => {
    const itens = l.filter(mudou).map((x) => ({ id: x.it.id, retirado: x.retirado, devolvido: x.devolvido, pedido: x.pedido, remover: x.remover }));
    if (!itens.length) return onClose();
    setSalvando(true); setErro("");
    const r = await fetch(`/api/fme/${fme.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, perfil, itens }) });
    const j = await r.json().catch(() => ({})); setSalvando(false);
    if (!r.ok) return setErro(j.error || "Erro ao salvar.");
    onSalvo();
  };
  const st = { border: `1px solid ${C.line}`, background: C.panel, color: C.text };
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(0,0,0,.4)", paddingTop: 16 }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-3xl" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold">Editar · {fme.numero}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5 space-y-3">
          {l.map((x, i) => (
            <div key={x.it.id} className="rounded-lg p-3" style={{ border: `1px solid ${C.line}`, opacity: x.remover ? 0.55 : 1 }}>
              <div className="flex items-center gap-2 mb-2 text-sm"><span className="flex-1 font-semibold" style={{ textDecoration: x.remover ? "line-through" : "none" }}>{x.it.nomeItem || x.it.artigo?.nome}{(x.it.cor || x.it.artigo?.cor) && <span className="font-normal" style={{ color: C.sub }}> · {x.it.cor || x.it.artigo?.cor}</span>}</span>
                {l.length > 1 && <button onClick={() => set(i, { remover: !x.remover })} className="text-xs underline" style={{ color: x.remover ? C.sub : C.red || "#D92D20" }}>{x.remover ? "manter" : "tirar da FME"}</button>}</div>
              <div className="grid grid-cols-3 gap-3">
                {[["retirado", `Retirado (${x.it.unidade || ""})`, "0"], ["devolvido", `Devolvido (${x.it.unidade || ""})`, "0"], ["pedido", "Pedido", "sem pedido"]].map(([k, t, ph]) => (
                  <label key={k} className="text-xs" style={{ color: C.sub }}>{t}
                    <input value={x[k]} disabled={x.remover} placeholder={ph} inputMode={k === "pedido" ? "numeric" : "decimal"} onChange={(e) => set(i, { [k]: e.target.value })} className="block w-full mt-1 rounded-md px-2 py-1.5 text-sm outline-none" style={st} /></label>))}
              </div>
            </div>))}
          <div className="text-xs" style={{ color: C.sub }}>O estoque recebe só a diferença, e o custo do pedido acompanha.</div>
          {erro && <div className="text-sm" style={{ color: C.red || "#D92D20" }}>{erro}</div>}
          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-md text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded-md text-sm font-semibold disabled:opacity-60" style={{ background: C.accent, color: "#fff" }}>{salvando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// v1698 — Nova FME: solicitante = usuário logado · pedido (autocompletar) → material (primeiro os das FPPs do pedido) → quantidade; vários materiais
function NovaFmeModal({ user, perfil, artigos, usuarios, fornecedores, onArtigosChanged, onClose, onSalvo }) {
  const solicitanteNome = `${user?.nome || ""} ${user?.sobrenome || ""}`.trim().toUpperCase();
  const [pedidos, setPedidos] = useState([]);
  const [pedido, setPedido] = useState(null);       // { numero, cliente }
  const [qPed, setQPed] = useState("");
  const [abPed, setAbPed] = useState(false);
  const [doPedido, setDoPedido] = useState([]);     // ids dos artigos das FPPs do pedido
  const [itens, setItens] = useState([]);           // { artigo, qtd, pedido }
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [novoArtigo, setNovoArtigo] = useState(false);
  const normB = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  useEffect(() => { fetch("/api/fme?pedidos=1").then((r) => r.json()).then((l) => setPedidos(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  const escolherPedido = (p) => {
    setPedido(p); setQPed(""); setAbPed(false); setDoPedido([]);
    if (p) fetch(`/api/fme?artigosPedido=${encodeURIComponent(p.numero)}`).then((r) => r.json()).then((x) => setDoPedido(Array.isArray(x.ids) ? x.ids : [])).catch(() => {});
  };
  const tp = normB(qPed).split(/\s+/).filter(Boolean);
  const pedLista = (tp.length ? pedidos.filter((p) => { const h = normB(`${p.numero} ${p.cliente}`); return tp.every((t) => h.includes(t)); }) : pedidos).slice(0, 30);

  const addItem = (a) => {
    if (!pedido) return setErro("Escolha primeiro o pedido que será atendido.");
    setErro("");
    if (itens.some((it) => it.artigo.id === a.id && it.pedido === pedido.numero)) return;
    setItens((s) => [...s, { artigo: a, qtd: "", pedido: pedido.numero }]);
    // v1700 — sugestão: previsto na FPP − já retirado, fechando em volumes inteiros do estoque
    const ped = pedido.numero;
    fetch(`/api/fme?sugestao=1&pedido=${encodeURIComponent(ped)}&artigoId=${a.id}`, { cache: "no-store" }).then((r) => r.json()).then((sg) => {
      if (!sg || sg.error) return;
      const f = (n) => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
      const u = String(a.unidade || "").toLowerCase();
      let dica = sg.previsto ? `previsto na FPP ${f(sg.previsto)} ${String(sg.unidadePrevisto || a.unidade || "").toLowerCase()}` : "sem consumo previsto na FPP";
      if (sg.jaRetirado) dica += ` · já retirado ${f(sg.jaRetirado)} ${u}`;
      if (!sg.mesmaUn) dica += ` · unidade diferente do estoque (${a.unidade})`;
      else if (sg.previsto && sg.falta <= 0) dica += " · previsto já atendido";
      else if (sg.volumes?.length) dica += ` · ${sg.volumes.length} ${sg.volumes.length === 1 ? "volume" : "volumes"}: ${sg.volumes.map((v) => `${f(v.qtd)}${v.inteiro ? "" : " (aberto)"}`).join(" + ")} ${u}`;
      if (sg.previsto && sg.falta > sg.saldo) dica += ` · saldo ${f(sg.saldo)} ${u} não cobre`;
      setItens((s) => s.map((it) => (it.artigo.id === a.id && it.pedido === ped ? { ...it, dica, qtd: it.qtd === "" && sg.sugerido > 0 ? String(sg.sugerido).replace(".", ",") : it.qtd } : it)));
    }).catch(() => {});
  };
  const setItem = (i, k, v) => setItens((s) => s.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  const remover = (i) => setItens((s) => s.filter((_, idx) => idx !== i));
  const decLocal = (v) => { let t = String(v).replace(/\s/g, ""); if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); const n = parseFloat(t); return isNaN(n) ? null : n; };

  const salvar = async () => {
    setErro("");
    if (!itens.length) return setErro("Inclua ao menos um material.");
    for (const it of itens) {
      const q = decLocal(it.qtd);
      if (!q || q <= 0) return setErro(`Informe a quantidade retirada de ${it.artigo.nome}.`);
      if (q > (Number(it.artigo.quantidade) || 0)) return setErro(`Saldo insuficiente de ${it.artigo.nome} (disponível ${Number(it.artigo.quantidade).toLocaleString("pt-BR")} ${it.artigo.unidade}).`);
    }
    setSalvando(true);
    const body = { solicitante: solicitanteNome, solicitanteId: user.id, responsavelEstoque: user.id, perfil,
      itens: itens.map((it) => ({ artigoId: it.artigo.id, qtdRetirada: it.qtd, pedidoNumero: it.pedido })) };
    const res = await fetch("/api/fme", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSalvando(false);
    if (!res.ok) { const j = await res.json().catch(() => ({})); return setErro(j.error || "Erro ao salvar."); }
    onSalvo(await res.json());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(0,0,0,.4)", paddingTop: 16 }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-4xl" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold">Nova FME · saída de material</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div><div className="text-xs mb-1" style={{ color: C.sub }}>Solicitante</div>
              <div className="px-2 py-1.5 rounded text-sm font-semibold" style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text }}>{solicitanteNome || "—"}</div></div>
            <div style={{ position: "relative" }}><div className="text-xs mb-1" style={{ color: C.sub }}>Pedido atendido</div>
              {pedido && !abPed
                ? <button onClick={() => setAbPed(true)} className="w-full text-left px-2 py-1.5 rounded text-sm" style={{ background: C.accentSoft, border: `1px solid ${C.accent}`, color: C.text }}><b>{pedido.numero}</b> · {pedido.cliente} <span className="text-xs" style={{ color: C.accent }}>(trocar)</span></button>
                : <input autoFocus value={qPed} onChange={(e) => { setQPed(e.target.value); setAbPed(true); }} onFocus={() => setAbPed(true)} onBlur={() => setTimeout(() => setAbPed(false), 150)}
                    placeholder="Nº do pedido ou cliente…" className="w-full px-2 py-1.5 rounded outline-none text-sm" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />}
              {abPed && (
                <div style={{ position: "absolute", left: 0, right: 0, top: 58, maxHeight: 300, overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, borderRadius: 8, zIndex: 30, boxShadow: "0 8px 24px rgba(0,0,0,.12)" }}>
                  {!pedLista.length && <div className="px-3 py-2 text-xs" style={{ color: C.sub }}>Nenhum pedido.</div>}
                  {pedLista.map((p) => <button key={p.numero} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => escolherPedido(p)} className="w-full text-left px-3 py-2 text-sm" style={{ borderBottom: `1px solid ${C.line}` }}><b>{p.numero}</b> · {p.cliente}</button>)}
                </div>)}
            </div>
          </div>

          <div className="text-xs mb-1 font-semibold" style={{ color: C.sub, textTransform: "uppercase" }}>Incluir material {pedido ? `· primeiro os das FPPs do pedido ${pedido.numero}` : "· escolha o pedido antes"}</div>
          <div className="mb-3"><AutocompleteArtigo artigos={artigos} prioritarios={doPedido} fornecedores={fornecedores} onPick={addItem} onNovo={() => setNovoArtigo(true)} /></div>

          {itens.length > 0 && (
            <div style={{ border: `1px solid ${C.line}`, borderRadius: 8 }} className="overflow-hidden mb-2">
              <div className="px-3 py-2 text-xs font-semibold text-center" style={{ display: "grid", gridTemplateColumns: "100px minmax(0,1fr) 120px 210px 36px", columnGap: 10, color: C.sub, background: C.panel2, textTransform: "uppercase" }}>
                <div>Pedido</div><div>Material</div><div>Cor</div><div>Qtd retirada</div><div />
              </div>
              {itens.map((it, i) => (
                <div key={`${it.pedido}|${it.artigo.id}`} className="px-3 py-2 text-center" style={{ display: "grid", gridTemplateColumns: "100px minmax(0,1fr) 120px 210px 36px", columnGap: 10, alignItems: "center", borderTop: `1px solid ${C.line}` }}>
                  <div className="text-sm font-semibold" style={{ color: C.text }}>{it.pedido}</div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate" style={{ color: C.text }}>{it.artigo.artigoInterno || it.artigo.nome}</div>
                    <div className="text-xs" style={{ color: C.sub }}>saldo {Number(it.artigo.quantidade).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} {it.artigo.unidade}</div>
                  </div>
                  <div className="text-sm flex items-center justify-center gap-1" style={{ color: C.sub }}><Bolinha cor={it.artigo.cor} /> {it.artigo.cor || "—"}</div>
                  <div>
                  <input value={it.qtd} onChange={(e) => setItem(i, "qtd", e.target.value)} inputMode="decimal" placeholder={rotuloQtd(it.artigo.unidade)} className="w-full px-2 py-1 rounded outline-none text-sm text-center" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
                    {it.dica && <div className="text-[10px] mt-0.5 leading-tight" style={{ color: C.sub }}>{it.dica}</div>}
                  </div>
                  <button onClick={() => remover(i)} className="flex justify-center" style={{ color: "#C77" }}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          )}
          {erro && <div className="text-xs mt-2" style={{ color: "#D64545" }}>{erro}</div>}
        </div>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="text-xs" style={{ color: C.sub }}>Ao salvar: saída do estoque, custo da matéria-prima no pedido + card da FME (PNG)</div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Cancelar</button>
            <button onClick={salvar} disabled={salvando || !itens.length} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando || !itens.length ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar e gerar card"}</button>
          </div>
        </div>
      </div>
      {novoArtigo && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 overflow-y-auto" style={{ background: "rgba(0,0,0,.5)", paddingTop: 16 }} onClick={(e) => { e.stopPropagation(); }}>
          <div className="rounded-xl w-full max-w-3xl" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
              <div className="font-semibold">Cadastrar novo artigo</div>
              <button onClick={() => setNovoArtigo(false)} style={{ color: C.sub }}><X size={18} /></button>
            </div>
            <div className="p-5">
              <ArtigoForm fornecedores={fornecedores} master={true} onSaved={async () => { setNovoArtigo(false); onArtigosChanged && (await onArtigosChanged()); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
/* ===== Artigos & Fornecedores (ligado ao banco) ===== */
// v625 — artigo interno: malha/tecido escolhe o tipo da lista; outras categorias, texto livre
function CampoInterno({ categoria, value, onChange, placeholder }) {
  if (!ehCategoriaTipo(categoria)) return <In label="Artigo Interno" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />;
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>Artigo Interno ({categoria === "MALHA" ? "tipo de malha" : "tipo de plano"})</div>
      <SeletorTipo categoria={categoria} valor={value} onChange={onChange} className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
    </div>
  );
}
function In({ label, ...p }) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <input {...p} className="w-full px-2 py-1.5 rounded outline-none"
        style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}`, textTransform: "uppercase" }} />
    </div>
  );
}
function InCor({ label, value, onChange, hex, extra }) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <div className="flex items-center gap-2 px-2 py-1.5 rounded" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
        <Bolinha cor={value} hex={hex} />
        <input value={value} onChange={onChange} placeholder="Ex.: AZUL MARINHO"
          className="flex-1 outline-none" style={{ background: "transparent", color: C.text, textTransform: "uppercase" }} />
        {extra}
      </div>
    </div>
  );
}
function Sel({ label, children, ...p }) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <select {...p} className="w-full px-2 py-1.5 rounded outline-none"
        style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>{children}</select>
    </div>
  );
}

function Artigos({ money, master }) {
  const [aba, setAba] = useState("artigos");
  const [fornecedores, setFornecedores] = useState([]);
  const [artigos, setArtigos] = useState([]);
  const [loading, setLoading] = useState(true);

  const carregar = async () => {
    setLoading(true);
    try {
      const [f, a] = await Promise.all([
        fetch("/api/fornecedores").then((r) => r.json()),
        fetch("/api/artigos?estoque=1").then((r) => r.json()),
      ]);
      setFornecedores(Array.isArray(f) ? f : []);
      setArtigos(Array.isArray(a) ? a : []);
    } catch {}
    setLoading(false);
  };
  useEffect(() => { carregar(); }, []);

  return (
    <div>
      <div className="flex gap-1 mb-5">
        {[["artigos", "Artigos"], ["fornecedores", "Fornecedores"]].map(([k, l]) => {
          const on = aba === k;
          return (
            <button key={k} onClick={() => setAba(k)} className="px-3 py-1.5 rounded-md text-sm"
              style={{ background: on ? "#E9EDF3" : C.panel, color: on ? "#001E41" : C.sub, border: `1px solid ${on ? "#C5CDD8" : C.line}` }}>{l}</button>
          );
        })}
      </div>
      {loading ? (
        <div style={{ color: C.sub }}>Carregando…</div>
      ) : aba === "artigos" ? (
        <ArtigosPane artigos={artigos} fornecedores={fornecedores} master={master} money={money} onSaved={carregar} />
      ) : (
        <FornecedoresPane fornecedores={fornecedores} onSaved={carregar} />
      )}
    </div>
  );
}

// fornecedores com o mesmo nome comercial (devem virar um só)
function gruposFornecedores(fornecedores) {
  const norm = (s) => (s == null ? "" : String(s)).trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const mapa = {};
  for (const f of fornecedores) {
    if (!f.nome || !f.nome.trim()) continue; // sem nome não agrupa
    const k = norm(f.nome);
    (mapa[k] = mapa[k] || []).push(f);
  }
  return Object.values(mapa).filter((g) => g.length > 1);
}

function FornecedoresPane({ fornecedores, onSaved }) {
  const [nome, setNome] = useState("");
  const [cnpjs, setCnpjs] = useState([{ cnpj: "", razaoSocial: "" }]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState(null);
  const [verDupF, setVerDupF] = useState(false);
  const [sortF, setSortF] = useState({ key: "nome", dir: "asc" });
  const onSortF = (key) => setSortF((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  const listaF = ordenar(
    fornecedores,
    sortF.key === "artigos" ? (f) => f._count?.artigos ?? 0 : (f) => f.nome,
    sortF.dir,
    sortF.key === "artigos" ? "num" : "texto"
  );

  const setC = (i, campo, v) => setCnpjs((cs) => cs.map((c, j) => (j === i ? { ...c, [campo]: v } : c)));

  const salvar = async () => {
    setErro("");
    if (!nome.trim()) return setErro("Informe o nome comercial.");
    setSalvando(true);
    const r = await fetch("/api/fornecedores", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome, cnpjs }),
    });
    setSalvando(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); return setErro(e.error || "Erro ao salvar."); }
    setNome(""); setCnpjs([{ cnpj: "", razaoSocial: "" }]); onSaved();
  };

  return (
    <div className="grid grid-cols-2 gap-6">
      <div className="rounded-lg p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="font-semibold mb-4">Novo fornecedor (nome comercial)</div>
        <div className="mb-3"><In label="Nome comercial" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Malharia SP" /></div>
        <div className="text-xs mb-2" style={{ color: C.sub }}>CNPJs (pode ter vários)</div>
        {cnpjs.map((c, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 mb-2">
            <In label={i === 0 ? "CNPJ" : ""} value={c.cnpj} onChange={(e) => setC(i, "cnpj", e.target.value)} placeholder="00.000.000/0000-00" />
            <In label={i === 0 ? "Razão social (opcional)" : ""} value={c.razaoSocial} onChange={(e) => setC(i, "razaoSocial", e.target.value)} />
          </div>
        ))}
        <button onClick={() => setCnpjs((cs) => [...cs, { cnpj: "", razaoSocial: "" }])} className="text-xs mb-4" style={{ color: "#001E41" }}>+ adicionar outro CNPJ</button>
        {erro && <div className="text-xs mb-3" style={{ color: "#D64545" }}>{erro}</div>}
        <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold w-full" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar fornecedor"}</button>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs" style={{ color: C.sub }}>{fornecedores.length} fornecedor(es) · clique na linha para editar</div>
          {(() => { const g = gruposFornecedores(fornecedores); return g.length > 0 ? (
            <button onClick={() => setVerDupF(true)} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md font-medium text-xs flex items-center gap-1" style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}` }}><AlertTriangle size={13} /> Mesclar fornecedores ({g.length})</button>
          ) : null; })()}
        </div>
        <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-hidden">
          <div className="flex px-4 py-2 text-xs font-semibold" style={{ color: C.sub, borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
            <ThSort label="Fornecedor (nome comercial)" campoKey="nome" sort={sortF} onSort={onSortF} className="flex-1" />
            <ThSort label="Artigos" campoKey="artigos" sort={sortF} onSort={onSortF} className="w-20 text-right" />
          </div>
          {listaF.length === 0 && <div className="px-4 py-6 text-sm" style={{ color: C.sub }}>Nenhum fornecedor ainda.</div>}
          {listaF.map((f) => (
            <div key={f.id} onClick={() => setEditando(f)} className="px-4 py-3 cursor-pointer" style={{ borderBottom: `1px solid ${C.line}` }}
              onMouseEnter={(e) => (e.currentTarget.style.background = C.panel2)} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
              <div className="flex items-center justify-between">
                <span className="font-medium" style={{ color: f.nome ? C.text : C.accent }}>{f.nome || "⚠ definir nome comercial"}</span>
                <span className="text-xs w-20 text-right" style={{ color: C.sub }}>{f._count?.artigos ?? 0}</span>
              </div>
              <div className="flex flex-wrap gap-1 mt-1">
                {f.cnpjs?.length ? f.cnpjs.map((c) => (
                  <span key={c.id} className="text-xs px-2 py-0.5 rounded" style={{ background: C.panel2, color: C.sub }}>{fmtCnpj(c.cnpj)}</span>
                )) : <span className="text-xs" style={{ color: C.sub }}>sem CNPJ</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {editando && (
        <FornecedorEditModal fornecedor={editando}
          onClose={() => setEditando(null)} onSaved={() => { setEditando(null); onSaved(); }} />
      )}
      {verDupF && <FornecedoresDuplicadosModal fornecedores={fornecedores} onClose={() => setVerDupF(false)} onSaved={onSaved} />}
    </div>
  );
}

function FornecedoresDuplicadosModal({ fornecedores, onClose, onSaved }) {
  const grupos = gruposFornecedores(fornecedores);
  const [mesclando, setMesclando] = useState(null);
  const [erro, setErro] = useState("");

  const mesclar = async (grupo) => {
    setErro("");
    // mantém o que tem mais artigos (desempate: id menor)
    const ordenados = [...grupo].sort((a, b) => ((b._count?.artigos ?? 0) - (a._count?.artigos ?? 0)) || (a.id - b.id));
    const manter = ordenados[0];
    setMesclando(manter.id);
    for (const rem of ordenados.slice(1)) {
      const r = await fetch("/api/fornecedores/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ manterId: manter.id, removerId: rem.id }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); setErro(j.error || "Erro ao mesclar."); setMesclando(null); return; }
    }
    setMesclando(null);
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.4)" }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold">Fornecedores duplicados</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5">
          <div className="text-xs mb-3" style={{ color: C.sub }}>Mesmo nome comercial = deve ser um só fornecedor. Mesclar move todos os CNPJs, artigos, notas e OCs para um único cadastro (mantém o que tem mais artigos) e inativa os demais. Depois disso, os artigos duplicados também passam a ser mescláveis.</div>
          {grupos.length === 0 && <div className="text-sm" style={{ color: C.sub }}>Nenhum fornecedor duplicado ✓</div>}
          {grupos.map((g, i) => (
            <div key={i} className="rounded-lg mb-3" style={{ border: `1px solid ${C.line}` }}>
              <div className="px-3 py-2 text-xs font-semibold flex items-center justify-between" style={{ background: C.panel2, color: C.sub }}>
                <span>{g[0].nome} · {g.length} cadastros</span>
                <button onClick={() => mesclar(g)} disabled={mesclando === g[0].id} className="ce-bt px-3 py-1 rounded text-xs font-medium" style={{ background: C.accent, color: "#fff", opacity: mesclando != null ? 0.6 : 1 }}>{mesclando === g[0].id ? "Mesclando…" : "Mesclar em 1"}</button>
              </div>
              {g.map((f) => (
                <div key={f.id} className="px-3 py-2 text-sm flex items-center justify-between" style={{ borderTop: `1px solid ${C.line}` }}>
                  <span style={{ color: C.text }}>{f.nome} <span style={{ color: C.sub }}>· {f._count?.artigos ?? 0} artigos · {f.cnpjs?.length || 0} CNPJ(s)</span></span>
                  <span className="text-xs flex flex-wrap gap-1 justify-end" style={{ maxWidth: 260 }}>{f.cnpjs?.map((c) => <span key={c.id} className="px-1.5 py-0.5 rounded" style={{ background: C.panel2, color: C.sub }}>{fmtCnpj(c.cnpj)}</span>)}</span>
                </div>
              ))}
            </div>
          ))}
          {erro && <div className="text-xs mt-2" style={{ color: "#D64545" }}>{erro}</div>}
        </div>
      </div>
    </div>
  );
}

function fmtCnpj(v) {
  const d = (v || "").replace(/\D/g, "");
  if (d.length !== 14) return v;
  return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}`;
}

function FornecedorEditModal({ fornecedor, onClose, onSaved }) {
  const [nome, setNome] = useState(fornecedor.nome || "");
  const [contato, setContato] = useState(fornecedor.contato || "");
  const [telefone, setTelefone] = useState(fornecedor.telefone || "");
  const [email, setEmail] = useState(fornecedor.email || "");
  const [cnpjs, setCnpjs] = useState(
    fornecedor.cnpjs?.length ? fornecedor.cnpjs.map((c) => ({ cnpj: fmtCnpj(c.cnpj), razaoSocial: c.razaoSocial || "" })) : [{ cnpj: "", razaoSocial: "" }]
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const setC = (i, campo, v) => setCnpjs((cs) => cs.map((c, j) => (j === i ? { ...c, [campo]: v } : c)));
  const removeC = (i) => setCnpjs((cs) => cs.filter((_, j) => j !== i));

  const salvar = async () => {
    setErro("");
    if (!nome.trim()) return setErro("Nome comercial é obrigatório.");
    setSalvando(true);
    const r = await fetch(`/api/fornecedores/${fornecedor.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome, contato, telefone, email, cnpjs }),
    });
    setSalvando(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); return setErro(e.error || "Erro ao salvar."); }
    onSaved();
  };

  const inativar = async () => {
    if (!(await confirmar("Inativar este fornecedor? Ele deixa de aparecer na lista."))) return;
    await fetch(`/api/fornecedores/${fornecedor.id}`, { method: "DELETE" });
    onSaved();
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 50 }} className="flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden"
        style={{ maxWidth: 620, maxHeight: "90vh", overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="font-semibold">Editar fornecedor</div>
          <button onClick={onClose} style={{ color: C.sub }} className="text-lg leading-none">×</button>
        </div>

        <div className="p-5">
          <div className="mb-3"><In label="Nome comercial (obrigatório)" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <In label="Contato" value={contato} onChange={(e) => setContato(e.target.value)} />
            <In label="Telefone" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
            <In label="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>

          <div className="text-xs mb-2" style={{ color: C.sub }}>CNPJs deste fornecedor (todos herdam o nome comercial acima)</div>
          {cnpjs.map((c, i) => (
            <div key={i} className="flex gap-2 mb-2 items-end">
              <div className="flex-1"><In label={i === 0 ? "CNPJ" : ""} value={c.cnpj} onChange={(e) => setC(i, "cnpj", e.target.value)} placeholder="00.000.000/0000-00" /></div>
              <div className="flex-1"><In label={i === 0 ? "Razão social (opcional)" : ""} value={c.razaoSocial} onChange={(e) => setC(i, "razaoSocial", e.target.value)} /></div>
              <button onClick={() => removeC(i)} className="px-2 py-1.5 rounded" style={{ color: "#B42318", border: `1px solid ${C.line}` }} title="Remover">×</button>
            </div>
          ))}
          <button onClick={() => setCnpjs((cs) => [...cs, { cnpj: "", razaoSocial: "" }])} className="text-xs" style={{ color: "#001E41" }}>+ adicionar outro CNPJ</button>

          {erro && <div className="text-xs mt-3" style={{ color: "#D64545" }}>{erro}</div>}
        </div>

        <div className="flex items-center justify-between px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <button onClick={inativar} className="text-xs" style={{ color: "#B42318" }}>Inativar fornecedor</button>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

const CATS = [["MALHA", "Malha"], ["TECIDO", "Tecido"], ["AVIAMENTO", "Aviamento"], ["OUTROS", "Outros"]];

const MAPA_COR = {
  "branco": "#FFFFFF", "off white": "#F5F5EF", "cru": "#E8E0CF", "gelo": "#F0F4F8",
  "preto": "#111111", "cinza": "#8A8F98", "chumbo": "#3A4149", "grafite": "#33383D", "prata": "#C7CBD1",
  "azul": "#1E5AA8", "azul marinho": "#1B2A4A", "marinho": "#1B2A4A", "azul royal": "#1D4ED8", "azul claro": "#7DB8E8", "azul bebe": "#AFD3F0", "turquesa": "#30C7C0",
  "vermelho": "#D0342C", "vinho": "#7B1E2B", "bordo": "#5E1A22", "rosa": "#E86AA6", "pink": "#E8368F", "salmao": "#F79C86", "coral": "#F0785A", "nude": "#E3BC9A",
  "verde": "#2E9E5B", "verde bandeira": "#1FA24A", "verde militar": "#4B5320", "verde musgo": "#5A6650", "verde limao": "#9BCF3B",
  "amarelo": "#F2C230", "ouro": "#D4AF37", "dourado": "#D4AF37", "mostarda": "#D9A521", "laranja": "#F07E24",
  "roxo": "#7C3AED", "lilas": "#B79CD8", "violeta": "#8B5CF6", "marrom": "#8A5A2B", "caramelo": "#B26B32", "bege": "#D6C7A8", "caqui": "#B7A66B",
};
function corParaCss(nome) {
  if (!nome) return null;
  const n = nome.toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (MAPA_COR[n]) return MAPA_COR[n];
  const chaves = Object.keys(MAPA_COR).sort((a, b) => b.length - a.length);
  for (const k of chaves) if (n.includes(k)) return MAPA_COR[k];
  return null;
}
function Bolinha({ cor, hex, mescla }) {   // v1206 — hex do servidor (cartelas/Pantone/dicionário); nunca vazia
  const css = hex || corParaCss(cor) || "#B8BCC4";
  return (
    <span style={{
      display: "inline-block", width: 12, height: 12, borderRadius: "50%",
      background: mescla ? `repeating-linear-gradient(45deg, ${css}, ${css} 2px, rgba(255,255,255,.45) 2px, rgba(255,255,255,.45) 3px)` : css,
      border: "1px solid rgba(0,0,0,0.25)",
      flexShrink: 0,
    }} title={cor || "sem cor cadastrada"} />
  );
}

function round2Custom(x) {
  const n = Number(x);
  if (isNaN(n)) return null;
  const sign = n < 0 ? -1 : 1;
  const mil = Math.round(Math.abs(n) * 1000); // milésimos
  const terceiro = mil % 10;                    // 3ª casa decimal
  let cent = Math.floor(mil / 10);              // centésimos
  if (terceiro >= 6) cent += 1;                 // .6+ sobe; .5- desce
  return (sign * cent) / 100;
}
function fmtQtd(x, unidade) {
  const v = round2Custom(x);
  if (v === null) return "—";
  const s = v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return unidade ? `${s} ${unidade}` : s;
}
function fmtData(v) {
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d)) return "—";
  return d.toLocaleDateString("pt-BR");
}
function toDateInput(v) {
  if (!v) return "";
  const d = new Date(v);
  if (isNaN(d)) return "";
  return d.toISOString().slice(0, 10);
}
// ordena uma lista por campo (texto A→Z / número / data), asc ou desc
function ordenar(lista, campo, dir, tipo = "texto") {
  if (!campo) return lista;
  const arr = [...lista];
  arr.sort((a, b) => {
    let x = campo(a), y = campo(b);
    if (tipo === "num") { x = Number(x) || 0; y = Number(y) || 0; return x - y; }
    if (tipo === "data") { x = x ? new Date(x).getTime() : 0; y = y ? new Date(y).getTime() : 0; return x - y; }
    return String(x || "").localeCompare(String(y || ""), "pt-BR", { sensitivity: "base" });
  });
  return dir === "desc" ? arr.reverse() : arr;
}
// v1006 — resposta do autor às perguntas sobre a sugestão de melhoria (caixa de entrada)
function RespostaSugestao({ user, m, onFeito }) {
  const [t, setT] = useState("");
  const [oc, setOc] = useState(false);
  const [erro, setErro] = useState("");
  const st = m.sugestao || {};
  if (["ACATADA", "RECUSADA"].includes(st.status)) return <div className="text-xs mt-3 font-semibold" style={{ color: C.sub }}>Sugestão já {st.status === "ACATADA" ? "acatada" : "decidida"}.</div>;
  const enviar = async () => {
    setOc(true); setErro("");
    const r = await fetch(`/api/sugestoes/${m.sugestaoId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "RESPONDER", texto: t }) });
    const j = await r.json().catch(() => ({}));
    setOc(false);
    if (!r.ok) { setErro(j.error || "Erro ao responder."); return; }
    setT(""); onFeito && onFeito();
  };
  return (
    <div className="mt-3 rounded-lg p-3" style={{ background: "#FFF6DD", border: "1px solid #F5B70055" }}>
      {st.respondida && <div className="text-xs font-semibold mb-1.5" style={{ color: C.green }}>✓ Você já respondeu — pode complementar se quiser.</div>}
      <textarea value={t} onChange={(e) => setT(e.target.value)} rows={3} placeholder="Sua resposta para quem está analisando a sugestão…" className="w-full rounded px-2 py-1.5 text-sm outline-none" style={{ border: `1px solid ${C.line}`, background: "#fff" }} />
      {erro && <div className="text-xs mt-1" style={{ color: "#D92D20" }}>{erro}</div>}
      <div className="flex justify-end mt-2"><button onClick={enviar} disabled={oc || t.trim().length < 2} className="ce-bt ce-bt-p text-xs font-semibold px-3 py-1.5 rounded flex items-center gap-1" style={{ background: C.accent, color: "#fff", opacity: oc || t.trim().length < 2 ? 0.6 : 1 }}>{oc ? "Enviando…" : "Enviar resposta"}</button></div>
    </div>
  );
}
function ThSort({ label, campoKey, sort, onSort, className, style }) {
  const on = sort.key === campoKey;
  return (
    <div className={className + " cursor-pointer select-none"} style={style} onClick={() => onSort(campoKey)}>
      {label}{on ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
    </div>
  );
}

function ResumoCard({ rotulo, valor, destaque }) {
  return (
    <div className="rounded-lg p-3" style={{ background: destaque ? C.accentSoft : C.panel, border: `1px solid ${destaque ? C.accent : C.line}` }}>
      <div className="text-xs font-semibold mb-1" style={{ color: destaque ? C.accent : C.sub, textTransform: "uppercase", letterSpacing: 0.3 }}>{rotulo}</div>
      <div className="text-lg font-bold" style={{ color: destaque ? C.accent : C.text }}>{valor}</div>
    </div>
  );
}
// agrupa artigos que são o mesmo item: fornecedor (pelo NOME comercial) + nome NF + cor + valor (regra do Igor)
// v640 — regra de consolidação em lib/artigoConsolidar.js

// v1156 — categoria do estoque = tipo da entrada manual (artigos antigos: pela categoria do cadastro)
const GUIAS_ESTOQUE = ["MALHA", "TECIDO", "AVIAMENTO", "INSUMOS SILK", "INSUMOS SUBLIMAÇÃO", "INSUMOS DTF", "INSUMOS BORDADO", "PEÇAS PRONTAS", "OUTROS"];
const tipoEstoqueDe = (a) => (GUIAS_ESTOQUE.includes(a?.tipoEstoque) ? a.tipoEstoque : ["MALHA", "TECIDO", "AVIAMENTO"].includes(a?.categoria) ? a.categoria : "OUTROS");
function ArtigosPane(props) {   // v625 — abas Artigos | Artigos internos
  const [sub, setSub] = useState("artigos");
  if (props.modoEstoque) return <ArtigosPaneBase {...props} />;
  return (
    <div>
      <div className="flex gap-1 mb-4">
        {[["artigos", "Artigos"], ["internos", "Artigos internos"]].map(([k, l]) => <button key={k} onClick={() => setSub(k)} className="px-3 py-1.5 rounded-md text-sm"
          style={{ background: sub === k ? "#E9EDF3" : C.panel, color: sub === k ? "#001E41" : C.sub, border: `1px solid ${sub === k ? "#C5CDD8" : C.line}` }}>{l}</button>)}
      </div>
      {sub === "internos" ? <ArtigosInternosPane /> : <ArtigosPaneBase {...props} />}
    </div>
  );
}
function ArtigosPaneBase({ artigos, fornecedores, master, money, onSaved, modoEstoque }) {
  const excluirDoEstoque = async (a) => {   // v1186
    const q = `${Number(a.quantidade || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${a.unidade || ""}`.trim();
    if (!(await confirmar(`Deseja realmente EXCLUIR ${a.nome}${a.cor ? ` · ${a.cor}` : ""} do estoque?\n\nTodos os lançamentos dele (entradas e saídas) vão para a lixeira do estoque por 30 dias e o saldo de ${q} zera. O cadastro continua em Artigos registrados.`, { titulo: "Excluir do estoque" }))) return;
    const r = await fetch("/api/estoque/manual", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId(), acao: "excluir", artigoId: a.id }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok || x.error) return alerta(x.error || "Não foi possível excluir do estoque.");
    onSaved();
    await alerta(`${x.texto || "Excluído do estoque."}${x.etiquetas?.length ? `\n\nDESTRUA as etiquetas emitidas deste artigo (${x.etiquetas.length}): ${x.etiquetas.join(", ")}.` : ""}\n\nSe precisar, restaure pela Lixeira (30 dias).`, { titulo: "Destrua as etiquetas" });
  };
  const [novo, setNovo] = useState(false);
  const [editando, setEditando] = useState(null);
  const [verMov, setVerMov] = useState(null);
  const [verDup, setVerDup] = useState(false);
  const [soAbaixoMin, setSoAbaixoMin] = useState(false);
  const [sort, setSort] = useState({ key: "nome", dir: "asc" });
  const [busca, setBusca] = useState("");
  const [filtroForn, setFiltroForn] = useState("");
  const [tipoMov, setTipoMov] = useState("");   // v1200 — E entrada · S saída · A ajuste
  const [dataDe, setDataDe] = useState("");
  const [dataAte, setDataAte] = useState("");
  const [classe, setClasse] = useState("");
  const onSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  // v640 — ocultar colunas (fica salvo no navegador)
  const chaveCols = modoEstoque ? "ce_estoque_cols_ocultas" : "ce_artigos_cols_ocultas";
  const [ocultas, setOcultas] = useState(() => { try { return JSON.parse(localStorage.getItem(chaveCols) || "[]"); } catch { return []; } });
  const mudarOcultas = (fn) => setOcultas((o) => { const n = fn(o); try { localStorage.setItem(chaveCols, JSON.stringify(n)); } catch {} return n; });
  const vis = () => true;   // v1203 — sem ocultar colunas (o olho fica só no topo, para os valores)
  const ocultar = (k) => mudarOcultas((o) => [...new Set([...o, k])]);
  const COLS_NOME = { categoria: "Categoria", nome: "Artigo NF", interno: "Artigo interno", fornecedor: "Fornecedor", cor: "Cor", codigo: "Código", saldo: "Saldo", volumes: "Volumes",
    composicao: "Composição", movimento: "Movimento", preco: "Preço", valor: "Valor total", ultima: "Última compra" };
  // v994 — tabela: título alinhado ao conteúdo, todas as colunas ordenam
  const ESTILO_TH = { saldo: { width: 120, borderLeft: `1px solid ${C.line}` }, volumes: { width: 80 } };   // v1206 — título alinhado com o conteúdo
  const Th = ({ k, label, campoKey, dir }) => !vis(k) ? null : (
    <ThO key={k} label={label} k={campoKey} sort={sort} onSort={onSort} dir={dir} style={ESTILO_TH[k]} />
  );

  const campos = {
    categoria: [(a) => a.categoria, "texto"],
    nome: [(a) => a.nome, "texto"],
    interno: [(a) => internoDe(a), "texto"],
    volumes: [(a) => a.volumes || 0, "num"],   // v1202
    fornecedor: [(a) => a.fornecedor?.nome, "texto"],
    cor: [(a) => a.cor, "texto"],
    codigo: [(a) => a.codigo, "texto"],
    quantidade: [(a) => a.quantidade, "num"],
    dataCompra: [(a) => a.dataCompra, "data"],
    preco: [(a) => a.valorUnitario, "num"],
    composicao: [(a) => a.composicao, "texto"],
    valor: [(a) => (Number(a.valorUnitario) || 0) * (Number(a.quantidade) || 0), "num"],
  };
  const [fn, tipo] = campos[sort.key] || campos.nome;

  const norm = (s) => (s == null ? "" : String(s)).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const tokens = norm(busca).trim().split(/\s+/).filter(Boolean);
  const abaixoMin = (a) => a.estoqueMinimoAtivo && a.estoqueMinimo != null && (Number(a.quantidade) || 0) < Number(a.estoqueMinimo);
  const qtdAbaixo = artigos.filter(abaixoMin).length;
  const filtrados = artigos.filter((a) => {
    if (soAbaixoMin && !abaixoMin(a)) return false;
    if (filtroForn && String(a.fornecedorId) !== String(filtroForn)) return false;
    if (classe && tipoEstoqueDe(a) !== classe) return false;   // v1156 — guias = tipos da entrada manual
    // v1200 — filtro de movimentação: teve entrada/saída (ou qualquer) entre as datas
    if (tipoMov || dataDe || dataAte) {
      const ok = (a.movs || []).some(([t, d]) => (!tipoMov || t === tipoMov) && (!dataDe || d >= dataDe) && (!dataAte || d <= dataAte));
      if (!ok) return false;
    }
    if (tokens.length) {
      const hay = norm([a.categoria, a.nome, a.artigoInterno, a.codigo, a.cor, a.composicao, a.especificacao, a.tipoMalha, a.unidade, a.largura, a.gramatura, a.rendimento, a.quantidade, a.valorUnitario, a.fornecedor?.nome, a.nf?.numero].filter((v) => v != null).join(" "));
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
  const lista = ordenar(filtrados, fn, sort.dir, tipo);
  const totais = (() => {
    const seg = {
      TECIDO: { rotulo: "Tecidos", n: 0, v: 0, m: 0, kg: 0 },
      MALHA: { rotulo: "Malhas", n: 0, v: 0, m: 0, kg: 0 },
      AVIAMENTO: { rotulo: "Aviamentos", n: 0, v: 0, m: 0, kg: 0 },
      OUTROS: { rotulo: "Outros", n: 0, v: 0, m: 0, kg: 0 },
    };
    let v = 0, m = 0, kg = 0;
    for (const a of lista) {
      const q = Number(a.quantidade) || 0;
      const vt = (Number(a.valorUnitario) || 0) * q;
      v += vt;
      if (a.unidade === "M") m += q;
      if (a.unidade === "KG") kg += q;
      const cat = ["TECIDO", "MALHA", "AVIAMENTO"].includes(a.categoria) ? a.categoria : "OUTROS";
      seg[cat].n += 1; seg[cat].v += vt;
      if (a.unidade === "M") seg[cat].m += q;
      if (a.unidade === "KG") seg[cat].kg += q;
    }
    return { v, m, kg, seg };
  })();
  // v1205 — saldo de estoque agrupado: mesmo artigo interno + mesmo fornecedor numa linha; clique abre as cores
  const [abertos, setAbertos] = useState({});
  const [analitico, setAnalitico] = useState(null);
  const grupos = (() => {
    const m = new Map();
    for (const a of lista) {
      const k = `${String(internoDe(a) || a.nome || "").toUpperCase().trim()}|${a.fornecedorId || 0}|${tipoEstoqueDe(a)}`;
      if (!m.has(k)) m.set(k, { chave: k, itens: [] });
      m.get(k).itens.push(a);
    }
    return [...m.values()];
  })();
  const linha = (a, filho) => (
          <tr key={a.id} onClick={() => setEditando(a)} className="cursor-pointer hover:bg-gray-50 align-middle" style={{ borderTop: `1px solid ${C.line}`, overflowWrap: "break-word", verticalAlign: "middle", ...(filho ? { background: "#FAFBFC" } : {}) }}>
            {vis("categoria") && <td className="px-3 py-2 whitespace-nowrap text-center"><span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: C.accentSoft, color: C.accent }}>{a.categoria}</span></td>}
            {vis("nome") && <td className="px-3 py-2 font-medium text-center" style={{ color: modoEstoque && abaixoMin(a) ? "#E5484D" : C.text, minWidth: 160 }}>{/* v1143 — C verde: veio do catálogo · M vermelho: cadastrado manualmente */}
              <span title={a.origem === "CARTELA" ? "Do catálogo do fornecedor" : "Cadastrado manualmente"} className="inline-flex items-center justify-center rounded text-[10px] font-black mr-1.5 align-middle" style={{ width: 16, height: 16, background: a.origem === "CARTELA" ? "#12A150" : "#D92D20", color: "#fff" }}>{a.origem === "CARTELA" ? "C" : "M"}</span>{a.nome}{a.origem === "FPP" && !modoEstoque && <span title="Cadastrado a partir de uma FPP" className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full font-semibold" style={{ background: C.panel2, color: C.sub, border: `1px solid ${C.line}` }}>FPP{a.origemFppNumero ? ` ${String(a.origemFppNumero).padStart(5, "0")}` : ""}</span>}</td>}
            {vis("interno") && <td className="px-3 py-2 text-center" style={{ color: internoDe(a) ? C.text : C.sub, minWidth: 120, ...(filho ? { paddingLeft: 28 } : {}) }} title={semInterno(a.categoria) ? "Aviamentos e outros não têm artigo interno: vale o nome da NF" : ""}>{internoDe(a) || "—"}</td>}
            {vis("fornecedor") && <td className="px-3 py-2 text-center" style={{ color: a.fornecedor && !a.fornecedor.nome ? C.accent : C.sub, minWidth: 110 }}>
              {a.fornecedor ? (a.fornecedor.nome || "⚠ definir nome") : "—"}
            </td>}
            {vis("cor") && <td className="px-3 py-2" style={{ color: C.sub, minWidth: 110 }}><span className="flex items-center justify-center gap-1"><Bolinha cor={a.cor} hex={a.corHex} mescla={a.corMescla} /> <span className="min-w-0">{a.cor || "—"}</span></span></td>}
            {vis("codigo") && <td className="px-3 py-2 whitespace-nowrap tabular-nums text-center" style={{ color: C.sub }}>{a.codigo || "—"}</td>}

            {vis("composicao") && <td className="px-3 py-2 whitespace-nowrap text-center" style={{ color: C.sub, textTransform: "none", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis" }} title={[a.composicao, a.largura && `${a.largura} m`, gramRend(a) !== "—" && gramRend(a)].filter(Boolean).join(" · ")}>{linhaTecnica(a)}</td>}
            {modoEstoque && vis("movimento") && <td className="px-3 py-2 whitespace-nowrap text-center" onClick={(e) => e.stopPropagation()}><MovimentoCell a={a} onOpen={() => setVerMov(a)} /></td>}
            {modoEstoque && master && vis("preco") && <td className="px-3 py-2 text-center whitespace-nowrap tabular-nums" style={{ color: C.accent }}>{a.valorUnitario ? money(Number(a.valorUnitario)) : "—"}</td>}
            {modoEstoque && master && vis("valor") && <td className="px-3 py-2 text-center whitespace-nowrap tabular-nums" style={{ color: C.text, fontWeight: 600 }}>{a.valorUnitario && a.quantidade != null ? money(Number(a.valorUnitario) * Number(a.quantidade)) : "—"}</td>}
            {!modoEstoque && vis("ultima") && (
              <td className="px-3 py-2" style={{ color: C.sub, minWidth: 160 }}>
                {(master && a.valorUnitario) || ultimaCompraResto(a) ? (
                  <>
                    {master && a.valorUnitario && (
                      <span style={{ color: C.accent, fontWeight: 600 }}>{money(Number(a.valorUnitario))}</span>
                    )}
                    {master && a.valorUnitario && ultimaCompraResto(a) ? " · " : ""}
                    {ultimaCompraResto(a)}
                  </>
                ) : "—"}
              </td>
            )}
            {modoEstoque && vis("saldo") && <td className="px-3 py-2 text-center whitespace-nowrap tabular-nums" style={{ width: 120, color: abaixoMin(a) ? "#E5484D" : C.text, fontWeight: abaixoMin(a) ? 700 : 600, borderLeft: `1px solid ${C.line}` }} title={abaixoMin(a) ? `Abaixo do mínimo (${fmtQtd(a.estoqueMinimo, a.unidade)})` : ""}>{a.quantidade != null ? fmtQtd(a.quantidade, a.unidade) : "—"}{abaixoMin(a) ? " ⚠" : ""}</td>}
            {modoEstoque && vis("volumes") && <td className="px-3 py-2 text-center whitespace-nowrap tabular-nums" style={{ width: 80, color: a.volumes ? C.text : C.line }} title="Cada etiqueta emitida é um volume">{a.volumes || "—"}</td>}
            {/* v1186 — excluir do estoque (zera o saldo; o cadastro continua em Artigos registrados) */}
            {modoEstoque && <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
              <span className="inline-flex items-center gap-2">{!filho && <BotaoA onClick={() => setAnalitico([a])} />}<button title="Excluir do estoque" onClick={() => excluirDoEstoque(a)} style={{ color: C.sub }}><Trash2 size={14} /></button></span></td>}
          </tr>
  );
  const linhaGrupo = (g) => {
    const a0 = g.itens[0], aberto = !!abertos[g.chave];
    const unids = [...new Set(g.itens.map((a) => a.unidade))];
    const saldo = g.itens.reduce((s, a) => s + (Number(a.quantidade) || 0), 0);
    const vols = g.itens.reduce((s, a) => s + (a.volumes || 0), 0);
    const valor = g.itens.reduce((s, a) => s + (Number(a.valorUnitario) || 0) * (Number(a.quantidade) || 0), 0);
    const ult = g.itens.filter((a) => a.movimentacoes?.[0]).sort((x, y) => new Date(y.movimentacoes[0].createdAt) - new Date(x.movimentacoes[0].createdAt))[0];
    const baixo = g.itens.some((a) => abaixoMin(a));
    const comp = g.itens.find((a) => a.composicao || a.largura || a.gramatura) || a0;
    const toggle = () => setAbertos((o) => ({ ...o, [g.chave]: !o[g.chave] }));
    return (
      <tr key={`g-${g.chave}`} onClick={toggle} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "middle", background: aberto ? C.accentSoft : C.panel }}>
        {vis("categoria") && <td className="px-3 py-2 whitespace-nowrap text-center"><span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: C.accentSoft, color: C.accent }}>{a0.categoria}</span></td>}
        {vis("nome") && <td className="px-3 py-2 font-semibold whitespace-nowrap text-center" style={{ color: baixo ? "#E5484D" : C.text }}><span style={{ display: "inline-block", width: 14, color: C.accent }}>{aberto ? "▾" : "▸"}</span>{g.itens.length} cores</td>}
        {vis("interno") && <td className="px-3 py-2 font-semibold text-center" style={{ color: C.text, minWidth: 120 }}>{internoDe(a0) || a0.nome}</td>}
        {vis("fornecedor") && <td className="px-3 py-2 text-center" style={{ color: C.sub, minWidth: 110 }}>{a0.fornecedor ? (a0.fornecedor.nome || "⚠ definir nome") : "—"}</td>}
        {vis("cor") && <td className="px-3 py-2" style={{ minWidth: 110 }}><span className="flex flex-wrap items-center justify-center gap-0.5">{g.itens.slice(0, 10).map((a) => <span key={a.id} title={`${a.cor || "—"} · ${a.quantidade != null ? fmtQtd(a.quantidade, a.unidade) : "—"}`}><Bolinha cor={a.cor} hex={a.corHex} mescla={a.corMescla} /></span>)}{g.itens.length > 10 ? <span className="text-[10px]" style={{ color: C.sub }}>+{g.itens.length - 10}</span> : null}</span></td>}
        {vis("codigo") && <td className="px-3 py-2 text-center" style={{ color: C.line }}>—</td>}
        {vis("composicao") && <td className="px-3 py-2 whitespace-nowrap text-center" style={{ color: C.sub, textTransform: "none", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis" }}>{[comp.composicao, comp.largura && `${comp.largura} m`, comp.gramatura && `${comp.gramatura} g/m²`].filter(Boolean).join(" · ") || "—"}</td>}
        {modoEstoque && vis("movimento") && <td className="px-3 py-2 whitespace-nowrap text-center" onClick={(e) => e.stopPropagation()}>{ult ? <MovimentoCell a={ult} onOpen={() => setVerMov(ult)} /> : <span style={{ color: C.line }}>—</span>}</td>}
        {modoEstoque && master && vis("preco") && <td className="px-3 py-2 text-center" style={{ color: C.line }}>—</td>}
        {modoEstoque && master && vis("valor") && <td className="px-3 py-2 text-center whitespace-nowrap tabular-nums" style={{ color: C.text, fontWeight: 600 }}>{valor ? money(valor) : "—"}</td>}
        {modoEstoque && vis("saldo") && <td className="px-3 py-2 text-center whitespace-nowrap tabular-nums" style={{ width: 120, color: baixo ? "#E5484D" : C.text, fontWeight: 700, borderLeft: `1px solid ${C.line}` }}>{unids.length === 1 ? fmtQtd(saldo, unids[0]) : "várias un."}</td>}
        {modoEstoque && vis("volumes") && <td className="px-3 py-2 text-center whitespace-nowrap tabular-nums" style={{ width: 80, color: vols ? C.text : C.line, fontWeight: 600 }}>{vols || "—"}</td>}
        {modoEstoque && <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}><span className="inline-flex items-center gap-2"><BotaoA onClick={() => setAnalitico(g.itens)} /><span style={{ width: 14, display: "inline-block" }} /></span></td>}   {/* v1581 — A alinhado com o das linhas (espaço da lixeira) */}
      </tr>
    );
  };
  const temFiltro = busca || filtroForn || dataDe || dataAte || classe || tipoMov;
  const limpar = () => { setBusca(""); setFiltroForn(""); setDataDe(""); setDataAte(""); setClasse(""); setTipoMov(""); };

  return (
    <div>
      <div className="flex flex-wrap items-end gap-2 mb-3">
        <BuscaLista value={busca} onChange={setBusca} placeholder="Busca em todos os campos…" className="flex-1 min-w-[220px]" />
        <div style={{ flex: "0 1 200px" }}>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Fornecedor</div>
          <select value={filtroForn} onChange={(e) => setFiltroForn(e.target.value)} className="w-full px-2 py-1.5 rounded outline-none text-sm" style={SEL_BRANCO}>
            <option value="">Todos</option>
            {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome || "(sem nome comercial)"}</option>)}
          </select>
        </div>
        <div>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Movimentação</div>
          <select value={tipoMov} onChange={(e) => setTipoMov(e.target.value)} className="px-2 py-1.5 rounded outline-none text-sm" style={SEL_BRANCO}>
            <option value="">Entrada ou saída</option><option value="E">Entrada</option><option value="S">Saída</option><option value="A">Ajuste</option>
          </select>
        </div>
        <div>
          <div className="text-xs mb-1" style={{ color: C.sub }}>de</div>
          <input type="date" value={dataDe} onChange={(e) => setDataDe(e.target.value)} className="px-2 py-1.5 rounded outline-none text-sm" style={SEL_BRANCO} />
        </div>
        <div>
          <div className="text-xs mb-1" style={{ color: C.sub }}>até</div>
          <input type="date" value={dataAte} onChange={(e) => setDataAte(e.target.value)} className="px-2 py-1.5 rounded outline-none text-sm" style={SEL_BRANCO} />
        </div>
        {temFiltro && <button onClick={limpar} className="px-3 py-1.5 rounded text-sm" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Limpar</button>}
      </div>

      {modoEstoque && (
        <div className="flex flex-wrap gap-2 mb-3 items-center">
          {/* v1156 — guias por categoria (as mesmas da entrada manual), no estilo das guias do financeiro */}
          <div className="flex flex-wrap gap-x-1 w-full md:w-auto" style={{ borderBottom: `1px solid ${C.line}` }}>
            {[["", "Todos"], ...GUIAS_ESTOQUE.map((t) => [t, t.charAt(0) + t.slice(1).toLowerCase()])].map(([k, l]) => {
              const on = classe === k;
              const n = k ? artigos.filter((a) => tipoEstoqueDe(a) === k).length : artigos.length;
              return (
                <button key={k || "todos"} onClick={() => setClasse(k)} className="px-3 py-2 text-sm font-medium -mb-px"
                  style={{ color: on ? C.accent : C.sub, borderBottom: `2px solid ${on ? C.accent : "transparent"}` }}>{l} <span className="text-xs" style={{ color: on ? C.accent : "#98A2B3" }}>{n}</span></button>
              );
            })}
          </div>
          <div style={{ flex: 1 }} />
          <button onClick={() => setSoAbaixoMin((v) => !v)} className="px-3 py-1.5 rounded-md text-sm font-medium flex items-center gap-1"
            style={{ background: soAbaixoMin ? "#E5484D" : (qtdAbaixo ? "#FDECEC" : C.panel), color: soAbaixoMin ? "#fff" : (qtdAbaixo ? "#E5484D" : C.sub), border: `1px solid ${qtdAbaixo || soAbaixoMin ? "#E5484D" : C.line}` }}>
            <AlertTriangle size={14} /> Abaixo do mínimo ({qtdAbaixo})
          </button>
        </div>
      )}

      {modoEstoque && (
        <div className="mb-4">
          <div className={`grid ${master ? "grid-cols-3" : "grid-cols-2"} gap-3 mb-3`}>
            {master && <ResumoCard rotulo="Total financeiro" valor={money(totais.v)} destaque />}
            <ResumoCard rotulo="Total em metros" valor={fmtQtd(totais.m, "M")} />
            <ResumoCard rotulo="Total em kilos" valor={fmtQtd(totais.kg, "KG")} />
          </div>
          {/* v1156 — os cards por categoria viraram as guias acima */}
        </div>
      )}

      <div className="flex justify-between items-center mb-3">
        <div className="text-xs" style={{ color: C.sub }}>{lista.length} de {artigos.length} artigo(s) · clique na linha para editar, no título para ordenar</div>
        <div className="flex gap-2">
          {(() => { const g = gruposDuplicados(artigos); return g.length > 0 ? (
            <button onClick={() => setVerDup(true)} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md font-medium text-sm flex items-center gap-1" style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}` }}><AlertTriangle size={14} /> Mesclar duplicados ({g.length})</button>
          ) : null; })()}
          {/* v1160 — sem "+ Novo artigo": artigos entram só pela entrada manual e pelas NFs (já parametrizadas) */}
        </div>
      </div>


      {false && ocultas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-2 text-xs" style={{ color: C.sub }}>
          <Eye size={13} /> Colunas ocultas:
          {ocultas.map((k) => <button key={k} onClick={() => mudarOcultas((o) => o.filter((x) => x !== k))} className="px-2 py-0.5 rounded-full" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} title="Mostrar de novo">{COLS_NOME[k] || k} ✕</button>)}
          <button onClick={() => mudarOcultas(() => [])} className="px-2 py-0.5 font-semibold" style={{ color: "#001E41" }}>mostrar todas</button>
        </div>
      )}
      <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-x-auto">
        <table className="w-full" style={{ fontSize: 12, textTransform: "uppercase" }}>
          <thead className="text-xs" style={{ background: C.panel2, color: C.sub }}>
            <tr>
              {Th({ k: "categoria", label: "Categoria", campoKey: "categoria", dir: "center" })}
              {Th({ k: "nome", label: "Artigo NF", campoKey: "nome", dir: "center" })}
              {Th({ k: "interno", label: "Artigo Interno", campoKey: "interno", dir: "center" })}
              {Th({ k: "fornecedor", label: "Fornecedor", campoKey: "fornecedor", dir: "center" })}
              {Th({ k: "cor", label: "Cor", campoKey: "cor", dir: "center" })}
              {Th({ k: "codigo", label: "Código", campoKey: "codigo", dir: "center" })}
              {Th({ k: "composicao", label: "Composição · larg. · gram.", campoKey: "composicao", dir: "center" })}
              {modoEstoque && Th({ k: "movimento", label: "Movimento", dir: "center" })}
              {modoEstoque && master && Th({ k: "preco", label: "Preço", campoKey: "preco", dir: "center" })}
              {modoEstoque && master && Th({ k: "valor", label: "Valor total", campoKey: "valor", dir: "center" })}
              {!modoEstoque && Th({ k: "ultima", label: "Última compra", campoKey: "dataCompra", dir: "center" })}
              {/* v1202 — saldo e volumes em colunas próprias, na lateral direita */}
              {modoEstoque && Th({ k: "saldo", label: "Saldo", campoKey: "quantidade", dir: "center" })}
              {modoEstoque && Th({ k: "volumes", label: "Volumes", campoKey: "volumes", dir: "center" })}
              {modoEstoque && <th className="px-2 py-2" style={{ width: 64 }} />}
            </tr>
          </thead>
          <tbody>
        {lista.length === 0 && <tr><td colSpan={12} className="px-4 py-6 text-sm normal-case" style={{ color: C.sub }}>Nenhum artigo ainda. Use a entrada manual ou suba uma NF.</td></tr>}
        {(modoEstoque ? grupos : lista.map((a) => ({ chave: a.id, itens: [a] }))).map((g) => g.itens.length === 1 ? linha(g.itens[0], false) : (
          <React.Fragment key={g.chave}>
            {linhaGrupo(g)}
            {abertos[g.chave] && g.itens.map((a) => linha(a, true))}
          </React.Fragment>
        ))}
          </tbody>
        </table>
      </div>

      {editando && (
        <ArtigoEditModal artigo={editando} fornecedores={fornecedores} master={master}
          onClose={() => setEditando(null)} onSaved={() => { setEditando(null); onSaved(); }} />
      )}
      {analitico && <AnaliticoArtigo itens={analitico} master={master} Bolinha={Bolinha} onClose={() => setAnalitico(null)} />}
      {verMov && <MovimentoModal artigo={verMov} onClose={() => { setVerMov(null); onSaved && onSaved(); }} />}
      {verDup && <DuplicadosModal artigos={artigos} fornecedores={fornecedores} onClose={() => setVerDup(false)} onSaved={onSaved} />}
    </div>
  );
}

function DuplicadosModal({ artigos, fornecedores, onClose, onSaved }) {
  const grupos = gruposDuplicados(artigos);
  const [mesclando, setMesclando] = useState(null);
  const [erro, setErro] = useState("");
  const nomeForn = (id) => fornecedores.find((f) => f.id === id)?.nome || "(sem nome comercial)";
  const fmt = (a) => `${Number(a.quantidade || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} ${a.unidade || ""}`;

  const mesclar = async (grupo) => {
    setErro("");
    const ordenados = [...grupo].sort((a, b) => a.id - b.id);
    const manter = ordenados[0];
    setMesclando(manter.id);
    for (const rem of ordenados.slice(1)) {
      const r = await fetch("/api/artigos/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ manterId: manter.id, removerId: rem.id }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); setErro(j.error || "Erro ao mesclar."); setMesclando(null); return; }
    }
    setMesclando(null);
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.4)" }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold">Artigos duplicados</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5">
          <div className="text-xs mb-3" style={{ color: C.sub }}>Só consolida com o mesmo artigo interno (aviamentos e outros: o nome da NF) + mesmo fornecedor + mesma largura/rendimento/gramatura + mesma cor e código. Mesclar soma o saldo em um só (mantém o mais antigo) e inativa os outros. O histórico de entradas/saídas é preservado.</div>
          {grupos.length === 0 && <div className="text-sm" style={{ color: C.sub }}>Nenhum duplicado encontrado ✓</div>}
          {grupos.map((g, i) => (
            <div key={i} className="rounded-lg mb-3" style={{ border: `1px solid ${C.line}` }}>
              <div className="px-3 py-2 text-xs font-semibold flex items-center justify-between" style={{ background: C.panel2, color: C.sub }}>
                <span>{g[0].nome} · {g[0].cor || "sem cor"} · {nomeForn(g[0].fornecedorId)}</span>
                <button onClick={() => mesclar(g)} disabled={mesclando === g[0].id} className="ce-bt px-3 py-1 rounded text-xs font-medium" style={{ background: C.accent, color: "#fff", opacity: mesclando === g[0].id ? 0.6 : 1 }}>{mesclando === g[0].id ? "Mesclando…" : "Mesclar em 1"}</button>
              </div>
              {g.map((a) => (
                <div key={a.id} className="px-3 py-2 flex items-center gap-2 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
                  <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: C.accentSoft, color: C.accent }}>{a.categoria}</span>
                  <span style={{ color: C.text }}>{a.nome}</span>
                  <span className="flex items-center gap-1" style={{ color: C.sub }}><Bolinha cor={a.cor} hex={a.corHex} mescla={a.corMescla} /> {a.cor || "—"}</span>
                  <span style={{ color: C.sub, marginLeft: "auto" }}>saldo {fmt(a)}{a.valorUnitario ? ` · R$ ${Number(a.valorUnitario).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}</span>
                </div>
              ))}
            </div>
          ))}
          {erro && <div className="text-xs mt-2" style={{ color: "#D64545" }}>{erro}</div>}
        </div>
      </div>
    </div>
  );
}

function ArtigoEditModal({ artigo, fornecedores, master, onClose, onSaved }) {
  const val = (v) => (v === null || v === undefined ? "" : String(v));
  // v1206 — cor manual × catálogo do fornecedor: pergunta ao abrir (se houver correspondência forte) e botão "⇄ catálogo"
  const [equiv, setEquiv] = useState(null);
  const casarCor = async (c) => {
    const r = await fetch(`/api/artigos/${artigo.id}/cores`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId(), catalogoId: c.id }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    if (r.error) return alerta(r.error);
    setF((o) => ({ ...o, cor: r.artigo.cor, codigo: r.artigo.codigo || o.codigo })); setEquiv(null); onSaved && onSaved();
  };
  const buscarEquivCor = async (manual) => {
    const r = await fetch(`/api/artigos/${artigo.id}/cores`).then((x) => x.json()).catch(() => null);
    if (!r) return manual && alerta("Não foi possível buscar o catálogo.");
    if (!manual) {
      if (!r.forte || r.artigo?.casamento) return;
      const c = r.forte;
      const sim = await confirmar(`A cor "${artigo.cor || "—"}" parece ser a cor do catálogo de ${artigo.fornecedor?.nome || "fornecedor"}:\n\n${c.cor}${c.codigo ? ` (cód. ${c.codigo})` : ""} · ${c.nome}\n\nDeseja casar? O artigo passa a usar a cor e o código do catálogo.`, { titulo: "Casar cor com o catálogo" });
      if (sim) return casarCor(c);
      await fetch(`/api/artigos/${artigo.id}/cores`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId(), acao: "recusar" }) }).catch(() => null);
      return;
    }
    if (!r.sugestoes?.length) return alerta(r.motivo || "Nenhuma cor parecida no catálogo deste fornecedor.");
    setEquiv(r.sugestoes);
  };
  useEffect(() => { if (artigo.origem !== "CARTELA" && artigo.fornecedorId && artigo.cor && !artigo.corCasamento) buscarEquivCor(false); }, [artigo.id]);
  const [f, setF] = useState({
    categoria: artigo.categoria || "MALHA",
    tipoEstoque: tipoEstoqueDe(artigo),   // v1203 — categorias = guias do estoque
    fornecedorId: artigo.fornecedorId ? String(artigo.fornecedorId) : "",
    nome: val(artigo.nome), artigoInterno: val(artigo.artigoInterno), cor: val(artigo.cor),
    codigo: val(artigo.codigo),
    quantidade: val(artigo.quantidade),
    tipoMalha: artigo.tipoMalha || "TUBULAR",
    composicao: val(artigo.composicao), largura: val(artigo.largura),
    rendimento: val(artigo.rendimento), gramatura: val(artigo.gramatura),
    especificacao: val(artigo.especificacao), unidade: artigo.unidade || "M",
    dataCompra: toDateInput(artigo.dataCompra),
    valorUnitario: val(artigo.valorUnitario),
    estoqueMinimoAtivo: !!artigo.estoqueMinimoAtivo,
    estoqueMinimo: val(artigo.estoqueMinimo),
  });
  const [verEtq, setVerEtq] = useState(false);   // v1173
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const salvar = async () => {
    setErro("");
    if (!f.nome.trim()) return setErro("Informe o nome do artigo.");
    if (f.estoqueMinimoAtivo && !String(f.estoqueMinimo).trim()) return setErro("Informe o estoque mínimo ou desative a opção.");
    setSalvando(true);
    const r = await fetch(`/api/artigos/${artigo.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, usuarioId: sessaoId() }),
    });
    setSalvando(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); return setErro(e.error || "Erro ao salvar."); }
    onSaved();
  };

  const inativar = async () => {
    if (!(await confirmar("Inativar este artigo? Ele deixa de aparecer na lista."))) return;
    await fetch(`/api/artigos/${artigo.id}`, { method: "DELETE" });
    onSaved();
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 50 }} className="flex items-center justify-center p-4">
      {equiv && <div onClick={(e) => { e.stopPropagation(); setEquiv(null); }} className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 60, background: "rgba(3,10,22,0.35)" }}>
        <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl p-4" style={{ maxWidth: 520, maxHeight: "80vh", overflowY: "auto", background: C.panel }}>
          <div className="flex items-center mb-1"><b style={{ color: C.text }}>Cores do catálogo · {artigo.fornecedor?.nome}</b><button className="ml-auto" onClick={() => setEquiv(null)} style={{ color: C.sub }}>×</button></div>
          <div className="text-xs mb-3" style={{ color: C.sub }}>Cor atual: <b>{f.cor || "—"}</b>. Escolha a cor equivalente do catálogo (as mais parecidas primeiro).</div>
          {equiv.map((c) => (
            <button key={c.id} onClick={() => casarCor(c)} className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg hover:bg-gray-50" style={{ border: `1px solid ${C.line}`, marginBottom: 6 }}>
              <Bolinha cor={c.cor} hex={c.hex} />
              <span className="flex-1 min-w-0"><b className="text-sm">{c.cor}</b>{c.codigo ? <span className="text-xs" style={{ color: C.sub }}> · cód. {c.codigo}</span> : null}<div className="text-[11px] truncate" style={{ color: C.sub }}>{c.nome}{c.especificacao ? ` · ${c.especificacao}` : ""}</div></span>
              <span className="text-[11px] font-semibold" style={{ color: c.score >= 70 ? C.green : C.sub }}>{c.score >= 70 ? "muito parecida" : c.score >= 50 ? "parecida" : "possível"}</span>
            </button>))}
        </div>
      </div>}
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden"
        style={{ maxWidth: 640, maxHeight: "90vh", overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="font-semibold">Editar artigo</div>
          <button onClick={onClose} style={{ color: C.sub }} className="text-lg leading-none">×</button>
        </div>

        <div className="p-5">
          <div className="text-xs mb-2" style={{ color: C.sub }}>Categoria</div>
          <div className="flex gap-2 mb-4">
            {GUIAS_ESTOQUE.map((k) => (
              <button key={k} onClick={() => setF((o) => ({ ...o, tipoEstoque: k, categoria: ["MALHA", "TECIDO", "AVIAMENTO"].includes(k) ? k : "OUTROS" }))} className="px-4 py-2 rounded-md text-sm"
                style={{ background: f.tipoEstoque === k ? "#E9EDF3" : C.panel2, color: f.tipoEstoque === k ? "#001E41" : C.sub, border: `1px solid ${f.tipoEstoque === k ? "#C5CDD8" : C.line}` }}>{k.charAt(0) + k.slice(1).toLowerCase()}</button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 mb-3">
            <Sel label="Fornecedor" value={f.fornecedorId} onChange={(e) => set("fornecedorId", e.target.value)}>
              <option value="">— selecione —</option>
              {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome || "(sem nome comercial)"}</option>)}
            </Sel>
            <In label="Artigo NF (vem da nota)" value={f.nome} onChange={(e) => set("nome", e.target.value)} />
            <CampoInterno categoria={f.categoria} value={f.artigoInterno} onChange={(v) => set("artigoInterno", v)} />
          </div>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <InCor label="Cor" value={f.cor} onChange={(e) => set("cor", e.target.value)} hex={f.cor === artigo.cor ? artigo.corHex : null}
              extra={artigo.origem !== "CARTELA" && artigo.fornecedorId ? <button type="button" onClick={() => buscarEquivCor(true)} title="Buscar a cor no catálogo do fornecedor" className="ce-bt text-[11px] font-semibold whitespace-nowrap px-1.5 py-0.5 rounded" style={{ color: C.accent, border: `1px solid ${C.accent}` }}>⇄ catálogo</button> : null} />
            <In label="Código" value={f.codigo} onChange={(e) => set("codigo", e.target.value)} />
            <In label="Quantidade" value={f.quantidade} onChange={(e) => set("quantidade", e.target.value)} inputMode="decimal" />
          </div>

          {f.categoria === "MALHA" && (
            <div className="grid grid-cols-3 gap-3 mb-3">
              <Sel label="Tipo" value={f.tipoMalha} onChange={(e) => set("tipoMalha", e.target.value)}>
                <option value="TUBULAR">Tubular</option><option value="RAMADA">Ramada</option>
              </Sel>
              <In label="Composição" value={f.composicao} onChange={(e) => set("composicao", e.target.value)} />
              <In label="Largura (m)" value={f.largura} onChange={(e) => set("largura", e.target.value)} inputMode="decimal" />
              <In label="Rendimento" value={f.rendimento} onChange={(e) => set("rendimento", e.target.value)} inputMode="decimal" />
            </div>
          )}
          {f.categoria === "TECIDO" && (
            <div className="grid grid-cols-3 gap-3 mb-3">
              <In label="Composição" value={f.composicao} onChange={(e) => set("composicao", e.target.value)} />
              <In label="Largura (m)" value={f.largura} onChange={(e) => set("largura", e.target.value)} inputMode="decimal" />
              <In label="Gramatura (g/m²)" value={f.gramatura} onChange={(e) => set("gramatura", e.target.value)} inputMode="decimal" />
            </div>
          )}
          {f.categoria === "AVIAMENTO" && (
            <div className="grid grid-cols-3 gap-3 mb-3">
              <In label="Especificação" value={f.especificacao} onChange={(e) => set("especificacao", e.target.value)} />
              <Sel label="Unidade" value={f.unidade} onChange={(e) => set("unidade", e.target.value)}>
                {["UN","M","KG","PC","CM"].map((u) => <option key={u} value={u}>{u}</option>)}
              </Sel>
            </div>
          )}

          {master && (
            <div className="grid grid-cols-3 gap-3 mb-4">
              <In label="Data da compra" type="date" value={f.dataCompra} onChange={(e) => set("dataCompra", e.target.value)} />
              <In label="Preço (R$)" value={f.valorUnitario} onChange={(e) => set("valorUnitario", e.target.value)} inputMode="decimal" />
            </div>
          )}
          {!master && (
            <div className="grid grid-cols-3 gap-3 mb-4">
              <In label="Data da compra" type="date" value={f.dataCompra} onChange={(e) => set("dataCompra", e.target.value)} />
            </div>
          )}

          <div className="rounded-lg p-3 mb-3" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
            <Switch on={f.estoqueMinimoAtivo} onChange={(v) => set("estoqueMinimoAtivo", v)} label="Controlar estoque mínimo deste produto" />
            {f.estoqueMinimoAtivo && (
              <div className="mt-2" style={{ maxWidth: 240 }}>
                <In label={`Estoque mínimo (${f.unidade || "un"})`} value={f.estoqueMinimo} onChange={(e) => set("estoqueMinimo", e.target.value)} inputMode="decimal" placeholder="Qtde mínima a manter" />
                <div className="text-xs mt-1" style={{ color: C.sub }}>Abaixo disso, avisa Compras e Financeiro e fica vermelho no Estoque.</div>
              </div>
            )}
          </div>

          {erro && <div className="text-xs mb-3" style={{ color: "#D64545" }}>{erro}</div>}
        </div>

        <div className="flex items-center justify-between px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="flex items-center gap-3">
            <button onClick={inativar} className="text-xs" style={{ color: "#B42318" }}>Inativar artigo</button>
            {/* v1173 — etiqueta Zebra do artigo (volumes existentes ou nova) */}
            <button onClick={() => setVerEtq(true)} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-2 rounded text-sm font-semibold" style={{ background: C.panel, color: C.accent, border: `1px solid ${C.accent}` }}><Printer size={14} /> Imprimir etiqueta</button>
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </div>
      {verEtq && <EtiquetasArtigo user={{ id: sessaoId() }} artigo={artigo} onClose={() => setVerEtq(false)} />}
    </div>
  );
}

function ultimaCompraResto(a) {
  const partes = [];
  if (a.dataCompra) partes.push(fmtData(a.dataCompra));
  if (a.nf?.numero) partes.push("NF " + a.nf.numero);
  return partes.join(" · ");
}
// v1160 — composição abreviada (siglas usuais da indústria têxtil) para caber numa linha
const SIGLAS_FIBRA = [[/(PARA|META)[\s-]*ARAMIDA/g, "AR"], [/MODACR[IÍ]LIC[AO]/g, "MAC"], [/FIBRA DE CARBONO|CARBONO/g, "CF"], [/POLI[EÉ]STER/g, "PES"], [/ALGOD[AÃ]O/g, "CO"], [/VISCOSE/g, "CV"], [/RAIOM|RAYON/g, "CV"], [/ELASTOMULTI[EÉ]STER/g, "EME"], [/ELASTANO|SPANDEX|LYCRA/g, "EL"],
  [/POLIAMIDA|NYLON|N[AÁ]ILON/g, "PA"], [/ACR[IÍ]LIC[AO]/g, "PAC"], [/POLIPROPILENO/g, "PP"], [/ACETATO/g, "CA"], [/LYOCELL|TENCEL/g, "CLY"], [/MODAL/g, "CMD"],
  [/LINHO/g, "LI"], [/(^|\s)L[AÃ](?=\s|$)/g, "$1WO"], [/SEDA/g, "SE"], [/BAMBU/g, "BAM"], [/ARAMIDA/g, "AR"]];
function compAbrev(c) {
  let t = String(c || "").toUpperCase();
  if (!t.trim()) return "";
  for (const [re, sg] of SIGLAS_FIBRA) t = t.replace(re, sg);
  return t.replace(/\s*%\s*/g, "% ").replace(/\s*[/,+-]\s*/g, " ").replace(/\s+/g, " ").trim();
}
const nLarg = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function linhaTecnica(a) {
  const g = a.gramatura ? `${String(a.gramatura).replace(".", ",")} g/m²` : a.categoria === "MALHA" && a.rendimento ? `Rend. ${a.rendimento}` : a.categoria !== "MALHA" && a.categoria !== "TECIDO" ? a.especificacao : "";
  return [compAbrev(a.composicao), a.largura ? `${nLarg(a.largura)} m` : "", g].filter(Boolean).join(" · ") || "—";
}
function gramRend(a) {
  if (a.categoria === "MALHA") return a.rendimento ? `Rend. ${a.rendimento}` : "—";
  if (a.categoria === "TECIDO") return a.gramatura ? `${a.gramatura} g/m²` : "—";
  return a.especificacao || "—";
}
function detalheArtigo(a) {
  if (a.categoria === "MALHA")
    return [a.tipoMalha, a.composicao, a.largura && `${a.largura} m`, a.rendimento && `rend. ${a.rendimento}`].filter(Boolean).join(" · ") || "—";
  if (a.categoria === "TECIDO")
    return [a.composicao, a.largura && `${a.largura} m`, a.gramatura && `${a.gramatura} g/m²`].filter(Boolean).join(" · ") || "—";
  return [a.especificacao, a.unidade].filter(Boolean).join(" · ") || "—";
}

function MovimentoCell({ a, onOpen }) {
  const m = a.movimentacoes && a.movimentacoes[0];
  if (!m) return <span style={{ color: C.line }}>—</span>;
  const entrada = m.tipo === "ENTRADA" || m.tipo === "RETORNO";
  const doc = m.nf ? `NF ${m.nf.numero}` : m.fme ? m.fme.numero : "—";
  return (
    <button onClick={onOpen} className="flex items-center justify-center gap-1 w-full" title="Ver histórico de movimentação">   {/* v1697 — centralizado com o título */}
      <span style={{ color: entrada ? C.green : "#D64545", fontWeight: 700 }}>{entrada ? "↑" : "↓"}</span>
      <span style={{ color: C.text }}>{doc}</span>
      <span style={{ color: C.sub }}>· {fmtQtd(m.quantidade, a.unidade)}</span>
    </button>
  );
}

function MovimentoModal({ artigo, onClose }) {
  const [movs, setMovs] = useState(null);
  const [subst, setSubst] = useState(null);   // v1199 — { movId, etiquetaAntiga, form }
  const [volNf, setVolNf] = useState(null);   // v1692 — volumes/etiquetas da NF desta entrada (corrigir sem excluir)
  const [VolNfComp, setVolNfComp] = useState(null);
  useEffect(() => { import("./parametrizarNf").then((m) => setVolNfComp(() => m.VolumesNf)).catch(() => {}); }, []);
  const carregar = () => fetch(`/api/artigos/${artigo.id}/movimentos`).then((r) => r.json()).then((d) => setMovs(Array.isArray(d) ? d : [])).catch(() => setMovs([]));
  useEffect(() => { carregar(); }, [artigo.id]);
  const dh = (v) => { const d = new Date(v); return isNaN(d) ? "—" : d.toLocaleString("pt-BR"); };
  const substituir = async (m) => {
    if (!(await confirmar(`Deseja realmente substituir a etiqueta ${m.etiqueta} (entrada de ${dh(m.createdAt)})?\n\nAbre a etiqueta preenchida para você corrigir; ao aprovar, a antiga vai para a lixeira e a nova entra nas movimentações.`, { titulo: "Substituir etiqueta" }))) return;
    const x = await fetch(`/api/estoque/manual?u=${sessaoId()}&substituir=${m.id}`).then((r) => r.json()).catch((e) => ({ error: e.message }));
    if (x.error) return alerta(x.error);
    setSubst({ movId: m.id, etiquetaAntiga: x.etiquetaAntiga, form: x.form });
  };
  const excluir = async (m) => {
    if (!(await confirmar(`Deseja realmente EXCLUIR esta entrada de ${fmtQtd(m.quantidade, artigo.unidade)} (${dh(m.createdAt)})${m.etiqueta ? `, etiqueta ${m.etiqueta}` : ""}?\n\nO saldo diminui e o lançamento fica 30 dias na lixeira do estoque.${m.nf ? `\n\nÉ entrada da NF ${m.nf.numero}: ela volta a "falta dar entrada no estoque" no Movimento fiscal. Para só corrigir as etiquetas (ex.: são 2 volumes), use o botão de volumes em vez de excluir.` : ""}`, { titulo: "Excluir lançamento" }))) return;
    const r = await fetch("/api/estoque/manual", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId(), acao: "excluirLancamento", movId: m.id }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok || x.error) return alerta(x.error || "Não foi possível excluir.");
    carregar();
    await alerta(`${x.texto}${x.etiquetas?.length ? `\n\nDESTRUA a etiqueta ${x.etiquetas.join(", ")}.` : ""}`, { titulo: "Destrua a etiqueta" });
  };
  if (volNf && VolNfComp) return <VolNfComp user={{ id: sessaoId() }} id={volNf} onFim={() => { setVolNf(null); carregar(); }} />;
  if (subst) return <EntradaManualEstoque user={{ id: sessaoId() }} inicial={subst.form} substituir={{ movId: subst.movId, etiquetaAntiga: subst.etiquetaAntiga }} onClose={() => { setSubst(null); carregar(); }} />;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 50 }} className="flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden"
        style={{ maxWidth: 940, maxHeight: "90vh", overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div>
            <div className="font-semibold">Movimentação — {artigo.artigoInterno || artigo.nome}</div>
            <div className="text-xs" style={{ color: C.sub }}>Saldo atual: <b style={{ color: C.accent }}>{fmtQtd(artigo.quantidade, artigo.unidade)}</b>{artigo.volumes ? ` · ${artigo.volumes} volume(s)` : ""}</div>
          </div>
          <button onClick={onClose} style={{ color: C.sub }} className="text-lg leading-none">×</button>
        </div>
        <div className="p-5">
          {movs === null ? <div style={{ color: C.sub }}>Carregando…</div> : movs.length === 0 ? (
            <div className="text-sm" style={{ color: C.sub }}>Sem movimentações registradas.</div>
          ) : (
            <div style={{ border: `1px solid ${C.line}` }} className="rounded-lg overflow-hidden">
              <div className="flex px-3 py-2 text-xs font-semibold" style={{ color: C.sub, background: C.panel2, borderBottom: `1px solid ${C.line}` }}>
                <div className="w-36">Data/hora</div><div className="w-20">Tipo</div><div className="flex-1">Documento / etiqueta</div>
                <div className="w-28">Quantidade</div><div className="w-40">Responsável</div><div className="w-16 text-center">Arquivo</div><div className="w-20"></div>
              </div>
              {movs.map((m) => {
                const entrada = m.tipo === "ENTRADA" || m.tipo === "RETORNO";
                return (
                  <div key={m.id} className="flex px-3 py-2 items-center text-sm" style={{ borderBottom: `1px solid ${C.line}` }}>
                    <div className="w-36" style={{ color: C.sub }}>{dh(m.createdAt)}</div>
                    <div className="w-20" style={{ color: entrada ? C.green : "#D64545", fontWeight: 600 }}>{entrada ? "↑ Entrada" : m.tipo === "AJUSTE" ? "↕ Ajuste" : "↓ Saída"}</div>
                    <div className="flex-1 min-w-0">
                      {m.nf ? `NF ${m.nf.numero}`
                        : m.fme ? <a href={`/api/fme/${m.fme.id}/pdf`} target="_blank" rel="noreferrer" style={{ color: C.accent, fontWeight: 600, textDecoration: "none" }} title="Abrir FME em nova guia">{m.fme.numero}</a>
                        : m.etiqueta ? <b>{m.etiqueta}</b> : "Manual"}
                      {m.observacao && !m.nf && !m.fme ? <div className="text-[11px] truncate" style={{ color: C.sub }} title={m.observacao}>{m.observacao}</div> : null}
                    </div>
                    <div className="w-28" style={{ color: C.sub }}>{fmtQtd(m.quantidade, artigo.unidade)}</div>
                    <div className="w-40 truncate" style={{ color: C.sub }} title={m.responsavel || ""}>{m.responsavel || "—"}</div>
                    <div className="w-16 text-center flex items-center justify-center gap-1">
                      {m.nf?.temPdf ? <a href={`/api/nf/${m.nf.id}/pdf`} download title="PDF" style={{ color: "#D64545", fontWeight: 700, fontSize: 11, textDecoration: "none" }}>PDF</a> : null}
                      {m.nf?.temXml ? <a href={`/api/nf/${m.nf.id}/xml`} download title="XML" style={{ color: C.blue, fontWeight: 700, fontSize: 11, textDecoration: "none" }}>XML</a> : null}
                      {m.fme ? <a href={`/api/fme/${m.fme.id}/pdf`} target="_blank" rel="noreferrer" title="PDF da FME" style={{ color: "#D64545", fontWeight: 700, fontSize: 11, textDecoration: "none" }}>PDF</a> : null}
                      {!m.nf && !m.fme ? <span style={{ color: C.line }}>—</span> : null}
                    </div>
                    <div className="w-20 flex items-center justify-end gap-2">
                      {m.fiscalNotaId && VolNfComp && <button onClick={() => setVolNf(m.fiscalNotaId)} title="Volumes e etiquetas desta NF (ex.: dividir em 2 volumes e reimprimir)" style={{ color: "#001E41" }}><TagIco size={14} /></button>}
                      {m.podeSubstituir && <button onClick={() => substituir(m)} title="Substituir a etiqueta (corrigir os dados deste volume)" style={{ color: "#001E41" }}><IcoSubst size={15} /></button>}
                      {m.podeExcluir && <button onClick={() => excluir(m)} title="Excluir este lançamento (vai para a lixeira)" style={{ color: C.sub }}><Trash2 size={14} /></button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex justify-end px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

function ArtigoForm({ fornecedores, master, onSaved }) {
  const [f, setF] = useState({ categoria: "MALHA", fornecedorId: "", nome: "", artigoInterno: "", cor: "", codigo: "", quantidade: "", tipoMalha: "TUBULAR", composicao: "", largura: "", rendimento: "", gramatura: "", especificacao: "", unidade: "UN", valorUnitario: "", estoqueMinimoAtivo: false, estoqueMinimo: "" });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const salvar = async () => {
    setErro("");
    if (!f.nome.trim()) return setErro("Informe o nome do artigo.");
    if (f.estoqueMinimoAtivo && !String(f.estoqueMinimo).trim()) return setErro("Informe o estoque mínimo ou desative a opção.");
    setSalvando(true);
    const r = await fetch("/api/artigos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, usuarioId: sessaoId() }) });
    setSalvando(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); return setErro(e.error || "Erro ao salvar."); }
    onSaved();
  };

  return (
    <div className="rounded-lg p-5 mb-4" style={{ background: C.panel, border: `1px solid ${C.accent}66` }}>
      <div className="text-xs mb-2" style={{ color: C.sub }}>1. Categoria do artigo</div>
      <div className="flex gap-2 mb-4">
        {CATS.map(([k, l]) => (
          <button key={k} onClick={() => set("categoria", k)} className="px-4 py-2 rounded-md text-sm"
            style={{ background: f.categoria === k ? "#E9EDF3" : C.panel2, color: f.categoria === k ? "#001E41" : C.sub, border: `1px solid ${f.categoria === k ? "#C5CDD8" : C.line}` }}>{l}</button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3 mb-3">
        <Sel label="Fornecedor" value={f.fornecedorId} onChange={(e) => set("fornecedorId", e.target.value)}>
          <option value="">— selecione —</option>
          {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome || "(sem nome comercial)"}</option>)}
        </Sel>
        <In label="Artigo NF (vem da nota)" value={f.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Nome como consta na NF" />
        <CampoInterno categoria={f.categoria} value={f.artigoInterno} onChange={(v) => set("artigoInterno", v)} placeholder="Seu nome padrão" />
      </div>
      <div className="grid grid-cols-3 gap-3 mb-3">
        <InCor label="Cor" value={f.cor} onChange={(e) => set("cor", e.target.value)} />
        <In label="Código" value={f.codigo} onChange={(e) => set("codigo", e.target.value)} placeholder="Código do artigo/cor" />
        <In label="Quantidade" value={f.quantidade} onChange={(e) => set("quantidade", e.target.value)} inputMode="decimal" placeholder="Qtde da NF" />
      </div>

      {f.categoria === "MALHA" && (
        <div className="grid grid-cols-3 gap-3 mb-3">
          <Sel label="Tipo" value={f.tipoMalha} onChange={(e) => set("tipoMalha", e.target.value)}>
            <option value="TUBULAR">Tubular</option><option value="RAMADA">Ramada</option>
          </Sel>
          <In label="Composição" value={f.composicao} onChange={(e) => set("composicao", e.target.value)} placeholder="Ex.: 67% PES 33% Visc" />
          <In label="Largura (m)" value={f.largura} onChange={(e) => set("largura", e.target.value)} inputMode="decimal" />
          <In label="Rendimento" value={f.rendimento} onChange={(e) => set("rendimento", e.target.value)} inputMode="decimal" placeholder="pç/kg ou m/kg" />
        </div>
      )}
      {f.categoria === "TECIDO" && (
        <div className="grid grid-cols-3 gap-3 mb-3">
          <In label="Composição" value={f.composicao} onChange={(e) => set("composicao", e.target.value)} placeholder="Ex.: 100% Algodão" />
          <In label="Largura (m)" value={f.largura} onChange={(e) => set("largura", e.target.value)} inputMode="decimal" />
          <In label="Gramatura (g/m²)" value={f.gramatura} onChange={(e) => set("gramatura", e.target.value)} inputMode="decimal" />
        </div>
      )}
      {f.categoria === "AVIAMENTO" && (
        <div className="grid grid-cols-3 gap-3 mb-3">
          <In label="Especificação" value={f.especificacao} onChange={(e) => set("especificacao", e.target.value)} placeholder="Ex.: Zíper 6mm nº 5" />
          <Sel label="Unidade" value={f.unidade} onChange={(e) => set("unidade", e.target.value)}>
            {["UN","M","KG","PC","CM"].map((u) => <option key={u} value={u}>{u}</option>)}
          </Sel>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 mb-4">
        {master && <In label="Preço (R$)" value={f.valorUnitario} onChange={(e) => set("valorUnitario", e.target.value)} inputMode="decimal" />}
      </div>

      <div className="rounded-lg p-3 mb-4" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
        <Switch on={f.estoqueMinimoAtivo} onChange={(v) => set("estoqueMinimoAtivo", v)} label="Controlar estoque mínimo deste produto" />
        {f.estoqueMinimoAtivo && (
          <div className="mt-2" style={{ maxWidth: 240 }}>
            <In label={`Estoque mínimo (${f.unidade || "un"})`} value={f.estoqueMinimo} onChange={(e) => set("estoqueMinimo", e.target.value)} inputMode="decimal" placeholder="Qtde mínima a manter" />
            <div className="text-xs mt-1" style={{ color: C.sub }}>Abaixo disso, avisa Compras e Financeiro e fica vermelho no Estoque.</div>
          </div>
        )}
      </div>

      {erro && <div className="text-xs mb-3" style={{ color: "#D64545" }}>{erro}</div>}
      <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar artigo"}</button>
    </div>
  );
}
/* ============================================================
   BANCO DE DADOS — Clientes / Fornecedores
   ============================================================ */
function BancoDados({ master, money, perfil, abaFixa }) {
  const [aba, setAba] = useState(abaFixa || "clientes");
  const [fornecedores, setFornecedores] = useState([]);
  const [artigos, setArtigos] = useState([]);
  const carregar = async () => {
    try {
      const [f, a] = await Promise.all([
        fetch("/api/fornecedores").then((r) => r.json()),
        fetch("/api/artigos").then((r) => r.json()),
      ]);
      setFornecedores(Array.isArray(f) ? f : []);
      setArtigos(Array.isArray(a) ? a : []);
    } catch {}
  };
  useEffect(() => { carregar(); }, []);
  return (
    <div>
      {!abaFixa && <div className="flex gap-1 mb-5">
        {[["clientes", "Clientes"], ["fornecedores", "Fornecedores"], ["artigos", "Artigos"]].map(([k, l]) => {
          const on = aba === k;
          return (
            <button key={k} onClick={() => setAba(k)} className="px-3 py-1.5 rounded-md text-sm"
              style={{ background: on ? "#E9EDF3" : C.panel, color: on ? "#001E41" : C.sub, border: `1px solid ${on ? "#C5CDD8" : C.line}` }}>{l}</button>
          );
        })}
      </div>}
      {aba === "clientes" && <ClientesPane master={master} money={money} />}
      {aba === "fornecedores" && <FornecedoresBancoPane master={master} money={money} perfil={perfil} />}
      {aba === "artigos" && <ArtigosPane artigos={artigos} fornecedores={fornecedores} master={master} money={money} onSaved={carregar} />}
    </div>
  );
}

function ClientesPane({ master, money }) {
  const [clientes, setClientes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroUf, setFiltroUf] = useState("");
  const [sort, setSort] = useState({ key: "razaoSocial", dir: "asc" });
  const [verHist, setVerHist] = useState(null);
  const [editando, setEditando] = useState(null); // objeto cliente ou {} p/ novo
  const [arrastando, setArrastando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [prog, setProg] = useState("");
  const [msg, setMsg] = useState(null);
  // v647 — grupos de clientes
  const [grupos, setGrupos] = useState([]);
  const [sel, setSel] = useState([]);
  const [filtroGrupo, setFiltroGrupo] = useState("");
  const [modalGrupo, setModalGrupo] = useState(null);   // { modo: "novo" | "editar", grupo? }
  const lerGrupos = () => fetch("/api/clientes/grupos").then((r) => r.json()).then((g) => setGrupos(Array.isArray(g) ? g : [])).catch(() => {});
  useEffect(() => { lerGrupos(); }, []);
  const gNome = (id) => grupos.find((g) => g.id === id)?.nome;
  const tirarDoGrupo = async (ids) => { await fetch("/api/clientes/grupos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "tirar", clienteIds: ids }) }); setSel([]); carregar(); lerGrupos(); };

  const norm = (s) => (s == null ? "" : String(s)).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const carregar = async () => {
    setLoading(true);
    try { const c = await fetch("/api/clientes").then((r) => r.json()); setClientes(Array.isArray(c) ? c : []); } catch {}
    setLoading(false);
  };
  useEffect(() => { carregar(); }, []);

  // v521 — clientes do KM: o agente do PC da fábrica manda de hora em hora ou quando pedido aqui
  const [km, setKm] = useState(null);
  const lerKm = () => fetch("/api/km/clientes").then((r) => r.json()).then((d) => { setKm(d); return d; }).catch(() => null);
  useEffect(() => { lerKm(); }, []);
  useEffect(() => {
    if (!km?.pedido) return;
    const t = setInterval(async () => { const d = await lerKm(); if (d && !d.pedido) carregar(); }, 8000);
    return () => clearInterval(t);
  }, [km?.pedido?.em]);
  const buscarKm = async () => {
    await fetch("/api/km/clientes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedir: true, usuarioId: sessaoId() }) });
    lerKm();
  };
  const fmtQuando = (iso) => { try { return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };

  const onSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  const ufs = [...new Set(clientes.map((c) => c.uf).filter(Boolean))].sort();

  const filtrados = (() => {
    const tokens = norm(busca).trim().split(/\s+/).filter(Boolean);
    let l = clientes.filter((c) => {
      if (filtroUf && c.uf !== filtroUf) return false;
      if (filtroGrupo && (filtroGrupo === "SEM" ? c.grupoId : String(c.grupoId) !== filtroGrupo)) return false;
      if (!tokens.length) return true;
      const hay = norm([c.razaoSocial, c.nomeFantasia, gNome(c.grupoId), c.cnpj, c.municipio, c.uf, c.preposto, c.telefones, c.emailNf].filter(Boolean).join(" "));
      return tokens.every((t) => hay.includes(t));
    });
    const getv = sort.key === "notas" ? (c) => c._count?.notas ?? 0 : sort.key === "grupo" ? (c) => gNome(c.grupoId) || "" : (c) => c[sort.key];
    return ordenar(l, getv, sort.dir, sort.key === "notas" ? "num" : "texto");
  })();

  const readText = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(fr.result); fr.readAsText(file); });
  const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(file); });

  const importar = async (files) => {
    const arr = Array.from(files || []).filter(Boolean);
    const xmls = arr.filter((f) => /\.xml$/i.test(f.name));
    const plan = arr.find((f) => /\.(xlsx|xls|csv)$/i.test(f.name));
    if (!xmls.length && !plan) { setMsg({ tipo: "erro", texto: "Solte os XMLs e/ou a planilha (.xlsx/.csv)." }); return; }
    setMsg(null); setEnviando(true);
    let tot = { clientesNovos: 0, clientesAtualizados: 0, notasNovas: 0, notasDup: 0, erros: 0 };
    try {
      const LOTE = 40;
      for (let i = 0; i < xmls.length; i += LOTE) {
        const chunk = xmls.slice(i, i + LOTE);
        setProg(`Lendo XMLs ${Math.min(i + LOTE, xmls.length)}/${xmls.length}…`);
        const payload = { usuarioId: sessaoId(), tipo: "xml", xmls: await Promise.all(chunk.map(async (f) => ({ name: f.name, conteudo: await readText(f) }))) };
        const r = await fetch("/api/clientes/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const d = await r.json();
        if (r.ok) for (const k of Object.keys(tot)) tot[k] += d[k] || 0;
      }
      let planTxt = "";
      if (plan) {
        setProg("Cruzando com a planilha…");
        const r = await fetch("/api/clientes/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId(), tipo: "planilha", name: plan.name, base64: await readB64(plan) }) });
        const d = await r.json();
        if (r.ok) planTxt = ` · planilha: ${d.atualizados} cadastro(s) atualizado(s)${d.semMatch ? `, ${d.semMatch} sem correspondência` : ""}`;
        else planTxt = ` · planilha: ${d.error}`;
      }
      const partes = [];
      if (xmls.length) partes.push(`${tot.clientesNovos} cliente(s) novo(s), ${tot.notasNovas} nota(s) importada(s)`);
      if (tot.notasDup) partes.push(`${tot.notasDup} já existiam`);
      if (tot.erros) partes.push(`${tot.erros} XML(s) com erro`);
      setMsg({ tipo: "ok", texto: (partes.join(" · ") || "Concluído") + planTxt + "." });
      carregar();
    } catch (e) {
      setMsg({ tipo: "erro", texto: e.message });
    }
    setEnviando(false); setProg("");
  };

  return (
    <div>
      {podeImportar(lerSessao()) && <div
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); importar(e.dataTransfer.files); }}
        className="rounded-lg p-5 mb-5 text-center"
        style={{ background: arrastando ? C.accentSoft : C.panel, border: `1.5px dashed ${arrastando ? C.accent : C.line}` }}>
        <div className="text-sm mb-2" style={{ color: C.sub }}>
          Arraste os <b>XMLs das notas emitidas</b> e a <b>planilha de dados</b> aqui, ou selecione:
        </div>
        <label className="ce-bt ce-bt-p inline-block px-4 py-2 rounded font-semibold cursor-pointer" style={{ background: C.accent, color: "#fff" }}>
          {enviando ? (prog || "Importando…") : "Selecionar arquivos"}
          <input type="file" multiple accept=".xml,.xlsx,.xls,.csv" className="hidden"
            onChange={(e) => importar(e.target.files)} disabled={enviando} />
        </label>
        {msg && <div className="text-xs mt-3" style={{ color: msg.tipo === "ok" ? C.green : "#D64545" }}>{msg.texto}</div>}
      </div>}

      <div className="flex flex-wrap gap-3 items-end mb-4">
        <BuscaLista value={busca} onChange={setBusca} placeholder="Nome do cliente, CNPJ, cidade…" />
        <div>
          <div className="text-xs mb-1" style={{ color: C.sub }}>UF</div>
          <select value={filtroUf} onChange={(e) => setFiltroUf(e.target.value)} className="px-2 py-1.5 rounded outline-none text-sm" style={SEL_BRANCO}>
            <option value="">Todas</option>
            {ufs.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
        <div>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Grupo</div>
          <select value={filtroGrupo} onChange={(e) => setFiltroGrupo(e.target.value)} className="px-2 py-1.5 rounded outline-none text-sm" style={{ ...SEL_BRANCO, maxWidth: 220 }}>
            <option value="">Todos</option>
            <option value="SEM">Sem grupo</option>
            {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome} ({g.clientes.length})</option>)}
          </select>
        </div>
        <button onClick={buscarKm} disabled={!!km?.pedido} title="Busca todos os clientes cadastrados no KM (o agente do PC da fábrica atende em até 1 minuto)"
          className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.panel, color: C.accent, border: `1px solid ${C.accent}`, opacity: km?.pedido ? 0.6 : 1 }}>
          {km?.pedido ? "Aguardando o KM…" : "Buscar do KM"}
        </button>
        <LoteReceitaBtn onFim={carregar} />
        <button onClick={() => setEditando({})} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}>
          <Plus size={16} /> Novo cliente
        </button>
      </div>
      {km && (km.ultima || km.pedido) && <div className="text-xs mb-2" style={{ color: C.sub }}>
        KM: {km.doKm} cliente(s) vindos do KM
        {km.ultima && <> · última busca {fmtQuando(km.ultima.em)}: {km.ultima.recebidos} lidos, {km.ultima.novos} novos, {km.ultima.atualizados} atualizados{km.ultima.erros?.length ? <span style={{ color: "#D64545" }}> · {km.ultima.erros.length} erro(s)</span> : null}</>}
        {km.pedido && <> · busca pedida às {fmtQuando(km.pedido.em)} — o agente do PC da fábrica atende em até 1 min (precisa estar ligado)</>}
      </div>}

      <div className="flex flex-wrap items-center gap-2 mb-2">
        <div className="text-xs flex-1" style={{ color: C.sub }}>{filtrados.length} de {clientes.length} cliente(s) · clique na linha para editar, no título para ordenar, no número de notas para ver o histórico · marque clientes para criar um grupo</div>
        {sel.length > 0 && <>
          <span className="text-xs font-semibold" style={{ color: C.text }}>{sel.length} selecionado(s)</span>
          <button onClick={() => setModalGrupo({ modo: "novo" })} className="ce-bt ce-bt-p px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}><Plus size={13} /> Criar grupo / juntar a um grupo</button>
          {clientes.some((c) => sel.includes(c.id) && c.grupoId) && <button onClick={() => tirarDoGrupo(sel)} className="px-3 py-1.5 rounded text-xs" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Tirar do grupo</button>}
          <button onClick={() => setSel([])} className="text-xs" style={{ color: C.sub }}>limpar</button>
        </>}
        {filtroGrupo && filtroGrupo !== "SEM" && <button onClick={() => setModalGrupo({ modo: "editar", grupo: grupos.find((g) => String(g.id) === filtroGrupo) })} className="ce-bt ce-bt-p px-3 py-1.5 rounded text-xs" style={{ border: `1px solid ${C.accent}`, color: C.accent }}>Editar grupo</button>}
      </div>
      <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs" style={{ background: C.panel2, color: C.sub }}>
            <tr>
              <th className="pl-3 pr-1 py-2 w-8 text-left"><input type="checkbox" style={{ accentColor: C.accent }} checked={filtrados.length > 0 && filtrados.every((c) => sel.includes(c.id))}
                onChange={(e) => setSel(e.target.checked ? [...new Set([...sel, ...filtrados.map((c) => c.id)])] : sel.filter((id) => !filtrados.some((c) => c.id === id)))} /></th>
              <ThO label="Razão social" k="razaoSocial" sort={sort} onSort={onSort} />
              <ThO label="Grupo" k="grupo" sort={sort} onSort={onSort} />
              <ThO label="Nome fantasia" k="nomeFantasia" sort={sort} onSort={onSort} />
              <ThO label="CNPJ" k="cnpj" sort={sort} onSort={onSort} />
              <ThO label="IE" k="inscricaoEstadual" sort={sort} onSort={onSort} />
              <ThO label="Cidade/UF" k="municipio" sort={sort} onSort={onSort} />
              <ThO label="Preposto" k="preposto" sort={sort} onSort={onSort} />
              <ThO label="Telefone(s)" k="telefones" sort={sort} onSort={onSort} />
              <ThO label="E-mail NF/Boletos" k="emailNf" sort={sort} onSort={onSort} />
              <ThO label="Notas" k="notas" sort={sort} onSort={onSort} dir="right" />
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={11} className="px-4 py-6 text-sm" style={{ color: C.sub }}>Carregando…</td></tr>
              : filtrados.length === 0 ? <tr><td colSpan={11} className="px-4 py-6 text-sm" style={{ color: C.sub }}>Nenhum cliente. Importe os XMLs acima.</td></tr>
              : filtrados.map((c) => (
              <tr key={c.id} onClick={() => setEditando(c)} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="pl-3 pr-1 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" style={{ accentColor: C.accent }} checked={sel.includes(c.id)} onChange={() => setSel((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]))} /></td>
                <td className="px-3 py-2 font-medium" style={{ minWidth: 200 }}>{c.razaoSocial || "—"}</td>
                <td className="px-3 py-2" style={{ maxWidth: 160 }}><div className="truncate" title={gNome(c.grupoId) || ""}>{c.grupoId ? <span className="text-[11px] px-1.5 py-0.5 rounded font-semibold" style={{ background: C.accentSoft, color: C.accent }}>{gNome(c.grupoId)}</span> : <span style={{ color: C.sub }}>—</span>}</div></td>
                <td className="px-3 py-2" style={{ color: c.nomeFantasia ? C.text : C.sub, minWidth: 140 }}>{c.nomeFantasia || "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums text-xs" style={{ color: C.sub }}>{fmtCnpj(c.cnpj)}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums text-xs" style={{ color: C.sub }}>{c.inscricaoEstadual || "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap text-xs" style={{ color: C.sub }}>{c.municipio ? `${c.municipio}${c.uf ? "/" + c.uf : ""}` : "—"}</td>
                <td className="px-3 py-2 text-xs" style={{ color: C.sub }}>{c.preposto || "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums text-xs" style={{ color: C.sub }}>{c.telefones || "—"}</td>
                <td className="px-3 py-2 text-xs" style={{ color: C.sub, maxWidth: 200 }}><div className="truncate" title={c.emailNf || ""}>{c.emailNf || "—"}</div></td>
                <td className="px-3 py-2 text-right"><button onClick={(e) => { e.stopPropagation(); setVerHist(c); }} title="Ver histórico de compras"
                  className="tabular-nums" style={{ color: "#001E41", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>{c._count?.notas ?? 0}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {verHist && <ClienteHistoricoModal cliente={verHist} master={master} money={money} onClose={() => setVerHist(null)} onChanged={carregar} />}
      {modalGrupo && <GrupoClientesModal modo={modalGrupo.modo} grupo={modalGrupo.grupo} grupos={grupos} selecionados={clientes.filter((c) => sel.includes(c.id))}
        onClose={() => setModalGrupo(null)} onSaved={() => { setModalGrupo(null); setSel([]); carregar(); lerGrupos(); }} />}
      {editando && <ClienteEditModal cliente={editando} onClose={() => setEditando(null)} onSaved={() => { setEditando(null); carregar(); }} />}
    </div>
  );
}

// v1606 — chave "portal próprio de antecipação" + juros % a.m. (cliente e grupo)
function PortalAntecipacaoCampo({ valor, onChange }) {
  const on = valor !== null && valor !== undefined;
  return (
    <div className="flex items-center gap-2 flex-wrap py-1">
      <span className="text-sm" style={{ color: C.text }}>Portal próprio de antecipação?</span>
      <button type="button" onClick={() => onChange(on ? null : "")} className="relative inline-flex items-center rounded-full" style={{ width: 38, height: 20, background: on ? C.accent : C.line }}>
        <span className="absolute rounded-full bg-white" style={{ width: 16, height: 16, left: on ? 20 : 2, transition: "left .15s" }} /></button>
      {on && <label className="flex items-center gap-1.5 text-xs" style={{ color: C.sub }}>juros no portal
        <input value={valor} onChange={(e) => onChange(e.target.value)} inputMode="decimal" placeholder="ex.: 2,57" className="px-2 py-1 rounded text-sm outline-none" style={{ width: 80, background: C.panel2, color: C.text, border: `1px solid ${String(valor).trim() ? C.line : "#D92D20"}` }} /> % a.m.</label>}
      {on && <span className="text-[11px]" style={{ color: C.sub }}>A FPP desse cliente usa esta taxa no op. título (no lugar de banco/factoring).</span>}
    </div>
  );
}

// v647 — criar grupo com os clientes marcados (nome e, se tiver, CNPJ) ou juntá-los a um grupo existente; editar/excluir grupo
function GrupoClientesModal({ modo, grupo, grupos, selecionados, onClose, onSaved }) {
  const [destino, setDestino] = useState(modo === "editar" ? String(grupo?.id || "") : "NOVO");
  const [nome, setNome] = useState(grupo?.nome || "");
  const [cnpj, setCnpj] = useState(grupo?.cnpj || "");
  const [portal, setPortal] = useState(grupo?.portalAntecipacaoTaxa == null ? null : String(grupo.portalAntecipacaoTaxa).replace(".", ","));   // v1606
  const [salv, setSalv] = useState(false);
  const [erro, setErro] = useState("");
  const req = async (method, body, q = "") => { const r = await fetch(`/api/clientes/grupos${q}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Erro."); return j; };
  const salvar = async () => {
    if (portal != null && !(parseFloat(String(portal).replace(",", ".")) > 0)) return setErro("Portal próprio de antecipação: informe os juros ao mês (ex.: 2,57).");   // v1606
    setSalv(true); setErro("");
    try {
      const ids = selecionados.map((c) => c.id);
      if (modo === "editar") await req("PUT", { id: grupo.id, nome, cnpj, portalAntecipacaoTaxa: portal });
      else if (destino === "NOVO") await req("POST", { nome, cnpj, portalAntecipacaoTaxa: portal, clienteIds: ids, quem: [lerSessao()?.nome, lerSessao()?.sobrenome].filter(Boolean).join(" ") });
      else await req("POST", { id: Number(destino), clienteIds: ids });
      onSaved();
    } catch (e) { setErro(e.message); }
    setSalv(false);
  };
  const excluir = async () => { if (!(await confirmar(`Excluir o grupo ${grupo.nome}? Os clientes continuam cadastrados, só saem do grupo.`))) return; await req("DELETE", null, `?id=${grupo.id}`); onSaved(); };
  const inpS = { background: C.panel2, color: C.text, border: `1px solid ${C.line}` };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.4)" }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-lg p-5" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3"><div className="font-semibold">{modo === "editar" ? "Editar grupo" : "Grupo de clientes"}</div><button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button></div>
        {modo !== "editar" && grupos.length > 0 && (
          <label className="block text-xs mb-3" style={{ color: C.sub }}>Destino
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className="w-full mt-1 px-2 py-1.5 rounded outline-none text-sm" style={inpS}>
              <option value="NOVO">Criar grupo novo</option>
              {grupos.map((g) => <option key={g.id} value={g.id}>Juntar a {g.nome} ({g.clientes.length})</option>)}
            </select>
          </label>
        )}
        {(modo === "editar" || destino === "NOVO") && <div className="grid grid-cols-3 gap-3 mb-3">
          <label className="col-span-2 text-xs" style={{ color: C.sub }}>Nome do grupo<input value={nome} onChange={(e) => setNome(e.target.value)} className="w-full mt-1 px-2 py-1.5 rounded outline-none text-sm uppercase" style={inpS} autoFocus /></label>
          <label className="text-xs" style={{ color: C.sub }}>CNPJ (opcional)<input value={cnpj} onChange={(e) => setCnpj(e.target.value)} className="w-full mt-1 px-2 py-1.5 rounded outline-none text-sm" style={inpS} /></label>
        </div>}
        {(modo === "editar" || destino === "NOVO") && <div className="mb-3"><PortalAntecipacaoCampo valor={portal} onChange={setPortal} /></div>}   {/* v1606 */}
        <div className="text-xs mb-1" style={{ color: C.sub }}>{modo === "editar" ? "Clientes do grupo" : "Clientes marcados"}</div>
        <div className="rounded-lg mb-3 max-h-48 overflow-y-auto text-sm" style={{ border: `1px solid ${C.line}` }}>
          {(modo === "editar" ? grupo?.clientes || [] : selecionados).map((c) => <div key={c.id} className="px-3 py-1.5" style={{ borderBottom: `1px solid ${C.line}` }}>{c.razaoSocial || c.nomeFantasia} <span style={{ color: C.sub }}>· {fmtCnpj(c.cnpj)}</span></div>)}
        </div>
        {modo === "editar" && <div className="text-[11px] mb-3" style={{ color: C.sub }}>Para incluir mais clientes, marque-os na lista e use "Criar grupo / juntar a um grupo". Para tirar, marque e use "Tirar do grupo".</div>}
        {erro && <div className="text-xs mb-2" style={{ color: "#D64545" }}>{erro}</div>}
        <div className="flex items-center gap-2">
          {modo === "editar" && <button onClick={excluir} className="text-xs" style={{ color: "#D64545" }}>Excluir grupo</button>}
          <span className="flex-1" />
          <button onClick={onClose} className="px-3 py-1.5 rounded text-sm" style={{ color: C.sub }}>Cancelar</button>
          <button onClick={salvar} disabled={salv} className="ce-bt ce-bt-p px-4 py-1.5 rounded text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: salv ? 0.6 : 1 }}>{salv ? "Salvando…" : "Salvar"}</button>
        </div>
      </div>
    </div>
  );
}

function ClienteHistoricoModal({ cliente, master, money, onClose, onChanged }) {
  const [notas, setNotas] = useState(null);
  const recarregar = () => fetch(`/api/clientes/${cliente.id}/notas?u=${sessaoId() || ""}`).then((r) => r.json()).then((d) => setNotas(Array.isArray(d) ? d : [])).catch(() => setNotas([]));
  useEffect(() => { recarregar(); }, [cliente.id]);
  const excluir = async (n) => {
    if (!(await confirmar(`Excluir a nota NF ${n.numero || ""} deste cliente?`))) return;
    const r = await fetch(`/api/cliente-notas/${n.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId() }) });
    if (r.ok) { recarregar(); onChanged && onChanged(); }
  };
  const data = (v) => { if (!v) return "—"; const d = new Date(v); return isNaN(d) ? "—" : d.toLocaleDateString("pt-BR"); };
  const total = notas && master ? notas.reduce((s, n) => s + (n.valorTotal || 0), 0) : 0;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 50 }} className="flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden"
        style={{ maxWidth: 820, maxHeight: "90vh", overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div className="px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="flex items-center justify-between">
            <div className="font-semibold">{cliente.razaoSocial || cliente.nomeFantasia}</div>
            <button onClick={onClose} style={{ color: C.sub }} className="text-lg leading-none">×</button>
          </div>
          <div className="text-xs mt-0.5" style={{ color: C.sub }}>
            {fmtCnpj(cliente.cnpj)}{cliente.municipio ? ` · ${cliente.municipio}${cliente.uf ? "/" + cliente.uf : ""}` : ""}
            {master && notas ? <> · Total comprado: <b style={{ color: C.accent }}>{money(total)}</b></> : null}
          </div>
        </div>
        <div className="p-5">
          <div className="font-semibold text-sm mb-2">Histórico de compras</div>
          {notas === null ? <div style={{ color: C.sub }}>Carregando…</div> : notas.length === 0 ? (
            <div className="text-sm" style={{ color: C.sub }}>Sem compras registradas.</div>
          ) : (
            <div style={{ border: `1px solid ${C.line}` }} className="rounded-lg overflow-x-auto">   {/* v994 — tabela */}
              <table className="w-full text-sm">
                <thead className="text-xs" style={{ color: C.sub, background: C.panel2 }}><tr>
                  <th className="px-3 py-2 text-left font-semibold">Pedido de venda</th><th className="px-3 py-2 text-left font-semibold">Nota</th>
                  <th className="px-3 py-2 text-left font-semibold">Data</th><th className="px-3 py-2 text-right font-semibold">Valor</th><th className="px-3 py-2" />
                </tr></thead>
                <tbody>{notas.map((n) => (
                  <tr key={n.id} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="px-3 py-2">{n.pedidoVenda || "—"}</td>
                    <td className="px-3 py-2 tabular-nums" style={{ color: C.sub }}>NF {n.numero || "—"}</td>
                    <td className="px-3 py-2 tabular-nums" style={{ color: C.sub }}>{data(n.dataEmissao)}</td>
                    <td className="px-3 py-2 text-right tabular-nums" style={{ color: master ? C.text : C.sub }}>{master ? (n.valorTotal != null ? money(n.valorTotal) : "—") : "•••••"}</td>
                    <td className="px-3 py-2 text-right">{!n.auto && podeImportar(lerSessao()) && <button onClick={() => excluir(n)} title="Excluir esta nota" style={{ color: "#C77" }}><Trash2 size={15} /></button>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
        <div className="flex justify-end px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

// v1267 — contribuinte do ICMS: consulta a SEFAZ da UF do cliente (certificado da Meridian) ou o SINTEGRA; decide IE, CFOP e DIFAL na NF-e
function SituacaoIcms({ cliente, cnpj, uf, onIe }) {
  const ini = cliente?.contribuinteIcms == null ? null : { contribuinte: cliente.contribuinteIcms, situacao: cliente.ieSituacao, fonte: cliente.ieFonte, em: cliente.ieConsultaEm };
  const [r, setR] = useState(ini), [busy, setBusy] = useState(false);
  const consultar = async () => {
    setBusy(true);
    const x = await fetch(`/api/tributario?u=${(() => { try { return JSON.parse(localStorage.getItem("ce_user") || "null")?.id || ""; } catch { return ""; } })()}&acao=situacaoIcms&cnpj=${String(cnpj || "").replace(/\D/g, "")}&uf=${uf || ""}&forcar=1${cliente?.id ? `&clienteId=${cliente.id}` : ""}`).then((y) => y.json()).catch((e) => ({ error: e.message }));
    setBusy(false); setR(x);
    if (x.contribuinte && x.ie) onIe(x.ie);
  };
  return (
    <div className="col-span-2 flex items-center gap-2 text-xs rounded-md px-3 py-2" style={{ background: C.panel2 }}>
      <span className="font-semibold" style={{ color: C.sub }}>ICMS:</span>
      {r?.error ? <span style={{ color: C.red }}>{r.error}</span>
        : r ? <span><b style={{ color: r.contribuinte ? C.green : C.accent }}>{r.contribuinte ? "contribuinte" : "NÃO contribuinte"}</b>{r.situacao ? ` · ${r.situacao}` : ""}{r.fonte ? ` · ${r.fonte}` : ""}{r.em ? ` · ${new Date(r.em).toLocaleDateString("pt-BR")}` : ""}{!r.contribuinte ? " · venda para fora de MG sai com DIFAL" : ""}</span>
        : <span style={{ color: C.sub }}>não consultado</span>}
      <button type="button" onClick={consultar} disabled={busy || String(cnpj || "").replace(/\D/g, "").length < 14 || !uf} className="ml-auto px-2 py-1 rounded font-semibold" style={{ border: `1px solid ${C.line}`, color: "#001E41", opacity: busy ? 0.6 : 1 }}>{busy ? "consultando…" : "Consultar SEFAZ"}</button>
    </div>
  );
}
// v1283 — e-mails para NF e cobrança: vários (+), cada um conferido na hora (formato e domínio que recebe e-mail)
function EmailsNfCampo({ valor, onChange, onValido }) {
  const [l, setL] = useState(() => { const x = String(valor || "").split(/[;,\s]+/).map((e) => e.trim()).filter(Boolean); return x.length ? x : [""]; });
  const [st, setSt] = useState({});   // e-mail → "ok" | "checando" | mensagem de erro
  const publicar = (nl) => { setL(nl); onChange(nl.map((e) => e.trim().toLowerCase()).filter(Boolean).join("; ")); };
  useEffect(() => { onValido?.(!l.some((e) => e.trim() && st[e.trim().toLowerCase()] && !["ok", "checando"].includes(st[e.trim().toLowerCase()]))); }, [l, st]);
  const checar = async (e) => {
    const k = e.trim().toLowerCase(); if (!k) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k)) return setSt((s) => ({ ...s, [k]: "formato inválido" }));
    setSt((s) => ({ ...s, [k]: "checando" }));
    const r = await fetch("/api/clientes/emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emails: [k] }) }).then((x) => x.json()).catch(() => null);
    setSt((s) => ({ ...s, [k]: !r ? "ok" : r.ok ? "ok" : (r.erros?.[0] || "inválido").replace(/^[^:]+:\s*/, "") }));
  };
  useEffect(() => { l.forEach((e) => { if (e.trim()) checar(e); }); }, []);   // confere os que já estavam no cadastro
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>E-mails p/ NFs e cobrança <span className="font-normal">· recebem a NF (PDF e XML) assim que é emitida</span></div>
      <div className="space-y-1.5">
        {l.map((e, i) => { const k = e.trim().toLowerCase(), s = st[k], ruim = k && s && !["ok", "checando"].includes(s);
          return (<div key={i}>
            <div className="flex items-center gap-1.5">
              <input type="email" value={e} placeholder="nome@empresa.com.br" onChange={(ev) => publicar(l.map((x, j) => (j === i ? ev.target.value : x)))} onBlur={() => checar(e)}
                className="flex-1 px-3 py-2 rounded-lg text-sm outline-none" style={{ background: "#fff", border: `1px solid ${ruim ? "#D92D20" : s === "ok" ? C.green : C.line}`, color: C.text }} />
              {i === l.length - 1 && <button type="button" onClick={() => publicar([...l, ""])} title="Adicionar outro e-mail" className="ce-bt w-8 h-8 rounded-lg flex items-center justify-center font-bold" style={{ border: `1px solid ${C.accent}`, color: C.accent }}><Plus size={15} /></button>}
              {l.length > 1 && <button type="button" onClick={() => publicar(l.filter((_, j) => j !== i))} title="Remover" className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ color: C.sub }}><X size={15} /></button>}
            </div>
            {k && s && s !== "ok" && <div className="text-[11px] mt-0.5" style={{ color: s === "checando" ? C.sub : "#D92D20" }}>{s === "checando" ? "conferindo…" : `E-mail inválido: ${s}`}</div>}
          </div>); })}
      </div>
    </div>
  );
}
// v1330 — completa todos os cadastros de clientes pela Receita (só campos vazios), em segundo plano, com progresso
function LoteReceitaBtn({ onFim }) {
  const [st, setSt] = useState(null);
  const uid = (() => { try { return JSON.parse(localStorage.getItem("ce_user") || "null")?.id; } catch { return null; } })();
  const ler = () => fetch(`/api/tributario?u=${uid}&acao=loteReceita`).then((r) => r.json()).then((j) => { setSt(j.status || null); return j.status; }).catch(() => null);
  useEffect(() => { ler(); }, []);
  const rodando = st && !st.fim;
  useEffect(() => { if (!rodando) return; const t = setInterval(async () => { const s = await ler(); if (s?.fim) { clearInterval(t); onFim && onFim(); } }, 4000); return () => clearInterval(t); }, [rodando]);
  const iniciar = async () => {
    if (!(await confirmar("Buscar na Receita pelo CNPJ todos os clientes com endereço incompleto e preencher o que está vazio?\n\nNada que já está preenchido é alterado. Roda em segundo plano (cerca de 1,5 s por cliente); pode continuar usando o sistema."))) return;
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: uid, acao: "loteReceita" }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    if (r.error) return alerta(r.error);
    setSt(r.status);
  };
  return (
    <div className="flex items-center gap-2">
      <button onClick={iniciar} disabled={rodando} title="Busca na Receita pelo CNPJ e completa endereço, CEP, IE e e-mail que estão vazios"
        className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.panel, color: C.navy, border: `1px solid ${C.navy}`, opacity: rodando ? 0.6 : 1 }}>
        {rodando ? `Receita: ${st.feitos}/${st.total}…` : "Completar cadastros pela Receita"}
      </button>
      {st?.fim && <span className="text-xs" style={{ color: C.sub }} title={(st.erros || []).join("\n")}>última: {st.atualizados} atualizado(s) de {st.total}{st.erros?.length ? ` · ${st.erros.length} sem consulta` : ""}</span>}
    </div>
  );
}
// v1319 — fechamento mensal do cliente: período (dia x do mês anterior ao dia y do mês), dia de envio, condição e forma de pagamento
const FORMAS_FECH = [["BOLETO_BRADESCO", "Boleto Bradesco"], ["PIX", "PIX"], ["TRANSFERENCIA", "Transferência"], ["CARTAO_CREDITO", "Cartão de crédito"], ["CARTAO_DEBITO", "Cartão de débito"], ["DINHEIRO", "Dinheiro"], ["OUTRO", "Outro"]];
function FechamentoCampo({ v, onChange }) {
  const fe = v || { ativo: false };
  const up = (patch) => onChange({ ...fe, ...patch });
  const upPag = (patch) => onChange({ ...fe, pagamento: { ...(fe.pagamento || {}), ...patch } });
  const inp = { background: C.panel2, color: C.text, border: `1px solid ${C.line}` };
  const dia = (k, w = 56) => <input type="number" min="1" max="31" value={fe[k] ?? ""} onChange={(e) => up({ [k]: e.target.value === "" ? "" : Math.max(1, Math.min(31, Number(e.target.value))) })} className="px-2 py-1 rounded outline-none text-sm" style={{ ...inp, width: w }} />;
  return (
    <div className="rounded p-3" style={{ border: `1px solid ${C.line}` }}>
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input type="checkbox" checked={!!fe.ativo} onChange={(e) => onChange(e.target.checked ? { diaIni: 25, diaFim: 24, diaEnvio: 25, pagamento: { dias: "30", tipo: "CORRIDOS", forma: "BOLETO_BRADESCO" }, ...fe, ativo: true } : { ...fe, ativo: false })} />
        <b>Fechamento mensal</b><span className="text-xs" style={{ color: C.sub }}>pedidos lançados com a condição "Fechamento" são faturados e cobrados uma vez por mês</span>
      </label>
      {fe.ativo && (
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ color: C.sub }}>Período: do dia</span>{dia("diaIni")}<span style={{ color: C.sub }}>do mês anterior até o dia</span>{dia("diaFim")}<span style={{ color: C.sub }}>do mês</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ color: C.sub }}>Envio do fechamento ao cliente: dia</span>{dia("diaEnvio")}
            {Number(fe.diaEnvio) && Number(fe.diaFim) && Number(fe.diaEnvio) <= Number(fe.diaFim) ? <span className="text-xs" style={{ color: C.sub }}>(do mês seguinte ao fim do período)</span> : null}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ color: C.sub }}>Condição de pagamento</span>
            <input value={fe.pagamento?.dias ?? ""} onChange={(e) => upPag({ dias: e.target.value.replace(/[^0-9/ ]/g, "") })} placeholder="30 ou 30/60" className="px-2 py-1 rounded outline-none text-sm" style={{ ...inp, width: 110 }} />
            <select value={fe.pagamento?.tipo || "CORRIDOS"} onChange={(e) => upPag({ tipo: e.target.value })} className="px-2 py-1 rounded outline-none text-sm" style={inp}><option value="CORRIDOS">dias corridos</option><option value="UTEIS">dias úteis</option></select>
            <span style={{ color: C.sub }}>do fechamento · forma</span>
            <select value={fe.pagamento?.forma || ""} onChange={(e) => upPag({ forma: e.target.value || null })} className="px-2 py-1 rounded outline-none text-sm" style={inp}>
              <option value="">— escolha —</option>{FORMAS_FECH.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ color: C.sub }}>Portal no sistema de produção Nort (DTF)</span>
            <input value={fe.portalNort ?? ""} onChange={(e) => up({ portalNort: e.target.value.trim().toLowerCase() })} placeholder="ex.: flip (vazio = sem DTF)" className="px-2 py-1 rounded outline-none text-sm" style={{ ...inp, width: 200 }} />
          </div>
        </div>
      )}
    </div>
  );
}
function ClienteEditModal({ cliente, onClose, onSaved }) {
  const novo = !cliente.id;
  const v = (x) => (x == null ? "" : String(x));
  const [f, setF] = useState({
    razaoSocial: v(cliente.razaoSocial), nomeFantasia: v(cliente.nomeFantasia),
    cnpj: v(cliente.cnpj), inscricaoEstadual: v(cliente.inscricaoEstadual), inscricaoMunicipal: v(cliente.inscricaoMunicipal),
    logradouro: v(cliente.logradouro), numero: v(cliente.numero), complemento: v(cliente.complemento),
    bairro: v(cliente.bairro), municipio: v(cliente.municipio), uf: v(cliente.uf), cep: v(cliente.cep),
    preposto: v(cliente.preposto), telefones: v(cliente.telefones), emailNf: v(cliente.emailNf), obs: v(cliente.obs),
    aceitaAntecipacao: cliente.aceitaAntecipacao === true || cliente.aceitaAntecipacao === false ? cliente.aceitaAntecipacao : null,   // v1147 · v1149
    vendedor: v(cliente.vendedor),   // v1148
    portalAntecipacaoTaxa: cliente.portalAntecipacaoTaxa == null ? null : String(cliente.portalAntecipacaoTaxa).replace(".", ","),   // v1606
    fechamento: cliente.fechamento && typeof cliente.fechamento === "object" ? cliente.fechamento : null,   // v1319
  });
  const set = (k, val) => setF((s) => ({ ...s, [k]: val }));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const [emailsOk, setEmailsOk] = useState(true);   // v1283
  const salvar = async () => {
    setErro("");
    if (!String(f.cnpj || "").replace(/\D/g, "") && !String(f.razaoSocial || "").trim()) return setErro("Informe a razão social ou o CNPJ.");   // v1674 — CNPJ não é obrigatório
    if (!emailsOk) return setErro("Corrija o e-mail marcado em vermelho antes de salvar.");
    if (f.portalAntecipacaoTaxa != null && !(parseFloat(String(f.portalAntecipacaoTaxa).replace(",", ".")) > 0)) return setErro("Portal próprio de antecipação: informe os juros ao mês (ex.: 2,57).");   // v1606
    if (f.fechamento?.ativo) {   // v1319
      const fe = f.fechamento, okD = (x) => Number(x) >= 1 && Number(x) <= 31;
      if (!okD(fe.diaIni) || !okD(fe.diaFim)) return setErro("Fechamento: informe o período (dia de abertura e dia de fechamento).");
      if (!okD(fe.diaEnvio)) return setErro("Fechamento: informe o dia de envio ao cliente.");
      if (!String(fe.pagamento?.dias || "").trim()) return setErro("Fechamento: informe a condição de pagamento (ex.: 30 ou 30/60).");
      if (!fe.pagamento?.forma) return setErro("Fechamento: escolha a forma de pagamento.");
    }
    setSalvando(true);
    const url = novo ? "/api/clientes" : `/api/clientes/${cliente.id}`;
    const r = await fetch(url, { method: novo ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    setSalvando(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); return setErro(e.error || "Erro ao salvar."); }
    if (f.__propagar) {   // v1328 — "Atualizar cadastro": leva nome, IE e endereço também aos pedidos em aberto do cliente
      const uid = (() => { try { return JSON.parse(localStorage.getItem("ce_user") || "null")?.id; } catch { return null; } })();
      const x = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: uid, acao: "atualizarCadastro",
        dest: { cnpj: f.cnpj, nome: f.razaoSocial, ie: f.inscricaoEstadual, logradouro: f.logradouro, numero: f.numero, complemento: f.complemento, bairro: f.bairro, municipio: f.municipio, uf: f.uf, cep: f.cep, email: f.emailNf } }) }).then((y) => y.json()).catch((e) => ({ error: e.message }));
      if (x.error) await alerta(`Cadastro salvo, mas os pedidos não foram atualizados: ${x.error}`);
    }
    onSaved();
  };
  // v1328 — busca na Receita pelo CNPJ e preenche o que está vazio na tela (o usuário confere e salva)
  const [buscando, setBuscando] = useState(false);
  const buscarCnpj = async () => {
    const doc = String(f.cnpj || "").replace(/\D/g, "");
    if (doc.length < 12) return setErro("Informe o CNPJ.");
    const uid = (() => { try { return JSON.parse(localStorage.getItem("ce_user") || "null")?.id; } catch { return null; } })();
    setErro(""); setBuscando(true);
    const r = await fetch(`/api/tributario?u=${uid}&acao=consultaCnpj&cnpj=${doc}`).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setBuscando(false);
    if (r.error) return setErro(r.error);
    const x = r.dados || {};
    const mapa = { razaoSocial: x.nome, nomeFantasia: x.fantasia, inscricaoEstadual: x.ie, logradouro: x.logradouro, numero: x.numero, complemento: x.complemento, bairro: x.bairro, municipio: x.municipio, uf: x.uf, cep: x.cep, emailNf: x.email };
    const vaz = (v) => v == null || String(v).trim() === "";
    const novos = Object.fromEntries(Object.entries(mapa).filter(([k, v]) => !vaz(v) && vaz(f[k])));
    setF((s) => ({ ...s, ...Object.fromEntries(Object.entries(novos).map(([k, v]) => [k, String(v)])) }));
    alerta(Object.keys(novos).length ? `Preenchido pela ${x.fonte || "Receita"}: ${Object.keys(novos).length} campo(s). Confira e clique em Salvar ou Atualizar cadastro.` : `A ${x.fonte || "Receita"} não trouxe nada novo: os campos já estão preenchidos.`);
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 50 }} className="flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden"
        style={{ maxWidth: 760, maxHeight: "90vh", overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="font-semibold">{novo ? "Novo cliente" : (f.razaoSocial || "Editar cliente")}</div>
          <button onClick={onClose} style={{ color: C.sub }} className="text-lg leading-none">×</button>
        </div>
        <div className="p-5 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <In label="Razão social" value={f.razaoSocial} onChange={(e) => set("razaoSocial", e.target.value)} />
            <In label="Nome fantasia" value={f.nomeFantasia} onChange={(e) => set("nomeFantasia", e.target.value)} />
            <In label="CNPJ" value={f.cnpj} onChange={(e) => set("cnpj", e.target.value)} placeholder="00.000.000/0000-00" />
            <In label="Inscrição estadual" value={f.inscricaoEstadual} onChange={(e) => set("inscricaoEstadual", e.target.value)} />
            <In label="Inscrição municipal (opcional)" value={f.inscricaoMunicipal} onChange={(e) => set("inscricaoMunicipal", e.target.value)} />
            <SituacaoIcms cliente={cliente} cnpj={f.cnpj} uf={f.uf} onIe={(ie) => set("inscricaoEstadual", ie)} />
          </div>
          {/* v1328 — os mesmos botões da tela da NF: buscar pelo CNPJ (Receita) e atualizar o cadastro (também nos pedidos em aberto) */}
          <div className="flex gap-2">
            <button type="button" onClick={buscarCnpj} disabled={buscando} title="Busca na Receita pelo CNPJ e preenche os campos vazios"
              className="ce-bt flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg" style={{ color: C.accent, background: "#fff", border: `1px solid ${C.accent}`, opacity: buscando ? 0.6 : 1 }}>{buscando ? "Buscando…" : "Buscar pelo CNPJ"}</button>
            {!novo && <button type="button" onClick={() => { f.__propagar = true; salvar().finally(() => { delete f.__propagar; }); }} disabled={salvando} title="Salva o cadastro e leva nome, IE e endereço aos pedidos em aberto deste cliente"
              className="ce-bt flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg" style={{ color: C.navy, background: "#fff", border: `1px solid ${C.navy}`, opacity: salvando ? 0.6 : 1 }}>Atualizar cadastro</button>}
          </div>

          <div className="text-xs font-semibold pt-1" style={{ color: C.sub }}>ENDEREÇO COMPLETO</div>
          <div className="grid grid-cols-6 gap-3">
            <div className="col-span-4"><In label="Logradouro" value={f.logradouro} onChange={(e) => set("logradouro", e.target.value)} /></div>
            <div className="col-span-1"><In label="Número" value={f.numero} onChange={(e) => set("numero", e.target.value)} /></div>
            <div className="col-span-1"><In label="CEP" value={f.cep} onChange={(e) => set("cep", e.target.value)} /></div>
            <div className="col-span-2"><In label="Complemento" value={f.complemento} onChange={(e) => set("complemento", e.target.value)} /></div>
            <div className="col-span-2"><In label="Bairro" value={f.bairro} onChange={(e) => set("bairro", e.target.value)} /></div>
            <div className="col-span-1"><In label="Município" value={f.municipio} onChange={(e) => set("municipio", e.target.value)} /></div>
            <div className="col-span-1"><In label="UF" value={f.uf} onChange={(e) => set("uf", e.target.value)} /></div>
          </div>

          <div className="text-xs font-semibold pt-1" style={{ color: C.sub }}>CONTATO</div>
          <div className="grid grid-cols-2 gap-3">
            <In label="Preposto (contato)" value={f.preposto} onChange={(e) => set("preposto", e.target.value)} />
            <In label="Telefone(s)" value={f.telefones} onChange={(e) => set("telefones", e.target.value)} placeholder="Separe vários por ;" />
            <div className="col-span-2"><EmailsNfCampo valor={f.emailNf} onChange={(x) => set("emailNf", x)} onValido={setEmailsOk} /></div>
          </div>
          {/* v1148 — vendedor que atende o cliente */}
          <div>
            <div className="text-xs mb-1" style={{ color: C.sub }}>Vendedor que atende</div>
            <div className="flex gap-1 flex-wrap">
              {["IGOR", "PEDRO", "MAYCON", "GERSON"].map((n) => (
                <button key={n} type="button" onClick={() => set("vendedor", f.vendedor === n ? "" : n)} className="px-3 py-1.5 rounded text-sm font-semibold"
                  style={f.vendedor === n ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: C.panel2, color: C.sub, border: `1px solid ${C.line}` }}>{n.charAt(0) + n.slice(1).toLowerCase()}</button>
              ))}
            </div>
          </div>
          <FechamentoCampo v={f.fechamento} onChange={(x) => set("fechamento", x)} />
          {/* v1147 — aceita antecipação de recebíveis */}
          {/* v1149 — obrigatório marcar Sim ou Não */}
          <div className="flex items-center gap-2 flex-wrap py-1">
            <span className="text-sm" style={{ color: C.text }}>Aceita antecipação de recebíveis?</span>
            {[[true, "Sim"], [false, "Não"]].map(([v, t]) => (
              <button key={t} type="button" onClick={() => set("aceitaAntecipacao", v)} className="px-3 py-1 rounded text-sm font-semibold"
                style={f.aceitaAntecipacao === v ? { background: v ? C.green || "#12A150" : C.red || "#D92D20", color: "#fff", border: "1px solid transparent" } : { background: C.panel2, color: C.sub, border: `1px solid ${C.line}` }}>{t}</button>
            ))}
            {f.aceitaAntecipacao == null && <span className="text-xs font-semibold" style={{ color: "#D92D20" }}>obrigatório: marque sim ou não</span>}
          </div>
          <PortalAntecipacaoCampo valor={f.portalAntecipacaoTaxa} onChange={(x) => set("portalAntecipacaoTaxa", x)} />   {/* v1606 */}

          <div>
            <div className="text-xs mb-1" style={{ color: C.sub }}>Observações</div>
            <textarea value={f.obs} onChange={(e) => set("obs", e.target.value)} rows={3}
              className="w-full px-3 py-2 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
          </div>

          {erro && <div className="text-xs" style={{ color: "#D64545" }}>{erro}</div>}
        </div>
        <div className="flex justify-between items-center gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <div>
            {!novo && (
              <button onClick={async () => {
                if (!(await confirmar(`Excluir o cliente "${f.razaoSocial || cliente.nomeFantasia || cliente.cnpj}" e todo o seu histórico? Esta ação não pode ser desfeita.`))) return;
                const r = await fetch(`/api/clientes/${cliente.id}`, { method: "DELETE" });
                if (r.ok) onSaved(); else setErro("Não foi possível excluir.");
              }} className="px-3 py-2 rounded flex items-center gap-1 text-sm" style={{ color: "#D64545", border: `1px solid #F1C7C7` }}>
                <Trash2 size={15} /> Excluir cliente
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FornecedoresBancoPane({ master, money, perfil }) {
  const [forns, setForns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroUf, setFiltroUf] = useState("");
  const [sort, setSort] = useState({ key: "nome", dir: "asc" });
  const [verMov, setVerMov] = useState(null);
  const [editando, setEditando] = useState(null);
  const [arrastando, setArrastando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [prog, setProg] = useState("");
  const [msg, setMsg] = useState(null);
  const [verDupF, setVerDupF] = useState(false);

  const norm = (s) => (s == null ? "" : String(s)).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const carregar = async () => {
    setLoading(true);
    try { const f = await fetch("/api/fornecedores").then((r) => r.json()); setForns(Array.isArray(f) ? f : []); } catch {}
    setLoading(false);
  };
  useEffect(() => { carregar(); }, []);

  const onSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  const ufs = [...new Set(forns.map((f) => f.uf).filter(Boolean))].sort();

  const filtrados = (() => {
    const tokens = norm(busca).trim().split(/\s+/).filter(Boolean);
    let l = forns.filter((f) => {
      if (filtroUf && f.uf !== filtroUf) return false;
      if (!tokens.length) return true;
      const cnpjTxt = (f.cnpjs || []).map((c) => c.cnpj).join(" ");
      const hay = norm([f.nome, f.razaoSocial, f.nomeFantasia, cnpjTxt, f.municipio, f.uf, f.preposto, f.telefones, f.emailNf].filter(Boolean).join(" "));
      return tokens.every((t) => hay.includes(t));
    });
    const getv = sort.key === "compras" ? (f) => f._count?.nfs ?? 0 : sort.key === "cnpj" ? (f) => f.cnpjs?.[0]?.cnpj : sort.key === "telefones" ? (f) => f.telefones || f.telefone : (f) => f[sort.key];
    return ordenar(l, getv, sort.dir, sort.key === "compras" ? "num" : "texto");
  })();

  const readText = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(fr.result); fr.readAsText(file); });
  const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(file); });

  const importar = async (files) => {
    const arr = Array.from(files || []).filter(Boolean);
    const xmls = arr.filter((f) => /\.xml$/i.test(f.name));
    const pdfs = arr.filter((f) => /\.pdf$/i.test(f.name));
    if (!xmls.length) { setMsg({ tipo: "erro", texto: "Solte os XMLs das notas de compra." }); return; }
    setMsg(null); setEnviando(true);
    let novas = 0, existentes = 0, artigos = 0, recusadas = 0, erros = 0, primeiroErro = "";
    try {
      for (let i = 0; i < xmls.length; i++) {
        setProg(`Importando ${i + 1}/${xmls.length}…`);
        const x = xmls[i];
        const base = x.name.replace(/\.xml$/i, "");
        const pdf = pdfs.find((p) => p.name.replace(/\.pdf$/i, "") === base);
        const payload = { tipo: "xml", conteudo: await readText(x), pdfBase64: pdf ? await readB64(pdf) : null, perfil, usuarioId: sessaoId() };
        const r = await fetch("/api/nf/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        let d = {};
        try { const t = await r.text(); d = t ? JSON.parse(t) : {}; } catch { d = { error: `Resposta inválida (HTTP ${r.status})` }; }
        if (!r.ok) { if (/venda|recusad|não era|nao era/i.test(d.error || "")) recusadas++; else { erros++; if (!primeiroErro) primeiroErro = `${x.name}: ${d.error || "HTTP " + r.status}`; } }
        else { if (d.jaExistia) existentes++; else novas++; artigos += d.artigosCriados || 0; }
      }
      const partes = [`${novas} nota(s) nova(s)`];
      if (existentes) partes.push(`${existentes} já existentes`);
      if (artigos) partes.push(`${artigos} artigo(s) criado(s)`);
      if (recusadas) partes.push(`${recusadas} não eram compra`);
      if (erros) partes.push(`${erros} com erro`);
      setMsg({ tipo: erros ? "erro" : "ok", texto: partes.join(" · ") + "." + (primeiroErro ? ` 1º erro → ${primeiroErro}` : "") });
      carregar();
    } catch (e) { setMsg({ tipo: "erro", texto: e.message }); }
    setEnviando(false); setProg("");
  };

  return (
    <div>
      {podeImportar(lerSessao(), "nfEntrada") && <div
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); importar(e.dataTransfer.files); }}
        className="rounded-lg p-5 mb-5 text-center"
        style={{ background: arrastando ? C.accentSoft : C.panel, border: `1.5px dashed ${arrastando ? C.accent : C.line}` }}>
        <div className="text-sm mb-2" style={{ color: C.sub }}>
          Arraste os <b>XMLs das notas de compra</b> (PDF opcional) aqui, ou selecione. Entra aqui, reflete em Artigos, Estoque e Notas Fiscais.
        </div>
        <label className="ce-bt ce-bt-p inline-block px-4 py-2 rounded font-semibold cursor-pointer" style={{ background: C.accent, color: "#fff" }}>
          {enviando ? (prog || "Importando…") : "Selecionar arquivos"}
          <input type="file" multiple accept=".xml,.pdf" className="hidden" onChange={(e) => importar(e.target.files)} disabled={enviando} />
        </label>
        {msg && <div className="text-xs mt-3" style={{ color: msg.tipo === "ok" ? C.green : "#D64545" }}>{msg.texto}</div>}
      </div>}

      <div className="flex flex-wrap gap-3 items-end mb-4">
        <BuscaLista value={busca} onChange={setBusca} placeholder="Nome, razão social, CNPJ, cidade…" />
        <div>
          <div className="text-xs mb-1" style={{ color: C.sub }}>UF</div>
          <select value={filtroUf} onChange={(e) => setFiltroUf(e.target.value)} className="px-2 py-1.5 rounded outline-none text-sm" style={SEL_BRANCO}>
            <option value="">Todas</option>
            {ufs.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
        {(() => { const g = gruposFornecedores(forns); return g.length > 0 ? (
          <button onClick={() => setVerDupF(true)} className="ce-bt ce-bt-p px-3 py-2 rounded font-medium flex items-center gap-1 text-sm" style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}` }}><AlertTriangle size={15} /> Mesclar fornecedores ({g.length})</button>
        ) : null; })()}
        <button onClick={() => setEditando({})} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}>
          <Plus size={16} /> Novo fornecedor
        </button>
      </div>
      {verDupF && <FornecedoresDuplicadosModal fornecedores={forns} onClose={() => setVerDupF(false)} onSaved={carregar} />}

      <div className="text-xs mb-2" style={{ color: C.sub }}>{filtrados.length} de {forns.length} fornecedor(es) · clique na linha para editar, no título para ordenar, no número de compras para ver o histórico</div>
      <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs" style={{ background: C.panel2, color: C.sub }}>
            <tr>
              <ThO label="Fornecedor (nome comercial)" k="nome" sort={sort} onSort={onSort} />
              <ThO label="Razão social" k="razaoSocial" sort={sort} onSort={onSort} />
              <ThO label="CNPJ" k="cnpj" sort={sort} onSort={onSort} />
              <ThO label="IE" k="inscricaoEstadual" sort={sort} onSort={onSort} />
              <ThO label="Cidade/UF" k="municipio" sort={sort} onSort={onSort} />
              <ThO label="Telefone(s)" k="telefones" sort={sort} onSort={onSort} />
              <ThO label="Compras" k="compras" sort={sort} onSort={onSort} dir="right" />
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={7} className="px-4 py-6 text-sm" style={{ color: C.sub }}>Carregando…</td></tr>
              : filtrados.length === 0 ? <tr><td colSpan={7} className="px-4 py-6 text-sm" style={{ color: C.sub }}>Nenhum fornecedor. Importe XMLs de compra acima.</td></tr>
              : filtrados.map((f) => (
              <tr key={f.id} onClick={() => setEditando(f)} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="px-3 py-2 font-medium" style={{ color: f.nome ? C.text : C.accent, minWidth: 180 }}>{f.nome || "⚠ definir nome"}</td>
                <td className="px-3 py-2 text-xs" style={{ color: C.sub, minWidth: 180 }}>{f.razaoSocial || "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums text-xs" style={{ color: C.sub }}>{f.cnpjs?.[0] ? fmtCnpj(f.cnpjs[0].cnpj) : "—"}{f.cnpjs?.length > 1 ? ` +${f.cnpjs.length - 1}` : ""}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums text-xs" style={{ color: C.sub }}>{f.inscricaoEstadual || "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap text-xs" style={{ color: C.sub }}>{f.municipio ? `${f.municipio}${f.uf ? "/" + f.uf : ""}` : "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums text-xs" style={{ color: C.sub }}>{f.telefones || f.telefone || "—"}</td>
                <td className="px-3 py-2 text-right"><button onClick={(e) => { e.stopPropagation(); setVerMov(f); }} title="Ver histórico de compras"
                  className="tabular-nums" style={{ color: "#001E41", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>{f._count?.nfs ?? 0}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && <FornecedorFullModal fornecedor={editando} onClose={() => setEditando(null)} onSaved={() => { setEditando(null); carregar(); }} />}
      {verMov && <FornecedorMovModal fornecedor={verMov} master={master} money={money} onClose={() => setVerMov(null)} onChanged={carregar} />}
    </div>
  );
}

function FornecedorFullModal({ fornecedor, onClose, onSaved }) {
  const novo = !fornecedor.id;
  const v = (x) => (x == null ? "" : String(x));
  const [f, setF] = useState({
    nome: v(fornecedor.nome), razaoSocial: v(fornecedor.razaoSocial), nomeFantasia: v(fornecedor.nomeFantasia),
    inscricaoEstadual: v(fornecedor.inscricaoEstadual), inscricaoMunicipal: v(fornecedor.inscricaoMunicipal),
    logradouro: v(fornecedor.logradouro), numero: v(fornecedor.numero), complemento: v(fornecedor.complemento),
    bairro: v(fornecedor.bairro), municipio: v(fornecedor.municipio), uf: v(fornecedor.uf), cep: v(fornecedor.cep),
    preposto: v(fornecedor.preposto), telefones: v(fornecedor.telefones), emailNf: v(fornecedor.emailNf), obs: v(fornecedor.obs), chavePix: v(fornecedor.chavePix),
    grupoNome: v(fornecedor.grupo?.nome),   // v1157
  });
  const [grupos, setGrupos] = useState([]);   // v1157 — grupos já criados (sugestão)
  useEffect(() => { fetch("/api/fornecedores").then((r) => r.json()).then((l) => setGrupos([...new Set((Array.isArray(l) ? l : []).map((x) => x.grupo?.nome).filter(Boolean))].sort())).catch(() => {}); }, []);
  const [cnpjs, setCnpjs] = useState(fornecedor.cnpjs?.length ? fornecedor.cnpjs.map((c) => ({ cnpj: c.cnpj, razaoSocial: c.razaoSocial || "" })) : [{ cnpj: "", razaoSocial: "" }]);
  const set = (k, val) => setF((s) => ({ ...s, [k]: val }));
  const setC = (i, campo, val) => setCnpjs((cs) => cs.map((c, j) => (j === i ? { ...c, [campo]: val } : c)));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const salvar = async () => {
    setErro("");
    if (!f.nome.trim()) return setErro("Informe o nome comercial.");
    setSalvando(true);
    const payload = { ...f, cnpjs };
    const url = novo ? "/api/fornecedores" : `/api/fornecedores/${fornecedor.id}`;
    const r = await fetch(url, { method: novo ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    setSalvando(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); return setErro(e.error || "Erro ao salvar."); }
    onSaved();
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 50 }} className="flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden"
        style={{ maxWidth: 760, maxHeight: "90vh", overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="font-semibold">{novo ? "Novo fornecedor" : (f.nome || "Editar fornecedor")}</div>
          <button onClick={onClose} style={{ color: C.sub }} className="text-lg leading-none">×</button>
        </div>
        <div className="p-5 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <In label="Nome comercial" value={f.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Malharia SP" />
            <In label="Nome fantasia" value={f.nomeFantasia} onChange={(e) => set("nomeFantasia", e.target.value)} />
            <In label="Razão social" value={f.razaoSocial} onChange={(e) => set("razaoSocial", e.target.value)} />
            <In label="Inscrição estadual" value={f.inscricaoEstadual} onChange={(e) => set("inscricaoEstadual", e.target.value)} />
            <In label="Inscrição municipal (opcional)" value={f.inscricaoMunicipal} onChange={(e) => set("inscricaoMunicipal", e.target.value)} />
          </div>

          <div className="text-xs font-semibold pt-1" style={{ color: C.sub }}>CNPJ(s)</div>
          {cnpjs.map((c, i) => (
            <div key={i} className="grid grid-cols-2 gap-2">
              <In label={i === 0 ? "CNPJ" : ""} value={c.cnpj} onChange={(e) => setC(i, "cnpj", e.target.value)} placeholder="00.000.000/0000-00" />
              <In label={i === 0 ? "Razão social do CNPJ" : ""} value={c.razaoSocial} onChange={(e) => setC(i, "razaoSocial", e.target.value)} />
            </div>
          ))}
          <button onClick={() => setCnpjs((cs) => [...cs, { cnpj: "", razaoSocial: "" }])} className="text-xs" style={{ color: "#001E41" }}>+ adicionar outro CNPJ</button>

          <div className="text-xs font-semibold pt-1" style={{ color: C.sub }}>ENDEREÇO COMPLETO</div>
          <div className="grid grid-cols-6 gap-3">
            <div className="col-span-4"><In label="Logradouro" value={f.logradouro} onChange={(e) => set("logradouro", e.target.value)} /></div>
            <div className="col-span-1"><In label="Número" value={f.numero} onChange={(e) => set("numero", e.target.value)} /></div>
            <div className="col-span-1"><In label="CEP" value={f.cep} onChange={(e) => set("cep", e.target.value)} /></div>
            <div className="col-span-2"><In label="Complemento" value={f.complemento} onChange={(e) => set("complemento", e.target.value)} /></div>
            <div className="col-span-2"><In label="Bairro" value={f.bairro} onChange={(e) => set("bairro", e.target.value)} /></div>
            <div className="col-span-1"><In label="Município" value={f.municipio} onChange={(e) => set("municipio", e.target.value)} /></div>
            <div className="col-span-1"><In label="UF" value={f.uf} onChange={(e) => set("uf", e.target.value)} /></div>
          </div>

          <div className="text-xs font-semibold pt-1" style={{ color: C.sub }}>CONTATO</div>
          <div className="grid grid-cols-2 gap-3">
            <In label="Preposto (contato)" value={f.preposto} onChange={(e) => set("preposto", e.target.value)} />
            <In label="Telefone(s)" value={f.telefones} onChange={(e) => set("telefones", e.target.value)} placeholder="Separe vários por ;" />
            <div className="col-span-2"><In label="E-mail p/ NFs e Boletos" value={f.emailNf} onChange={(e) => set("emailNf", e.target.value)} /></div>
            <div className="col-span-2"><In label="Chave PIX" value={f.chavePix} onChange={(e) => set("chavePix", e.target.value)} placeholder="CNPJ, e-mail, telefone ou aleatória" /></div>
            {/* v1157 — grupo: NFs de qualquer fornecedor do grupo sugerem artigos das cartelas de todos */}
            <div className="col-span-2">
              <In label="Grupo de fornecedores" value={f.grupoNome} onChange={(e) => set("grupoNome", e.target.value.toUpperCase())} placeholder="ex.: SANTANENSE (vários CNPJs/marcas com as mesmas cartelas)" list="grupos-forn" />
              <datalist id="grupos-forn">{grupos.map((g) => <option key={g} value={g} />)}</datalist>
              <div className="text-[11px] mt-0.5" style={{ color: C.sub }}>Escolha um grupo existente ou escreva um nome novo. Vazio = sem grupo.</div>
            </div>
          </div>

          <div>
            <div className="text-xs mb-1" style={{ color: C.sub }}>Observações</div>
            <textarea value={f.obs} onChange={(e) => set("obs", e.target.value)} rows={3}
              className="w-full px-3 py-2 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
          </div>

          {erro && <div className="text-xs" style={{ color: "#D64545" }}>{erro}</div>}
        </div>
        <div className="flex justify-between items-center gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <div>
            {!novo && (
              <button onClick={async () => {
                if (!(await confirmar(`Inativar o fornecedor "${f.nome || fornecedor.razaoSocial}"? Ele sai da lista; as notas de compra e artigos permanecem no sistema.`))) return;
                const r = await fetch(`/api/fornecedores/${fornecedor.id}`, { method: "DELETE" });
                if (r.ok) onSaved(); else setErro("Não foi possível excluir.");
              }} className="px-3 py-2 rounded flex items-center gap-1 text-sm" style={{ color: "#D64545", border: `1px solid #F1C7C7` }}>
                <Trash2 size={15} /> Inativar fornecedor
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FornecedorMovModal({ fornecedor, master, money, onClose, onChanged }) {
  const [dados, setDados] = useState(null);
  const recarregar = () => fetch(`/api/fornecedores/${fornecedor.id}/nfs`).then((r) => r.json()).then(setDados).catch(() => setDados({ linhas: [] }));
  useEffect(() => { recarregar(); }, [fornecedor.id]);
  const excluir = async (n) => {
    if (!(await confirmar(`Excluir a NF ${n.numero} desta compra? O saldo em estoque dos artigos desta nota será revertido. Esta ação não pode ser desfeita.`))) return;
    const r = await fetch(`/api/nf/${n.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId() }) });
    if (r.ok) { recarregar(); onChanged && onChanged(); }
    else { const j = await r.json().catch(() => ({})); alerta(j.error || "Não foi possível excluir a NF."); }
  };
  const data = (v) => { if (!v) return "—"; const d = new Date(v); return isNaN(d) ? "—" : d.toLocaleDateString("pt-BR"); };
  const nBR = (n) => Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 50 }} className="flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden"
        style={{ maxWidth: 860, maxHeight: "90vh", overflowY: "auto", background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div className="px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="flex items-center justify-between">
            <div className="font-semibold">Compras — {fornecedor.nome || fornecedor.razaoSocial}</div>
            <button onClick={onClose} style={{ color: C.sub }} className="text-lg leading-none">×</button>
          </div>
        </div>
        <div className="p-5">
          {/* Totais */}
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div className="rounded-lg p-3" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
              <div className="text-xs" style={{ color: C.sub }}>Total já comprado</div>
              <div className="font-semibold text-lg" style={{ color: master ? C.accent : C.sub }}>{master && dados ? money(dados.totalComprado) : "•••••"}</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
              <div className="text-xs" style={{ color: C.sub }}>Volume em metros</div>
              <div className="font-semibold text-lg">{dados ? nBR(dados.totalM) : "—"} m</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
              <div className="text-xs" style={{ color: C.sub }}>Volume em quilos</div>
              <div className="font-semibold text-lg">{dados ? nBR(dados.totalKg) : "—"} kg</div>
            </div>
          </div>

          <div className="font-semibold text-sm mb-2">Notas de compra</div>
          {dados === null ? <div style={{ color: C.sub }}>Carregando…</div> : !dados.linhas?.length ? (
            <div className="text-sm" style={{ color: C.sub }}>Sem compras registradas.</div>
          ) : (
            <div style={{ border: `1px solid ${C.line}` }} className="rounded-lg overflow-x-auto">   {/* v994 — tabela */}
              <table className="w-full text-sm">
                <thead className="text-xs" style={{ color: C.sub, background: C.panel2 }}><tr>
                  <th className="px-3 py-2 text-left font-semibold">Nº NF</th><th className="px-3 py-2 text-left font-semibold">Data</th>
                  <th className="px-3 py-2 text-right font-semibold">Metros</th><th className="px-3 py-2 text-right font-semibold">Quilos</th>
                  <th className="px-3 py-2 text-right font-semibold">Valor total</th><th className="px-3 py-2" />
                </tr></thead>
                <tbody>{dados.linhas.map((n) => (
                  <tr key={n.id} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="px-3 py-2 tabular-nums">NF {n.numero}</td>
                    <td className="px-3 py-2 tabular-nums" style={{ color: C.sub }}>{data(n.dataEmissao)}</td>
                    <td className="px-3 py-2 text-right tabular-nums" style={{ color: C.sub }}>{n.metros ? `${nBR(n.metros)} m` : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums" style={{ color: C.sub }}>{n.kg ? `${nBR(n.kg)} kg` : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums" style={{ color: master ? C.text : C.sub }}>{master ? money(n.valorTotal) : "•••••"}</td>
                    <td className="px-3 py-2 text-right">{podeImportar(lerSessao(), "nfEntrada") && <button onClick={() => excluir(n)} title="Excluir esta NF (reverte estoque)" style={{ color: "#C77" }}><Trash2 size={15} /></button>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
        <div className="flex justify-end px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

/* ===== Usuários (ligado ao banco · só master) ===== */
const SETORES = SETORES_ACESSO;   // v167 — lib/acesso.js
// v167 — a chave Diretoria liga lançar/editar contas e pedidos e ver valores do financeiro e da gestão

function Switch({ on, onChange, label }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="flex items-center gap-2 text-left w-full py-1">
      <span className="inline-flex items-center rounded-full transition-colors" style={{ width: 38, height: 22, padding: 2, background: on ? C.accent : C.line }}>
        <span className="rounded-full bg-white" style={{ width: 18, height: 18, transform: on ? "translateX(16px)" : "translateX(0)", transition: "transform .15s", boxShadow: "0 1px 2px rgba(0,0,0,.2)" }} />
      </span>
      {label && <span className="text-sm" style={{ color: on ? C.text : C.sub }}>{label}</span>}
    </button>
  );
}

function Avatar({ foto, nome, size = 40 }) {
  const ini = (nome || "?").trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  // v703 — tamanho travado: no topo apertado do celular a foto encolhia só na largura e ficava oval
  const fixo = { width: size, height: size, minWidth: size, minHeight: size, flexShrink: 0, aspectRatio: "1 / 1", borderRadius: "50%" };
  if (foto) return <img src={foto} alt={nome} style={{ ...fixo, objectFit: "cover", border: `1px solid ${C.line}` }} />;
  return (
    <div style={{ ...fixo, background: C.accentSoft, color: C.accent, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: size * 0.36 }}>{ini}</div>
  );
}

// redimensiona a foto para um quadrado ~256px (JPEG) e devolve dataURL base64
function fotoParaBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const S = 256;
        const canvas = document.createElement("canvas");
        canvas.width = S; canvas.height = S;
        const ctx = canvas.getContext("2d");
        const min = Math.min(img.width, img.height);
        const sx = (img.width - min) / 2, sy = (img.height - min) / 2;
        ctx.drawImage(img, sx, sy, min, min, 0, 0, S, S);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function Usuarios({ master }) {
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [novo, setNovo] = useState(false);
  const [editando, setEditando] = useState(null);

  const carregar = async () => {
    setLoading(true);
    try {
      const u = await fetch(`/api/usuarios?u=${sessaoId()}`).then((r) => r.json());
      setUsuarios(Array.isArray(u) ? u : []);
      if (u?.error) alerta(u.error);   // v1782 — sem sessão: pede para entrar de novo
    } catch {}
    setLoading(false);
  };
  useEffect(() => { carregar(); }, []);

  // v901 — o master sempre bloqueia/libera e troca a senha de qualquer usuário (menos bloquear a si mesmo)
  const toggleAtivo = async (u) => {
    if (u.id === sessaoId() && u.ativo) { alerta("Você não pode bloquear o seu próprio usuário."); return; }
    if (u.ativo && !(await confirmar(`Inativar ${u.nome}? Ele perde o acesso (a sessão aberta é encerrada em até 1 minuto).`))) return;
    const r = await fetch(`/api/usuarios/${u.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ atorId: sessaoId(), ativo: !u.ativo }) });
    if (!r.ok) alerta((await r.json().catch(() => ({}))).error || "Não consegui alterar.");
    carregar();
  };
  const trocarSenha = async (u) => {
    const nova = await perguntar(`Nova senha de ${u.nome} ${u.sobrenome || ""} (mínimo 6 caracteres):`, "");
    if (nova == null) return;
    if (String(nova).trim().length < 6) { alerta("A senha precisa ter pelo menos 6 caracteres."); return; }
    const r = await fetch(`/api/usuarios/${u.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ atorId: sessaoId(), senha: String(nova).trim() }) });
    alerta(r.ok ? `Senha de ${u.nome} alterada.` : (await r.json().catch(() => ({}))).error || "Não consegui alterar.");
    carregar();
  };
  const excluir = async (u) => {
    if (!(await confirmar(`Excluir o usuário ${u.nome}? Esta ação não pode ser desfeita.`))) return;
    const r = await fetch(`/api/usuarios/${u.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ atorId: sessaoId() }) });
    if (!r.ok) alerta((await r.json().catch(() => ({}))).error || "Não consegui excluir.");
    carregar();
  };

  if (!master) return <div style={{ color: C.sub }}>Acesso restrito ao master.</div>;
  if (loading) return <div style={{ color: C.sub }}>Carregando…</div>;

  return (
    <div>
      <div className="flex justify-between items-center mb-3">
        <div className="text-xs" style={{ color: C.sub }}>{usuarios.length} usuário(s) · as senhas ficam criptografadas e ninguém consegue vê-las; para mudar, use Trocar senha</div>
        <button onClick={() => { setEditando(null); setNovo(true); }} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md font-medium text-sm flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}><Plus size={15} /> Novo usuário</button>
      </div>

      <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-x-auto">
        <div style={{ minWidth: 1120 }}>
          <div className="flex px-4 py-2 text-xs font-semibold items-center" style={{ color: C.sub, borderBottom: `1px solid ${C.line}`, background: C.panel2, textTransform: "uppercase" }}>
            <div className="w-12"> </div>
            <div className="flex-1">Nome</div>
            <div className="w-32">Usuário</div>
            <div className="w-36">Setor</div>
            <div className="w-28">Senha</div>
            <div className="flex-1">Permissões</div>
            <div className="text-center" style={{ width: 230 }}>Senha e status</div>
            <div className="w-20 text-right">Ações</div>
          </div>
          {usuarios.length === 0 && <div className="px-4 py-6 text-sm" style={{ color: C.sub }}>Nenhum usuário ainda. Clique em “Novo usuário”.</div>}
          {usuarios.map((u) => {
            const tpu = tipoDe(u), dt = PERMS_DO_TIPO[tpu] || [];
            const perms = tpu === "MASTER" ? [["m", "MASTER · TUDO"]] : tpu === "DIRETORIA" ? [["d", "DIRETORIA · TODOS OS PAINÉIS"]]
              : [["t", TIPO_NOME[tpu].toUpperCase()], ...(dt.length ? [["p", `${(Array.isArray(u.permissoes) ? u.permissoes.filter((p) => dt.includes(p)) : dt).length}/${dt.length} permissões`]] : [])];
            return (
              <div key={u.id} className="flex px-4 py-3 items-center" style={{ borderBottom: `1px solid ${C.line}` }}>
                <div className="w-12"><Avatar foto={u.fotoBase64} nome={`${u.nome} ${u.sobrenome || ""}`} /></div>
                <div className="flex-1">
                  <div className="font-medium" style={{ color: C.text }}>{u.nome} {u.sobrenome} {u.isMaster && <span className="text-xs" style={{ color: C.accent }}>· master</span>}</div>
                  <div className="text-xs" style={{ color: C.sub }}>{u.email || "—"}</div>
                </div>
                <div className="w-32 text-sm" style={{ color: C.sub }}>{u.login}</div>
                <div className="w-36"><span className="text-xs px-2 py-0.5 rounded-full" style={{ background: C.accentSoft, color: C.accent }}>{SETOR_NOME[u.setor] || u.setor}</span></div>
                <div className="w-28 text-sm flex items-center gap-2" style={{ color: C.text }}>
                  <span style={{ color: C.sub }}>{u.temSenha ? "Definida" : "Sem senha"}</span>
                </div>
                <div className="flex-1 flex flex-wrap gap-1">
                  {perms.length === 0 ? <span className="text-xs" style={{ color: C.sub }}>—</span> : perms.map(([k, l]) => (
                    <span key={k} className="text-xs px-2 py-0.5 rounded-full" style={{ background: C.greenSoft, color: C.green }}>{l}</span>
                  ))}
                </div>
                <div className="flex justify-center gap-2" style={{ width: 230 }}>
                  <button onClick={() => trocarSenha(u)} className="ce-bt ce-lin" title="Trocar a senha deste usuário">Trocar senha</button>
                  <button onClick={() => toggleAtivo(u)} className="ce-bt ce-lin" style={{ width: 108 }} title={u.ativo ? "Clique para bloquear o acesso" : "Clique para liberar o acesso"}><span style={{ width: 7, height: 7, flexShrink: 0, borderRadius: 9, background: u.ativo ? C.green : "#B42318" }} />{u.ativo ? "Ativo" : "Bloqueado"}</button>
                </div>
                <div className="w-20 flex justify-end gap-2">
                  <button onClick={() => { setNovo(false); setEditando(u); }} title="Editar" style={{ color: C.sub }}><Pencil size={16} /></button>
                  <button onClick={() => excluir(u)} title="Excluir" style={{ color: "#C77" }} disabled={u.isMaster}><Trash2 size={16} style={{ opacity: u.isMaster ? 0.3 : 1 }} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {(novo || editando) && (
        <UsuarioModal usuario={editando} onClose={() => { setNovo(false); setEditando(null); }} onSaved={() => { setNovo(false); setEditando(null); carregar(); }} />
      )}
    </div>
  );
}

// v1466 — conector do Claude: link secreto para usar as tarefas e a caixa de entrada pelo app do Claude (voz, celular)
function ConectorClaude({ master = false }) {
  const [senhaG, setSenhaG] = useState(""), [reg, setReg] = useState(null);   // v1783 — acesso geral
  const patch = (b) => fetch("/api/mcp/link", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((x) => x.json()).catch(() => ({ error: "Falha de conexão." }));
  const geral = async (liga) => { const r = await patch({ geral: liga, senha: senhaG }); setSenhaG(""); setMsg(r.error || (liga ? "Acesso geral ligado." : "Acesso geral desligado.")); carregar(); };
  const verReg = async () => { if (reg) return setReg(null); const r = await patch({ registro: true }); if (r.error) setMsg(r.error); else setReg(r.registro); };
  const [st, setSt] = useState(null);
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  const carregar = () => fetch(`/api/mcp/link?u=${sessaoId()}`).then((r) => r.json()).then(setSt).catch(() => setSt({ ativo: false }));
  useEffect(() => { carregar(); }, []);
  const gerar = async () => {
    if (st?.ativo && !(await confirmar("Gerar um novo link desativa o anterior (o conector no Claude precisa ser atualizado). Continuar?"))) return;
    const r = await fetch("/api/mcp/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ usuarioId: sessaoId() }) }).then((x) => x.json()).catch(() => ({}));
    if (r.url) { setUrl(r.url); setMsg(""); carregar(); } else setMsg(r.error || "Não consegui gerar o link.");
  };
  const desativar = async () => {
    if (!(await confirmar("Desativar o conector do Claude?"))) return;
    const r = await fetch("/api/mcp/link", { method: "DELETE" }).then((x) => x.json()).catch(() => ({ error: "Falha de conexão." }));
    if (r.error) return setMsg(r.error);
    setUrl(""); carregar();
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(url); setMsg("Link copiado."); } catch { setMsg("Copie o link manualmente."); } };
  return (
    <div className="mb-4 p-3 rounded" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold" style={{ color: C.text }}>Conector do Claude</div>
          <div className="text-[11px]" style={{ color: C.sub }}>Use suas tarefas e a caixa de entrada pelo app do Claude (inclusive por voz, no celular).</div>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded font-semibold" style={{ background: st?.ativo ? "#E3F5EA" : C.panel, color: st?.ativo ? "#1E7A45" : C.sub }}>{st?.ativo ? "ATIVO" : "DESLIGADO"}</span>
      </div>
      {url && (
        <div className="mt-2">
          <div className="flex gap-2">
            <input readOnly value={url} onFocus={(e) => e.target.select()} className="flex-1 px-2 py-1 rounded text-xs outline-none" style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}` }} />
            <button onClick={copiar} className="ce-bt px-2 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>Copiar</button>
          </div>
          <div className="text-[11px] mt-1.5" style={{ color: C.sub }}>
            No Claude (claude.ai no navegador): Configurações › Conectores › Adicionar conector personalizado › cole este link. Depois ele aparece também no app do celular.
            <b> O link é como uma senha: não compartilhe.</b> Ele só aparece agora — se perder, gere outro.
          </div>
        </div>
      )}
      {msg && <div className="text-[11px] mt-1" style={{ color: C.sub }}>{msg}</div>}
      <div className="flex gap-2 mt-2">
        <button onClick={gerar} className="px-2 py-1 rounded text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.text }}>{st?.ativo ? "Gerar novo link" : "Gerar link do conector"}</button>
        {st?.ativo && <button onClick={desativar} className="px-2 py-1 rounded text-xs" style={{ color: "#C33" }}>Desativar</button>}
      </div>
      {master && st?.ativo && (
        <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold" style={{ color: C.text }}>Acesso geral ao sistema</div>
            <span className="text-[10px] font-semibold" style={{ color: st.geral ? "#1E7A45" : C.sub }}>{st.geral ? "LIGADO" : "DESLIGADO"}</span>
          </div>
          <div className="text-[11px] mb-2" style={{ color: C.sub }}>O Claude consulta e altera qualquer área em seu nome, com registro de tudo. Senhas, usuários e permissões ficam de fora.</div>
          <div className="flex flex-wrap gap-2 items-center">
            {!st.geral && <input type="password" value={senhaG} onChange={(e) => setSenhaG(e.target.value)} autoComplete="current-password" placeholder="Sua senha do ERP" aria-label="Sua senha do ERP" className="px-2 py-1 rounded text-xs outline-none" style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}` }} />}
            <button onClick={() => geral(!st.geral)} disabled={!st.geral && !senhaG} className="px-2 py-1 rounded text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.text, opacity: !st.geral && !senhaG ? 0.5 : 1 }}>{st.geral ? "Desligar acesso geral" : "Ligar acesso geral"}</button>
            <button onClick={verReg} className="px-2 py-1 rounded text-xs" style={{ color: C.sub }}>{reg ? "Esconder alterações" : "Ver alterações feitas"}</button>
          </div>
          {reg && <div className="mt-2 max-h-40 overflow-y-auto text-[11px]" style={{ color: C.sub }}>{reg.length ? reg.map((x) => <div key={x.id} className="py-1" style={{ borderTop: `1px solid ${C.line}` }}>{new Date(x.em).toLocaleString("pt-BR")} · {x.metodo} {x.caminho} · {x.erro || (x.status ? "ok" : "sem resposta")}{x.confirmado ? ` · ${x.confirmado}` : ""}</div>) : "Nenhuma alteração ainda."}</div>}
        </div>
      )}
    </div>
  );
}

function UsuarioModal({ usuario, onClose, onSaved, onSavedUser, self }) {
  const ed = !!usuario;
  const [f, setF] = useState({
    nome: usuario?.nome || "", sobrenome: usuario?.sobrenome || "", email: usuario?.email || "", telefone: usuario?.telefone || "",
    login: usuario?.login || "", senha: "", setor: usuario?.setor || "PCP",
    fotoBase64: usuario?.fotoBase64 || null, ativo: usuario?.ativo ?? true, isMaster: usuario?.isMaster ?? false,
    permLancaPedidos: usuario?.permLancaPedidos ?? false, permLancaContas: usuario?.permLancaContas ?? false,
    permAlteraStatus: usuario?.permAlteraStatus ?? false, permVeValores: usuario?.permVeValores ?? false,
    diretoria: usuario?.diretoria ?? false,
    permissoes: Array.isArray(usuario?.permissoes) ? usuario.permissoes : null,   // v170 — null = todas as do tipo
    pessoaId: usuario?.pessoaId || "",   // v451 — funcionário da folha
    gestorId: usuario?.gestorId || "",   // v782 — gestor vê as tarefas deste usuário nas Designadas
    portalClienteId: usuario?.portalClienteId || "",   // v699 — portal do cliente
  });
  const [clientesPortal, setClientesPortal] = useState([]);
  useEffect(() => { if (!self && f.setor === "CLIENTE" && !clientesPortal.length) fetch("/api/clientes").then((r) => r.json()).then((l) => setClientesPortal(Array.isArray(l) ? l : [])).catch(() => {}); }, [f.setor]);
  const [pessoas, setPessoas] = useState([]);
  useEffect(() => { if (!self) fetch(`/api/usuarios?u=${sessaoId()}&pessoas=1`).then((r) => r.json()).then((l) => setPessoas(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  const [todosU, setTodosU] = useState([]);   // v782
  useEffect(() => { if (!self) fetch(`/api/usuarios?u=${sessaoId()}`).then((r) => r.json()).then((l) => setTodosU(Array.isArray(l) ? l.filter((x) => x.ativo !== false && x.id !== usuario?.id) : [])).catch(() => {}); }, []);
  const [verSenha, setVerSenha] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const onFoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { set("fotoBase64", await fotoParaBase64(file)); } catch { setErro("Não consegui ler a imagem."); }
  };

  const salvar = async () => {
    setErro("");
    if (!f.nome.trim()) return setErro("Informe o nome.");
    if (!f.login.trim()) return setErro("Informe o usuário (login).");
    setSalvando(true);
    // no modo "meu perfil" só mando os campos editáveis do próprio usuário
    const body = self
      ? { atorId: sessaoId(), nome: f.nome, sobrenome: f.sobrenome, email: f.email, telefone: f.telefone, login: f.login, senha: f.senha, fotoBase64: f.fotoBase64 }
      : { ...f, atorId: sessaoId(), permissoes: f.permissoes ?? (PERMS_DO_TIPO[tipoDe(f)] || []) };
    const url = ed ? `/api/usuarios/${usuario.id}` : "/api/usuarios";
    const method = ed ? "PATCH" : "POST";
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSalvando(false);
    if (!res.ok) { const j = await res.json().catch(() => ({})); return setErro(j.error || "Erro ao salvar."); }
    const salvo = await res.json().catch(() => null);
    if (self && salvo && onSavedUser) onSavedUser(salvo);
    else if (onSaved) onSaved();
  };

  const titulo = self ? "Meu perfil" : ed ? "Editar usuário" : "Novo usuário";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.4)" }} onClick={onClose}>
      <div className="rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold">{titulo}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>

        <div className="p-5">
          <div className="flex items-center gap-4 mb-4">
            <Avatar foto={f.fotoBase64} nome={`${f.nome} ${f.sobrenome}`} size={72} />
            <div className="flex flex-col gap-2">
              <label className="px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer flex items-center gap-1 w-fit" style={{ background: C.accentSoft, color: "#001E41", border: `1px solid ${C.accent}` }}>
                <Camera size={15} /> {f.fotoBase64 ? "Trocar foto" : "Enviar foto"}
                <input type="file" accept="image/*" onChange={onFoto} style={{ display: "none" }} />
              </label>
              {f.fotoBase64 && <button onClick={() => set("fotoBase64", null)} className="text-xs text-left" style={{ color: C.sub }}>Remover foto</button>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-3">
            <In label="Nome" value={f.nome} onChange={(e) => set("nome", e.target.value)} />
            <In label="Sobrenome" value={f.sobrenome} onChange={(e) => set("sobrenome", e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>E-mail</div>
              <input value={f.email} onChange={(e) => set("email", e.target.value)} className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
            </div>
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Telefone / WhatsApp</div>
              <input value={f.telefone || ""} onChange={(e) => set("telefone", e.target.value)} inputMode="tel" placeholder="(31) 99999-0000" className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 mb-3">
            {self ? (
              <div>
                <div className="text-xs mb-1" style={{ color: C.sub }}>Setor</div>
                <div className="px-2 py-1.5 rounded" style={{ background: C.panel2, color: C.sub, border: `1px solid ${C.line}` }}>{SETOR_NOME[f.setor] || f.setor}{f.diretoria ? " · DIRETORIA" : ""}</div>
                <div className="text-[10px] mt-1" style={{ color: C.sub }}>Setor e acessos só o master altera.</div>
              </div>
            ) : (
              <Sel label="Setor" value={f.setor} onChange={(e) => setF((s) => ({ ...s, setor: e.target.value, permissoes: null }))}>
                {SETORES.map((s) => <option key={s} value={s}>{SETOR_NOME[s] || s}</option>)}
              </Sel>
            )}
          </div>
          {!self && f.setor === "CLIENTE" && (
            <div className="mb-3">
              <div className="text-xs mb-1" style={{ color: C.sub }}>Cliente do portal (vê e lança só os pedidos deste cliente, com os itens padrão dele)</div>
              <select value={f.portalClienteId || ""} onChange={(e) => set("portalClienteId", e.target.value ? Number(e.target.value) : "")} className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${f.portalClienteId ? C.line : "#C33"}` }}>
                <option value="">— escolha o cliente —</option>
                {clientesPortal.map((c) => <option key={c.id} value={c.id}>{c.nomeFantasia || c.razaoSocial}{c.cnpj ? ` · ${c.cnpj}` : ""}</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Usuário (login)</div>
              <input value={f.login} onChange={(e) => set("login", e.target.value)} className="w-full px-2 py-1.5 rounded outline-none" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
            </div>
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Senha</div>
              <div className="flex items-center gap-2 px-2 py-1.5 rounded" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                <input type={verSenha ? "text" : "password"} value={f.senha} autoComplete="new-password" placeholder={ed ? "Em branco: mantém a atual" : "Mínimo 6 caracteres"} onChange={(e) => set("senha", e.target.value)} className="flex-1 outline-none" style={{ background: "transparent", color: C.text }} />
                <button onClick={() => setVerSenha((v) => !v)} style={{ color: C.sub }}>{verSenha ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              </div>
            </div>
          </div>

          {self && <ConectorClaude master={!!usuario?.isMaster} />}
          {!self && (
            <div className="mb-4">
              <Sel label="Funcionário da folha (Matriz) — liga o usuário ao motorista, ao ponto e ao RH" value={f.pessoaId} onChange={(e) => set("pessoaId", e.target.value)}>
                <option value="">— nenhum —</option>
                {pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.cargo ? ` · ${x.cargo}` : ""}</option>)}
              </Sel>
              <div className="mt-3">
                <Sel label="Gestor — vê nas Designadas todas as tarefas deste usuário (inclusive criação de layout e as de outros usuários)" value={f.gestorId || ""} onChange={(e) => set("gestorId", e.target.value)}>
                  <option value="">— nenhum —</option>
                  {todosU.map((x) => <option key={x.id} value={x.id}>{x.nome} {x.sobrenome || ""}</option>)}
                </Sel>
              </div>
            </div>
          )}
          {!self && (
            <>
              {(() => {   // v170 — tipo pelo setor + chaves; cada tipo tem as suas permissões
                const tp = tipoDe(f);
                const doTipo = PERMS_DO_TIPO[tp] || [];
                const ligadas = f.permissoes ?? doTipo;
                const alterna = (p, v) => set("permissoes", v ? [...new Set([...ligadas, p])] : ligadas.filter((x) => x !== p));
                return (
                  <div className="rounded-lg p-3 mb-4" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                    <div className="flex items-center gap-2 mb-1">
                      <div className="text-xs font-semibold flex-1" style={{ color: C.sub, textTransform: "uppercase" }}>Tipo de usuário e permissões</div>
                      <span className="text-xs px-2 py-0.5 rounded-full font-semibold" style={{ background: C.accentSoft, color: C.accent }}>{TIPO_NOME[tp]}</span>
                    </div>
                    <div className="text-xs mb-2" style={{ color: C.sub }}>O tipo vem do setor (ou das chaves Master e Diretoria). Visualizações: <b style={{ color: C.text }}>{VISAO_DO_TIPO[tp]}</b>.</div>
                    <div className="rounded-md p-2.5 mb-2" style={{ background: f.diretoria ? C.accentSoft : C.panel, border: `1px solid ${f.diretoria ? C.accent : C.line}` }}>
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={16} style={{ color: f.diretoria ? C.accent : C.sub }} />
                        <Switch on={f.diretoria} onChange={(v) => setF((s) => ({ ...s, diretoria: v, isMaster: v ? false : s.isMaster }))} label="Usuário diretoria" />
                      </div>
                      <div className="text-[11px] ml-6" style={{ color: C.sub }}>Todos os painéis gerenciais e todas as funções operacionais. Não cadastra usuários nem altera permissões.</div>
                    </div>
                    {tp === "MASTER" && <div className="text-xs" style={{ color: C.text }}>Todas as permissões e visualizações. Só o master cadastra e edita usuários e altera permissões.</div>}
                    {tp !== "MASTER" && tp !== "DIRETORIA" && (doTipo.length ? (
                      <div className="flex flex-col gap-0.5">
                        {doTipo.map((p) => <Switch key={p} on={ligadas.includes(p)} onChange={(v) => alterna(p, v)} label={PERMISSOES[p]} />)}
                      </div>
                    ) : <div className="text-xs" style={{ color: C.sub }}>Este tipo não tem permissões operacionais: usa agenda, tarefas e rota.</div>)}
                  </div>
                );
              })()}
              <div className="flex items-center gap-6">
                <Switch on={f.ativo} onChange={(v) => set("ativo", v)} label={f.ativo ? "Usuário ativo" : "Usuário bloqueado"} />
                <Switch on={f.isMaster} onChange={(v) => setF((s) => ({ ...s, isMaster: v, diretoria: v ? false : s.diretoria }))} label="Usuário master" />
              </div>
            </>
          )}

          {erro && <div className="text-xs mt-3" style={{ color: "#D64545" }}>{erro}</div>}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
          <button onClick={onClose} className="px-4 py-2 rounded" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar"}</button>
        </div>
      </div>
    </div>
  );
}

function Tabela({ cols, rows }) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg overflow-hidden">
      <div className="flex px-4 py-2 text-xs font-semibold" style={{ color: C.sub, borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
        {cols.map((c) => <div key={c} className="flex-1">{c}</div>)}
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          {r.map((cell, j) => <div key={j} className="flex-1" style={{ color: j === 0 ? C.text : C.sub }}>{cell}</div>)}
        </div>
      ))}
    </div>
  );
}
function Campo({ label, val }) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <div className="px-2 py-1.5 rounded" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>{val}</div>
    </div>
  );
}

