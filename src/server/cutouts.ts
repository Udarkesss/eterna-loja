import "server-only";
import { unstable_cache } from "next/cache";
import sharp from "sharp";
import type { Locale, ProductDTO } from "@/types";
import { listProducts } from "./catalog";
import { readLocalPublicUpload } from "./uploads";

/** EN: Where the piece is inside its photo (0–1), and its average colour. PT: Onde está a peça na foto (0–1) e a cor média. */
interface Shape {
  x: number;
  y: number;
  w: number;
  h: number;
  ratio: number; // EN: width / height of the piece itself. PT: largura / altura da própria peça.
  tone: [number, number, number];
}

export interface Cutout extends Omit<Shape, "tone"> {
  slug: string;
  name: string;
  type: string;
  typeName: string;
  url: string;
}

// EN: From here up it is ground (or the pale watermark on it). PT: Daqui para cima é fundo (ou a marca de água clara nele).
const WHITE = 234;
const PER_TYPE = 8;

async function readPhoto(url: string): Promise<Buffer> {
  const local = url.match(/^\/uploads\/([a-z]+)\/([^/]+)$/);
  if (local) return readLocalPublicUpload(local[1], local[2]);
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Photo ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * EN: Reads a photo once (then cached): null unless its edges are white, i.e. the piece alone on a white ground.
 * PT: Lê a foto uma vez (depois fica em cache): null se as margens não forem brancas, ou seja, só a peça em fundo branco.
 */
const shapeOf = unstable_cache(
  async (url: string): Promise<Shape | null> => {
    const { data, info } = await sharp(await readPhoto(url)).flatten({ background: "#fff" }).resize(160, 160, { fit: "inside" }).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    const { width: W, height: H, channels: C } = info;
    let [x0, y0, x1, y1, n, edge, edgeWhite] = [W, H, -1, -1, 0, 0, 0];
    const sum = [0, 0, 0];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * C;
        const white = Math.min(data[i], data[i + 1], data[i + 2]) >= WHITE;
        if (y < 3 || x < 2 || x >= W - 2) {
          edge++;
          if (white) edgeWhite++;
        }
        if (white) continue;
        n++;
        for (let c = 0; c < 3; c++) sum[c] += data[i + c];
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    if (!n || edgeWhite / edge < 0.95) return null;
    // EN: Small and pale (pearl earrings) would vanish on the cream. PT: Pequeno e claro (brincos de pérola) desaparecia no creme.
    const fill = n / ((x1 - x0) * (y1 - y0));
    if (fill < 0.12 || (fill < 0.4 && (sum[0] + sum[1] + sum[2]) / (3 * n) > 195)) return null;
    // EN: A grey photo inside a white frame fills its own corners. PT: Uma foto cinzenta numa moldura branca enche os seus cantos.
    const inside = (x: number, y: number) => Math.min(data[(y * W + x) * C], data[(y * W + x) * C + 1], data[(y * W + x) * C + 2]) >= 250;
    const [dx, dy] = [Math.round((x1 - x0) * 0.04), Math.round((y1 - y0) * 0.04)];
    if (![[x0 + dx, y0 + dy], [x1 - dx, y0 + dy], [x0 + dx, y1 - dy], [x1 - dx, y1 - dy]].some(([x, y]) => inside(x, y))) return null;
    x0 = Math.max(0, x0 - 2);
    y0 = Math.max(0, y0 - 2);
    x1 = Math.min(W, x1 + 3);
    y1 = Math.min(H, y1 + 3);
    return { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H, ratio: (x1 - x0) / (y1 - y0), tone: [sum[0] / n, sum[1] / n, sum[2] / n] };
  },
  ["photo-shape-3"],
);

const distance = (a: Shape["tone"], b: Shape["tone"]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * EN: Pieces that can stand alone on the page (white-ground photos, in stock), taking turns between the types; the first
 *     of each type is drawn by lot and the next ones are the most different in colour, so two alike never meet.
 * PT: Peças que podem ficar soltas na página (fotos em fundo branco, em stock), à vez entre os tipos; a primeira de cada
 *     tipo sai à sorte e as seguintes são as de cor mais diferente, para não calharem duas iguais.
 */
export async function pickCutouts(types: string[], count: number, locale: Locale): Promise<Cutout[]> {
  const lists = await Promise.all(
    types.map(async (type) => {
      const products = (await listProducts({ category: "acessorios", types: [type], sort: "newest", limit: PER_TYPE * 2 }, locale)).filter((p) => p.stock > 0 && p.images[0]).slice(0, PER_TYPE);
      const read = await Promise.all(products.map(async (p) => ({ p, shape: await shapeOf(p.images[0].url).catch(() => null) })));
      const rest = read.filter((r): r is { p: ProductDTO; shape: Shape } => !!r.shape);
      const order: typeof rest = [];
      while (rest.length) {
        const away = (r: (typeof rest)[number]) => Math.min(...order.map((o) => distance(o.shape.tone, r.shape.tone)));
        const i = order.length ? rest.reduce((best, r, j) => (away(r) > away(rest[best]) ? j : best), 0) : Math.floor(Math.random() * rest.length);
        order.push(...rest.splice(i, 1));
      }
      return order;
    }),
  );
  const out: Cutout[] = [];
  for (let round = 0; round < PER_TYPE && out.length < count; round++)
    for (const l of lists) {
      const r = l[round];
      if (!r || out.length >= count) continue;
      const { x, y, w, h, ratio } = r.shape;
      out.push({ slug: r.p.slug, name: r.p.name, type: r.p.type?.slug ?? "", typeName: r.p.type?.name ?? "", url: r.p.images[0].url, x, y, w, h, ratio });
    }
  return out;
}
