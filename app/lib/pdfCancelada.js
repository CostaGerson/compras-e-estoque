// v1269 — marca d'água "CANCELADA" na diagonal de cada página (DANFE / DANFSe de nota cancelada)
//   A página original entra como objeto embutido numa página nova: assim um estado gráfico deixado aberto pelo PDF original não desloca a marca.
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";

export async function marcaCancelada(bytes, texto = "CANCELADA") {
  const orig = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const emb = await doc.embedPages(orig.getPages());
  for (const ep of emb) {
    const w = ep.width, h = ep.height;
    const pg = doc.addPage([w, h]);
    pg.drawPage(ep, { x: 0, y: 0, width: w, height: h });
    const ang = Math.atan2(h, w);
    const size = (Math.hypot(w, h) * 0.55) / font.widthOfTextAtSize(texto, 1);
    const tw = font.widthOfTextAtSize(texto, size), th = size * 0.72;
    const c = Math.cos(ang), s = Math.sin(ang);
    pg.drawText(texto, { x: w / 2 - c * tw / 2 + s * th / 2, y: h / 2 - s * tw / 2 - c * th / 2, size, font, color: rgb(0.85, 0.1, 0.1), opacity: 0.28, rotate: degrees((ang * 180) / Math.PI) });
  }
  return Buffer.from(await doc.save());
}
