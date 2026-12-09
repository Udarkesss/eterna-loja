/**
 * EN: Framing of photos and videos (design V3-G-Enquadrar): for each file, the focus point (x, y in %), the zoom and,
 *     for videos, the cover image taken from a frame. The store applies it everywhere the file appears through one
 *     generated stylesheet, so every screen (covers, circles, cards, video bands) follows the same framing.
 * PT: Enquadramento de fotos e vídeos (V3-G-Enquadrar): para cada ficheiro, o ponto de foco (x, y em %), o zoom e, nos
 *     vídeos, a imagem de capa tirada de um fotograma. A loja aplica-o em todo o lado onde o ficheiro aparece com uma
 *     folha de estilos gerada, por isso todos os ecrãs seguem o mesmo enquadramento.
 */

export interface Frame {
  x: number;
  y: number;
  zoom: number;
  poster?: string;
  time?: number;
  /** EN: Own framing on phones (site content only; products keep one framing). PT: Enquadramento próprio no telemóvel
   *  (só conteúdo do site; os produtos mantêm um só enquadramento). */
  m?: { x: number; y: number; zoom: number };
}

/** EN: Phones (same breakpoint as the site). PT: Telemóvel (o mesmo limite do site). */
export const PHONE_MEDIA = "(max-width: 767px)";

export type FrameKind = "cover" | "video" | "circle" | "photo";

export const FRAME_DEFAULT: Frame = { x: 50, y: 50, zoom: 1 };

// EN: CSS string; "<" is escaped so the text can never close the <style> tag. PT: "<" escapado.
const q = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/</g, "\\3c ")}"`;
const r = (n: number) => Math.round(n * 10) / 10;

const plain = (f: { x: number; y: number; zoom: number }) => f.x === 50 && f.y === 50 && f.zoom === 1;

/** EN: CSS for every framed file (and its phone framing). PT: CSS para cada ficheiro enquadrado (e no telemóvel). */
export function frameCss(map: Record<string, Frame>): string {
  return Object.entries(map)
    .filter(([url, f]) => url && (!plain(f) || !!f.m))
    .map(([url, f]) => {
      const sel = [`img[src=${q(url)}]`, `img[src*=${q(`url=${encodeURIComponent(url)}&`)}]`, `video[src=${q(url)}]`, `video:has(source[src=${q(url)}])`].join(",");
      const rule = (g: { x: number; y: number; zoom: number }, reset: boolean) => {
        const pos = `${r(g.x)}% ${r(g.y)}%`;
        const zoom = g.zoom > 1 ? `transform:scale(${r(g.zoom * 100) / 100});transform-origin:${pos};` : reset ? "transform:none;" : "";
        return `${sel}{object-position:${pos}!important;${zoom}}`;
      };
      // EN: Phone framing in a media query, after the computer one. PT: Telemóvel numa media query, depois do computador.
      return (plain(f) ? "" : rule(f, false)) + (f.m ? `@media ${PHONE_MEDIA}{${rule(f.m, true)}}` : "");
    })
    .join("\n");
}
