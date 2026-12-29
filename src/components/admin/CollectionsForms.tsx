"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  codesExcelAction,
  groupPiecesAction,
  importHistoryAction,
  saveCollectionAction,
  setCollectionPiecesAction,
  scheduleCollectionAction,
  setCollectionStatusAction,
  uploadCoverAction,
  type CollectionActionResult,
} from "@/app/gestao/actions/collections";
import { Icon } from "@/components/ui/Icon";
import c from "./AdminV3.module.css";
import d3 from "./Dashboard.module.css";
import k from "./Collections.module.css";
import mob from "./Mobile.module.css";
import { FrameButton } from "./FrameDialog";

/**
 * EN: Interactive parts of "Gestão · Colecções" and "Editar colecção" (design V3).
 * PT: Partes interactivas de Colecções e Editar colecção (V3).
 */

function Feedback({ result }: { result: CollectionActionResult | null }) {
  if (!result) return null;
  return (
    <span role={result.ok ? "status" : "alert"} className={result.ok ? c.ok : c.err}>
      {result.message}
    </span>
  );
}

export function ImportHistory() {
  const excel = useRef<HTMLInputElement>(null);
  const zip = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [res, setRes] = useState<CollectionActionResult | null>(null);
  const [names, setNames] = useState<{ excel?: string; zip?: string }>({});
  return (
    <div className={k.import} id="historico">
      <input ref={excel} type="file" accept=".xlsx" hidden onChange={(e) => setNames((n) => ({ ...n, excel: e.target.files?.[0]?.name }))} />
      <input ref={zip} type="file" accept=".zip" hidden onChange={(e) => setNames((n) => ({ ...n, zip: e.target.files?.[0]?.name }))} />
      <button type="button" className={`${c.btn} ${c.xs}`} onClick={() => excel.current?.click()}>
        <Icon name="sheet" size={13} />
        {names.excel ?? "Escolher Excel"}
      </button>
      <button type="button" className={`${c.btn} ${c.xs}`} onClick={() => zip.current?.click()}>
        <Icon name="zip" size={13} />
        {names.zip ?? "Escolher ZIP das capas"}
      </button>
      <button
        type="button"
        className={`${c.btnPrimary} ${c.xs}`}
        disabled={pending || !names.excel}
        onClick={() => {
          const form = new FormData();
          if (excel.current?.files?.[0]) form.set("excel", excel.current.files[0]);
          if (zip.current?.files?.[0]) form.set("zip", zip.current.files[0]);
          start(async () => setRes(await importHistoryAction(form)));
        }}
      >
        <Icon name="upload" size={13} />
        Importar
      </button>
      <Feedback result={res} />
    </div>
  );
}

type Piece = { id: string; code: string; typeId: string | null; type: string; line: string | null; status: string; price: number; inCollection: boolean; image: string | null };
type Opt = { id: string; name: string };
type Part = { key: string; name: string; text: string; imageUrl: string | null; ids: string[] };
const mt = (n: number) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} MT`;
// EN: Codes as written in the owner's tables ("09755" = "9755"). PT: Códigos como nas tabelas da dona ("09755" = "9755").
/** EN: "2027-01-06" → "6 de Janeiro". PT: Data por extenso. */
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const ptDate = (iso: string) => (iso ? `${Number(iso.slice(8))} de ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : "");
const codeKey = (v: string) => v.trim().toUpperCase().replace(/^0+(?=\w)/, "");

export interface CollectionFormData {
  id?: string;
  slug?: string;
  collectionType: "seasonal" | "special" | "festive" | "sale";
  parts: Part[];
  salePercent: number;
  saleItems: Record<string, number>;
  lineCovers: Record<string, string>;
  parentId: string | null;
  name: string;
  number: string;
  year: number;
  startsOn: string;
  endsOn: string;
  description: string;
  message: string;
  buttonText: string;
  buttonLink: string;
  imageUrl: string | null;
  history: boolean;
  toWarehouse: boolean; // EN: when the schedule changes the collection. PT: quando a agenda muda a colecção.
  status: "draft" | "active" | "archived" | "scheduled";
}

const NUMBERS = ["I", "II", "III", "IV", "V", "VI"];

export function CollectionEditor(props: {
  today: string;
  data: CollectionFormData;
  parents: { id: string; name: string }[];
  pieces: Piece[];
  lines: { slug: string; name: string; types: { id: string; name: string }[] }[];
  activeName: string | null;
  check: { total: number; available: number };
  // EN: What a change would move between the shop and the warehouse. PT: O que a mudança moveria entre loja e armazém.
  shop: { all: number; previous: number; fixed: number; toShop: number; own: number; fixedNames: string[] };
  special: { id: string; name: string; dates: string; imageUrl: string | null }[];
  groups: { collections: Opt[]; occasions: Opt[]; departments: Opt[]; types: Opt[] };
  openConfirm?: boolean;
  openDeactivate?: boolean;
}) {
  const router = useRouter();
  const [d, setD] = useState(props.data);
  const [pending, start] = useTransition();
  const [res, setRes] = useState<CollectionActionResult | null>(null);
  // EN: The accessories tab only in Saldos. PT: O separador de acessórios só nos Saldos.
  const shownLines = props.lines.filter((l) => l.slug !== "acessorios" || d.collectionType === "sale");
  const [line, setLine] = useState(shownLines[0]?.slug ?? "");
  const [type, setType] = useState<string | null>(null);
  const [inSet, setInSet] = useState(() => new Set(props.pieces.filter((p) => p.inCollection).map((p) => p.id)));
  const [query, setQuery] = useState("");
  // EN: Show only pieces with or without a photo (owner 2026-12-30). PT: Ver só as peças com ou sem foto (dona 30-12-2026).
  const [photo, setPhoto] = useState<null | "sem" | "com">(null);
  // EN: Piece picker like "Nova campanha" (owner 2026-12-13). PT: Escolha de peças como em «Nova campanha» (dona 13-12-2026).
  const [picker, setPicker] = useState<null | "collection" | "occasion" | "type" | "codes">(null);
  const [codes, setCodes] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const excel = useRef<HTMLInputElement>(null);
  const partCover = useRef<HTMLInputElement>(null);
  const [parts, setParts] = useState<Part[]>(props.data.parts);
  const [part, setPart] = useState(props.data.parts[0]?.key ?? "natal");
  const [coverFor, setCoverFor] = useState<string | null>(null);
  const uploadLineCover = (slug: string, f: File) => {
    const form = new FormData();
    form.set("file", f);
    start(async () => {
      const r = await uploadCoverAction(form);
      if (r.ok && r.url) setD((x) => ({ ...x, lineCovers: { ...x.lineCovers, [slug]: r.url! } }));
      else setRes(r);
    });
  };
  const [overrides, setOverrides] = useState<Record<string, number>>(() =>
    Object.fromEntries(Object.entries(props.data.saleItems).filter(([, v]) => v !== props.data.salePercent)),
  );
  // EN: Deactivate the collection active now (default; can be switched off here). PT: Desactivar a activa (por omissão).
  const [exclusive, setExclusive] = useState(true);
  const [confirm, setConfirm] = useState(!!props.openConfirm && !!props.data.id && props.data.status !== "active");
  // EN: Shop / warehouse choices (owner 2026-11-23). PT: Escolhas loja / armazém (dona 23-11-2026).
  const [send, setSend] = useState<"all" | "previous" | "keep">(props.activeName && props.data.collectionType !== "special" ? "all" : "keep");
  const [publishNew, setPublishNew] = useState(props.shop.toShop > 0);
  const [deactivating, setDeactivating] = useState(!!props.openDeactivate && !!props.data.id && props.data.status === "active");
  const [sendOwn, setSendOwn] = useState(true);
  const cover = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<CollectionFormData>) => setD((x) => ({ ...x, ...patch }));
  const original = useMemo(() => new Set(props.pieces.filter((p) => p.inCollection).map((p) => p.id)), [props.pieces]);
  const special = d.collectionType === "special";
  const festive = d.collectionType === "festive";
  const sale = d.collectionType === "sale";
  const pctOf = (id: string) => overrides[id] ?? d.salePercent;

  const schedule = (on: boolean, toWarehouse = d.toWarehouse) =>
    start(async () => {
      const r = await scheduleCollectionAction(d.id!, on, toWarehouse);
      setRes(r);
      if (r.ok) {
        set({ status: on ? "scheduled" : "draft", toWarehouse: on ? toWarehouse : true });
        router.refresh();
      }
    });
  // EN: Ticked by default; on a scheduled collection the change is saved at once (owner 2026-12-29).
  // PT: Com visto por omissão; numa colecção já agendada a mudança fica logo guardada (dona 29-12-2026).
  const warehouseTick = (
    <label className={c.small} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <input
        type="checkbox"
        checked={d.toWarehouse}
        disabled={pending}
        onChange={(e) => (d.status === "scheduled" ? schedule(true, e.target.checked) : set({ toWarehouse: e.target.checked }))}
      />
      <span>
        Enviar para o armazém as peças da colecção que sai
        {props.activeName && props.shop.previous > 0 && (
          <>
            {" "}
            <b className={c.num}>({props.shop.previous} da {props.activeName})</b>
          </>
        )}
        <br />
        <span className={c.xsMuted}>
          Também as desta, quando acabar. Ficam sempre na loja as fixas{props.shop.fixedNames.length > 0 && ` (${props.shop.fixedNames.join(", ")})`} e as que estejam na colecção que entra.
        </span>
      </span>
    </label>
  );
  const save = () =>
    start(async () => {
      const r = await saveCollectionAction({
        id: d.id,
        collectionType: d.collectionType,
        parentId: special ? d.parentId : null,
        name: d.name,
        parts: festive ? parts.map((p) => ({ ...p, ids: p.ids.filter((x) => inSet.has(x)) })) : undefined,
        salePercent: sale ? d.salePercent : undefined,
        saleItems: sale ? Object.fromEntries([...inSet].map((x) => [x, pctOf(x)])) : undefined,
        lineCovers: sale ? d.lineCovers : undefined,
        number: d.number,
        year: Number(d.year) || 0,
        startsOn: d.startsOn || null,
        endsOn: d.endsOn || null,
        description: d.description,
        message: d.message,
        buttonText: d.buttonText,
        buttonLink: d.buttonLink,
        imageUrl: d.imageUrl,
        history: d.history,
      });
      if (r.ok && r.id) {
        const add = [...inSet].filter((x) => !original.has(x));
        const remove = [...original].filter((x) => !inSet.has(x));
        if (add.length || remove.length) {
          const p = await setCollectionPiecesAction(r.id, add, remove);
          if (!p.ok) return setRes(p);
        }
        if (!d.id) router.replace(`/gestao/coleccoes/${r.id}`);
        else router.refresh();
      }
      setRes(r);
    });

  const partIds = new Set(parts.find((p) => p.key === part)?.ids ?? []);
  const allLinePieces = props.pieces.filter((p) => inSet.has(p.id) && (festive ? partIds.has(p.id) : special || p.line === line) && (festive || !type || p.typeId === type));
  const noPhoto = allLinePieces.filter((p) => !p.image).length;
  const linePieces = photo ? allLinePieces.filter((p) => (photo === "sem") === !p.image) : allLinePieces;
  const candidates = query.trim() ? props.pieces.filter((p) => !(festive ? partIds.has(p.id) : inSet.has(p.id)) && codeKey(p.code).includes(codeKey(query))) : [];
  const byCode = useMemo(() => new Map(props.pieces.map((p) => [codeKey(p.code), p])), [props.pieces]);
  // EN: Put pieces in (in Natal & Réveillon, into the part on screen). PT: Juntar peças (no Natal & Réveillon, à parte aberta).
  const addIds = (ids: string[], pct?: Map<string, number>) => {
    const known = ids.filter((x) => props.pieces.some((p) => p.id === x));
    const fresh = known.filter((x) => (festive ? !partIds.has(x) : !inSet.has(x)));
    setInSet((cur) => new Set([...cur, ...known]));
    if (festive) setParts((cur) => cur.map((p) => (p.key === part ? { ...p, ids: [...new Set([...p.ids, ...known])] } : p)));
    if (pct?.size) setOverrides((cur) => ({ ...cur, ...Object.fromEntries(pct) }));
    setNote(`${fresh.length} ${fresh.length === 1 ? "peça juntada" : "peças juntadas"}${festive ? ` ao ${parts.find((p) => p.key === part)?.name ?? ""}` : ""}.`);
    setPicker(null);
  };
  const fromGroup = (id: string) => id && start(async () => addIds(await groupPiecesAction(id)));
  const fromCodes = (list: { code: string; percent: number | null }[]) => {
    const ids: string[] = [];
    const pct = new Map<string, number>();
    const missing: string[] = [];
    for (const r of list) {
      const p = byCode.get(codeKey(r.code));
      if (!p) missing.push(r.code);
      else {
        ids.push(p.id);
        if (r.percent) pct.set(p.id, Math.min(90, r.percent));
      }
    }
    addIds(ids, pct);
    if (missing.length) setNote(`${ids.length} juntadas · não encontradas: ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? "…" : ""}`);
  };
  const removePiece = (id: string) => {
    if (festive) {
      const next = parts.map((p) => (p.key === part ? { ...p, ids: p.ids.filter((x) => x !== id) } : p));
      setParts(next);
      if (next.some((p) => p.ids.includes(id))) return;
    }
    setInSet((s) => new Set([...s].filter((x) => x !== id)));
  };
  const setPartField = (key: string, patch: Partial<Part>) => setParts((cur) => cur.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const lineTypes = shownLines.find((l) => l.slug === line)?.types ?? [];
  const counts = Object.fromEntries(shownLines.map((l) => [l.slug, props.pieces.filter((p) => inSet.has(p.id) && p.line === l.slug).length]));

  return (
    <>
      <div className={k.bar}>
        <span>
          <Feedback result={res} />
        </span>
        <span className={`${c.row} ${mob.mfix}`}>
          {d.id && d.slug && !d.history && (
            <>
              {sale && (
                <Link href={`/gestao/coleccoes/${d.id}/previa`} className={`${c.btn} ${c.sm}`}>
                  <Icon name="check" size={15} />
                  Ver e confirmar peças
                </Link>
              )}
              {/* EN: Not active yet: the staff-only preview of the site. PT: Ainda não activa: a pré-visualização só da equipa. */}
              <a href={d.status === "active" || special ? `/pt/category/${props.data.slug ?? ""}` : `/gestao/coleccoes/${d.id}/ver?em=inicio`} target="_blank" rel="noopener noreferrer" className={`${c.btn} ${c.sm} ${mob.dOnly}`}>
                <Icon name="eye" size={15} />
                Pré-visualizar
              </a>
            </>
          )}
          <button type="button" className={`${c.btnPrimary} ${c.sm}`} disabled={pending} onClick={save}>
            Guardar
          </button>
          {/* EN: Phone (V3-M-G-Colecao-Editar): "Guardar · Activar colecção". PT: Telemóvel: também activar aqui. */}
          {d.id && !d.history && d.status !== "active" && (
            <button type="button" className={`${c.btn} ${c.sm} ${mob.mOnly}`} onClick={() => setConfirm(true)}>
              Activar {special ? "edição" : "colecção"}
            </button>
          )}
        </span>
      </div>
      <div className={k.cols}>
        <div className={k.stack}>
          <section className={d3.panel}>
            <div className={d3.panelHead}>
              <h2>Informação</h2>
            </div>
            <div className={k.body}>
              {!d.history && (
                <div className={c.seg} role="group" aria-label="Tipo">
                  <button type="button" aria-pressed={d.collectionType === "seasonal"} onClick={() => set({ collectionType: "seasonal" })}>
                    Colecção sazonal
                  </button>
                  <button type="button" aria-pressed={festive} onClick={() => set({ collectionType: "festive" })}>
                    Natal & Réveillon
                  </button>
                  <button type="button" aria-pressed={sale} onClick={() => set({ collectionType: "sale" })}>
                    Saldos
                  </button>
                  <button type="button" aria-pressed={special} onClick={() => set({ collectionType: "special", parentId: d.parentId ?? props.parents[0]?.id ?? null })}>
                    Edição especial
                  </button>
                  <Link href="/gestao/campanhas/nova">Campanha de preços</Link>
                </div>
              )}
              {/* EN: Natal & Réveillon and Saldos have no number («Colecção II»). PT: Natal & Réveillon e Saldos não têm número. */}
              <div className={festive || sale ? c.half : k.three}>
                <label className={c.field}>
                  <span className={c.lbl}>Nome</span>
                  <input className={c.input} value={d.name} onChange={(e) => set({ name: e.target.value })} />
                </label>
                {!festive && !sale && (
                  <label className={c.field}>
                    <span className={c.lbl}>Número</span>
                    <select className={c.select} value={d.number} onChange={(e) => set({ number: e.target.value })}>
                      <option value="">—</option>
                      {NUMBERS.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className={c.field}>
                  <span className={c.lbl}>Ano</span>
                  <input className={`${c.input} ${c.num}`} inputMode="numeric" value={d.year || ""} onChange={(e) => set({ year: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                </label>
              </div>
              {special && (
                <label className={c.field}>
                  <span className={c.lbl}>Dentro da colecção</span>
                  <select className={c.select} value={d.parentId ?? ""} onChange={(e) => set({ parentId: e.target.value || null })}>
                    {props.parents.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className={c.half}>
                <label className={c.field}>
                  <span className={c.lbl}>Início planeado</span>
                  <input type="date" className={`${c.input} ${c.num}`} value={d.startsOn} onChange={(e) => set({ startsOn: e.target.value })} />
                </label>
                <label className={c.field}>
                  <span className={c.lbl}>Fim planeado</span>
                  <input type="date" className={`${c.input} ${c.num}`} value={d.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
                </label>
              </div>
              {!d.history && (
                <>
                  <label className={c.field}>
                    <span className={c.lbl}>{festive || sale ? "Texto da secção" : "Texto curto"}</span>
                    <textarea className={`${c.input} ${k.area}`} value={d.description} onChange={(e) => set({ description: e.target.value })} />
                  </label>
                  {/* EN: Only the seasonal collection feeds the home page's opening (Natal & Réveillon and Saldos have their own
                      sections). PT: Só a sazonal alimenta a abertura do Início (Natal & Réveillon e Saldos têm secção própria). */}
                  {!special && !festive && !sale && (
                    <div className={k.box}>
                      <span className={c.label}>Na página inicial · entrada</span>
                      <label className={c.field}>
                        <span className={c.lbl}>Mensagem</span>
                        <textarea className={`${c.input} ${k.area}`} style={{ minHeight: 84 }} value={d.message} onChange={(e) => set({ message: e.target.value })} />
                      </label>
                      <div className={c.half}>
                        <label className={c.field}>
                          <span className={c.lbl}>Texto do botão</span>
                          <input className={c.input} value={d.buttonText} placeholder={`Descobrir ${d.name}`} onChange={(e) => set({ buttonText: e.target.value })} />
                        </label>
                        <label className={c.field}>
                          <span className={c.lbl}>Ligação do botão</span>
                          <select
                            className={c.select}
                            value={d.buttonLink === "auto" || !d.buttonLink ? "auto" : "custom"}
                            onChange={(e) => set({ buttonLink: e.target.value === "auto" ? "auto" : d.buttonLink === "auto" ? "category:" : d.buttonLink })}
                          >
                            <option value="auto">Esta colecção (automático)</option>
                            <option value="custom">Categoria, peça ou endereço…</option>
                          </select>
                          {d.buttonLink !== "auto" && d.buttonLink !== "" && (
                            <input className={c.input} value={d.buttonLink} placeholder="category:gala · product:8g1l7 · https://…" onChange={(e) => set({ buttonLink: e.target.value })} />
                          )}
                        </label>
                      </div>
                      <span className={c.xsMuted}>Aparece na entrada da página inicial enquanto esta colecção estiver activa; ao activar outra, entra a mensagem dela. Entre *asteriscos* fica em destaque.</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>

          <section className={d3.panel}>
            <div className={d3.panelHead}>
              <h2>Capas</h2>
            </div>
            <div className={k.body}>
              <input
                ref={cover}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  const form = new FormData();
                  form.set("file", f);
                  start(async () => {
                    const r = await uploadCoverAction(form);
                    if (r.ok && r.url) set({ imageUrl: r.url });
                    else setRes(r);
                  });
                }}
              />
              <div className={c.field} style={{ maxWidth: 640 }}>
                <span className={c.lbl}>{d.history ? "Capa · 3:4" : "Capa horizontal · 16:9"}</span>
                <div style={{ position: "relative" }}>
                  <button type="button" className={d.history ? k.coverTall : k.cover} onClick={() => cover.current?.click()}>
                    {d.imageUrl ? (
                      <Image src={d.imageUrl} alt="" fill sizes="640px" style={{ objectFit: "cover", objectPosition: "center 40%" }} />
                    ) : (
                      <>
                        <Icon name="image" size={26} />
                        <span className={c.xsMuted}>Arraste a imagem ou escolha um ficheiro</span>
                      </>
                    )}
                  </button>
                  {d.imageUrl && (
                    <span style={{ position: "absolute", right: 10, bottom: 10 }}>
                      <FrameButton url={d.imageUrl} kind={d.history ? "photo" : "cover"} title={`capa ${d.history ? "do arquivo" : "horizontal"}`} />
                    </span>
                  )}
                </div>
                <div className={c.note}>
                  <Icon name="info" size={16} />
                  <span className={c.xsMuted} style={{ color: "var(--ink)" }}>
                    {d.history
                      ? "Capa do arquivo: 3:4 · JPG ou WebP · até 2 MB."
                      : festive
                        ? "Topo da página da colecção, e foto da noite que não tiver a sua: 16:9 · mínimo 2400 × 1350 px · JPG ou WebP · até 2 MB."
                        : sale
                          ? "Topo da página da colecção (as capas da página inicial escolhem-se em «Capas das linhas»): 16:9 · mínimo 2400 × 1350 px · JPG ou WebP · até 2 MB."
                          : "Banner da página inicial e topo da página da colecção: 16:9 · mínimo 2400 × 1350 px · JPG ou WebP · até 2 MB."}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {festive && (
            <section className={d3.panel}>
              <div className={d3.panelHead}>
                <h2>Natal e Réveillon</h2>
              </div>
              <div className={k.body}>
                <input
                  ref={partCover}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    const key = coverFor;
                    e.target.value = "";
                    if (!f || !key) return;
                    const form = new FormData();
                    form.set("file", f);
                    start(async () => {
                      const r = await uploadCoverAction(form);
                      if (r.ok && r.url) setPartField(key, { imageUrl: r.url });
                      else setRes(r);
                    });
                  }}
                />
                <span className={c.xsMuted}>Na página inicial a secção divide-se em duas noites: cada parte com o seu nome, texto, foto e peças.</span>
                <div className={k.parts}>
                  {parts.map((p) => (
                    <div key={p.key} className={k.part} data-part={p.key}>
                      <button
                        type="button"
                        className={k.partCover}
                        onClick={() => {
                          setCoverFor(p.key);
                          partCover.current?.click();
                        }}
                      >
                        {p.imageUrl ? <Image src={p.imageUrl} alt="" fill sizes="320px" style={{ objectFit: "cover" }} /> : <Icon name="image" size={22} />}
                        <span className={k.partCoverLabel}>{p.imageUrl ? "Mudar foto" : "Foto ao alto · 4:5 · mín. 1200 × 1500"}</span>
                      </button>
                      <label className={c.field}>
                        <span className={c.lbl}>Nome</span>
                        <input className={c.input} value={p.name} onChange={(e) => setPartField(p.key, { name: e.target.value })} />
                      </label>
                      <label className={c.field}>
                        <span className={c.lbl}>Texto</span>
                        <textarea className={`${c.input} ${k.area}`} style={{ minHeight: 72 }} value={p.text} onChange={(e) => setPartField(p.key, { text: e.target.value })} />
                      </label>
                      <span className={c.xsMuted}>
                        {p.ids.filter((x) => inSet.has(x)).length} peças ·{" "}
                        <button
                          type="button"
                          className={c.textBtn}
                          style={{ padding: 0 }}
                          onClick={() => {
                            setPart(p.key);
                            document.getElementById("pecas-coleccao")?.scrollIntoView({ behavior: "smooth", block: "start" });
                          }}
                        >
                          escolher
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {sale && (
            // EN: Own cover of each line on the home page (owner 2026-12-17). PT: Capa própria de cada linha no Início.
            <section className={d3.panel}>
              <div className={d3.panelHead}>
                <h2>Capas das linhas</h2>
              </div>
              <div className={k.body}>
                <span className={c.xsMuted}>Na secção Saldos da página inicial, cada linha abre com a sua capa. Sem capa, mostra a foto da 1.ª peça da linha.</span>
                <div className={k.lineCovers}>
                  {shownLines.map((l) => {
                    const url = d.lineCovers[l.slug];
                    return (
                      <div key={l.slug} className={k.lineCoverBox}>
                        <label className={k.lineCover}>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            hidden
                            aria-label={`Capa de ${l.name}`}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (f) uploadLineCover(l.slug, f);
                            }}
                          />
                          {url ? <Image src={url} alt="" fill sizes="320px" style={{ objectFit: "cover", objectPosition: "center 25%" }} /> : <Icon name="image" size={22} />}
                          <span className={k.partCoverLabel}>{url ? "Mudar capa" : "Escolher capa"}</span>
                        </label>
                        <div className={k.lineCoverFoot}>
                          <b>{l.name}</b>
                          {url && (
                            <button
                              type="button"
                              className={c.textBtn}
                              style={{ padding: 0 }}
                              onClick={() => {
                                const next = { ...d.lineCovers };
                                delete next[l.slug];
                                set({ lineCovers: next });
                              }}
                            >
                              Tirar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className={c.note}>
                  <Icon name="info" size={16} />
                  <span className={c.xsMuted} style={{ color: "var(--ink)" }}>
                    Horizontal 4:3 · mínimo 1600 × 1200 px · JPG ou WebP · até 2 MB. No telemóvel a capa fica ao alto (4:5) e corta os lados: manter a peça ao centro. Guarde a colecção depois de escolher.
                  </span>
                </div>
              </div>
            </section>
          )}

          {sale && (
            <section className={d3.panel}>
              <div className={d3.panelHead}>
                <h2>Desconto dos saldos</h2>
              </div>
              <div className={k.body}>
                <div className={c.half}>
                  <label className={c.field}>
                    <span className={c.lbl}>Desconto por omissão</span>
                    <input className={`${c.input} ${c.num}`} inputMode="numeric" value={`${d.salePercent} %`} onChange={(e) => set({ salePercent: Math.min(90, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
                  </label>
                  <span className={c.xsMuted} style={{ alignSelf: "end" }}>
                    Cada peça pode ter o seu % (nas peças, em baixo, ou na 2.ª coluna do Excel). O preço de saldo só vale enquanto a colecção estiver activa: ao desactivar, os preços voltam sozinhos.
                  </span>
                </div>
              </div>
            </section>
          )}

          {!d.history && (
            <section className={d3.panel} id="pecas-coleccao">
              <div className={d3.panelHead}>
                <h2>Peças da colecção</h2>
              </div>
              <div className={k.body}>
                {festive ? (
                  <nav className={d3.tabs} aria-label="Partes">
                    {parts.map((p) => (
                      <a
                        key={p.key}
                        href="#"
                        aria-current={p.key === part ? "page" : undefined}
                        onClick={(e) => {
                          e.preventDefault();
                          setPart(p.key);
                        }}
                      >
                        {p.name} <span className={d3.count}>{p.ids.filter((x) => inSet.has(x)).length}</span>
                      </a>
                    ))}
                  </nav>
                ) : (
                  !special && (
                    <nav className={d3.tabs} aria-label="Linhas">
                      {shownLines.map((l) => (
                        <a
                          key={l.slug}
                          href="#"
                          aria-current={l.slug === line ? "page" : undefined}
                          onClick={(e) => {
                            e.preventDefault();
                            setLine(l.slug);
                            setType(null);
                          }}
                        >
                          {l.name} <span className={d3.count}>{counts[l.slug] ?? 0}</span>
                        </a>
                      ))}
                    </nav>
                  )
                )}
                {!special && !festive && (
                  <div className={k.chips}>
                    <button type="button" className={k.chip} data-on={!type || undefined} onClick={() => setType(null)}>
                      Todos
                    </button>
                    {lineTypes.map((t) => (
                      <button key={t.id} type="button" className={k.chip} data-on={type === t.id || undefined} onClick={() => setType(t.id)}>
                        {t.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* EN: Same picker as "Nova campanha". PT: A mesma escolha de «Nova campanha». */}
                <div className={k.pickBox}>
                  <span className={c.lbl}>Juntar peças{festive ? ` ao ${parts.find((p) => p.key === part)?.name ?? ""}` : ""} · da loja ou do armazém</span>
                  <div className={k.chips}>
                    <button type="button" className={k.chip} data-on={picker === "collection" || undefined} onClick={() => setPicker(picker === "collection" ? null : "collection")}>
                      Colecção
                    </button>
                    <button type="button" className={k.chip} data-on={picker === "occasion" || undefined} onClick={() => setPicker(picker === "occasion" ? null : "occasion")}>
                      Ocasiões
                    </button>
                    {props.groups.departments.map((g) => (
                      <button key={g.id} type="button" className={k.chip} disabled={pending} onClick={() => fromGroup(g.id)}>
                        {g.name}
                      </button>
                    ))}
                    <button type="button" className={k.chip} data-on={picker === "type" || undefined} onClick={() => setPicker(picker === "type" ? null : "type")}>
                      Tipo de peça
                    </button>
                    <button type="button" className={k.chip} data-on={picker === "codes" || undefined} onClick={() => setPicker(picker === "codes" ? null : "codes")}>
                      Peça a peça
                    </button>
                    <button type="button" className={k.chip} onClick={() => excel.current?.click()}>
                      Importar Excel
                    </button>
                    <input
                      ref={excel}
                      type="file"
                      accept=".xlsx"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        const form = new FormData();
                        form.set("file", f);
                        start(async () => {
                          const r = await codesExcelAction(form);
                          if ("error" in r) setNote(r.error);
                          else fromCodes(r);
                        });
                      }}
                    />
                  </div>
                  {picker && picker !== "codes" && (
                    <select className={c.select} style={{ maxWidth: 320 }} defaultValue="" onChange={(e) => fromGroup(e.target.value)} disabled={pending}>
                      <option value="">Escolha…</option>
                      {(picker === "collection" ? props.groups.collections.filter((g) => g.id !== d.id) : picker === "occasion" ? props.groups.occasions : props.groups.types).map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {picker === "codes" && (
                    <div className={k.adder}>
                      <span className={c.row} style={{ gap: 8 }}>
                        <label className={d3.search} style={{ flex: 1 }}>
                          <Icon name="search" size={16} />
                          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Procurar pelo código" aria-label="Procurar peça" autoFocus />
                        </label>
                      </span>
                      {candidates.length > 0 && (
                        <div className={k.pickGrid}>
                          {candidates.slice(0, 24).map((p) => (
                            <button key={p.id} type="button" className={k.pickCard} onClick={() => addIds([p.id])} title={`Juntar ${p.code}`}>
                              <span className={k.pickPhoto}>{p.image ? <Image src={p.image} alt="" fill sizes="96px" style={{ objectFit: "cover" }} /> : <Icon name="image" size={16} />}</span>
                              <span className={k.pickCode}>{p.code}</span>
                              <span className={c.xsMuted}>{p.type}</span>
                              <span className={k.pickPlus} aria-hidden="true">
                                <Icon name="plus" size={12} />
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      <span className={c.row} style={{ gap: 8 }}>
                        <input className={c.input} value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="Ou cole vários códigos: 8G125 8G159 61348 …" />
                        <button
                          type="button"
                          className={`${c.btn} ${c.sm}`}
                          disabled={!codes.trim()}
                          onClick={() => {
                            fromCodes(codes.split(/[\s,;]+/).filter(Boolean).map((code) => ({ code, percent: null })));
                            setCodes("");
                          }}
                        >
                          Juntar
                        </button>
                      </span>
                    </div>
                  )}
                  <span className={c.help}>
                    Um clique junta o grupo inteiro; depois tire o que não quer com o ×. {sale ? "No Excel, a 2.ª coluna pode trazer o desconto de cada peça." : "Excel: códigos na 1.ª coluna."}
                  </span>
                  {note && (
                    <span className={c.xsMuted} role="status">
                      {note}
                    </span>
                  )}
                </div>

                <div className={k.chips} role="group" aria-label="Fotografia">
                  {([[null, "Todas", allLinePieces.length], ["sem", "Sem foto", noPhoto], ["com", "Com foto", allLinePieces.length - noPhoto]] as const).map(([key, label, n]) => (
                    <button key={label} type="button" className={k.chip} data-on={photo === key || undefined} aria-pressed={photo === key} onClick={() => setPhoto(key)}>
                      {label} {n}
                    </button>
                  ))}
                </div>

                <div className={k.grid}>
                  {linePieces.slice(0, 120).map((p) => (
                    <div key={p.id} className={k.piece}>
                      <div className={k.photo}>
                        {p.image && <Image src={p.image} alt="" fill sizes="140px" style={{ objectFit: "cover" }} />}
                        {sale ? (
                          <span className={k.badge} style={{ background: "var(--danger)" }}>
                            −{pctOf(p.id)}%
                          </span>
                        ) : (
                          p.status !== "Publicada" && <span className={k.badge}>{p.status === "Armazém" ? "Rascunho" : "Indisponível"}</span>
                        )}
                        <button type="button" className={k.remove} aria-label={`Tirar ${p.code}`} onClick={() => removePiece(p.id)}>
                          <Icon name="close" size={12} />
                        </button>
                      </div>
                      <span className={c.xsMuted} style={{ color: "var(--ink)" }}>
                        <b style={{ fontWeight: 500 }}>{p.code}</b> · {p.status}
                      </span>
                      {!p.image && (
                        <Link href={`/gestao/produtos/${p.id}`} target="_blank" className={c.xsMuted} style={{ textDecoration: "underline" }}>
                          Juntar foto
                        </Link>
                      )}
                      {sale && (
                        <>
                          <span className={c.xsMuted}>
                            <s>{mt(p.price)}</s> <span style={{ color: "var(--danger)" }}>{mt(Math.round((p.price * (100 - pctOf(p.id))) / 100))}</span>
                          </span>
                          <input
                            className={`${c.input} ${c.num}`}
                            style={{ height: 32 }}
                            aria-label={`Desconto de ${p.code}`}
                            value={`${pctOf(p.id)} %`}
                            onChange={(e) => {
                              const v = Math.min(90, Number(e.target.value.replace(/\D/g, "")) || 0);
                              setOverrides((cur) => {
                                const next = { ...cur };
                                if (!v || v === d.salePercent) delete next[p.id];
                                else next[p.id] = v;
                                return next;
                              });
                            }}
                          />
                        </>
                      )}
                    </div>
                  ))}
                </div>
                {linePieces.length > 120 && <span className={c.xsMuted}>A mostrar 120 de {linePieces.length}.</span>}
                {!linePieces.length && <span className={c.xsMuted}>{photo ? `Nenhuma peça ${photo} foto aqui.` : "Ainda sem peças aqui. Use os botões acima."}</span>}
              </div>
            </section>
          )}
        </div>

        <div className={k.stack}>
          <section className={d3.panel}>
            <div className={d3.panelHead}>
              <h2>Estado</h2>
            </div>
            <div className={k.body}>
              <span className={c.st} data-tone={d.status === "active" ? "ok" : d.status === "scheduled" ? "warn" : undefined} style={{ alignSelf: "flex-start" }}>
                {d.status === "active" ? "Activa" : d.status === "scheduled" ? `Agendada · entra a ${ptDate(props.data.startsOn)}` : d.status === "archived" ? (d.history ? "Arquivada · histórico" : "Arquivada") : "Rascunho"}
              </span>
              {!d.history && d.id && !special && <span className={c.small} style={{ color: "var(--muted)" }}>{props.activeName ? `Colecção activa agora: ${props.activeName}.` : "Nenhuma colecção activa."}</span>}
              {d.id && !d.history && d.status !== "active" && (
                <button type="button" className={`${c.btnPrimary} ${c.sm} ${c.full}`} onClick={() => setConfirm(true)}>
                  Activar {special ? "edição" : "colecção"}
                </button>
              )}
              {/* EN: Scheduled: goes live by itself on the saved start date. PT: Agendar: entra sozinha na data de início guardada. */}
              {d.id && !d.history && !special && d.status === "scheduled" && (
                <>
                  <span className={c.xsMuted}>
                    Entra sozinha nesse dia, no lugar da colecção activa, e sai a seguir a {ptDate(props.data.endsOn) || "ser desactivada"}.
                  </span>
                  {warehouseTick}
                  <button type="button" className={`${c.btn} ${c.sm} ${c.full}`} disabled={pending} onClick={() => schedule(false)}>
                    Tirar da agenda
                  </button>
                </>
              )}
              {d.id && !d.history && !special && d.status !== "scheduled" && props.data.startsOn > props.today && (
                <>
                  {warehouseTick}
                  <button type="button" className={`${c.btn} ${c.sm} ${c.full}`} disabled={pending} onClick={() => schedule(true)}>
                    Agendar para {ptDate(props.data.startsOn)}
                  </button>
                </>
              )}
              {d.id && !d.history && d.status === "active" && (
                <button type="button" className={`${c.btn} ${c.sm} ${c.full}`} disabled={pending} onClick={() => setDeactivating(true)}>
                  Desactivar
                </button>
              )}
              {!d.id && <span className={c.xsMuted}>Guarde primeiro para poder activar.</span>}
            </div>
          </section>

          {props.special.length > 0 && (
            <section className={d3.panel}>
              <div className={d3.panelHead}>
                <h2>Edição especial ligada</h2>
              </div>
              <div className={k.body}>
                {props.special.map((s) => (
                  <a key={s.id} href={`/gestao/coleccoes/${s.id}`} className={c.row} style={{ gap: 12 }}>
                    <span className={k.thumb}>{s.imageUrl && <Image src={s.imageUrl} alt="" fill sizes="48px" style={{ objectFit: "cover" }} />}</span>
                    <span className={c.small}>
                      <b style={{ fontWeight: 500 }}>{s.name}</b>
                      <br />
                      <span style={{ color: "var(--muted)" }}>{s.dates}</span>
                    </span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {!d.history && !special && (
            <section className={d3.panel}>
              <div className={d3.panelHead}>
                <h2>No site</h2>
              </div>
              <div className={k.body} style={{ gap: 8 }}>
                {(festive
                  ? [`Menu: “${d.name}”`, "Secção Natal & Réveillon na página inicial: duas noites, com contagem para o dia 24 e a meia-noite", "Página da colecção com Natal / Réveillon"]
                  : sale
                    ? [`Menu: “${d.name}”`, `Secção Saldos na página inicial: até −${Math.max(d.salePercent, ...Object.values(overrides))}%, Festa, Executiva e Acessórios`, "Preço riscado e selo −% em todo o site", "Página da colecção com Festa / Executiva / Acessórios", "Os preços voltam sozinhos ao desactivar"]
                    : [`Menu: “${d.name}”`, `Botão do hero: “Comprar ${d.name}”`, "Secção Colecção na página inicial", "Mensagem e botão desta colecção nessa secção", "Selo “Novo” ao entrar na colecção"]
                ).map((x) => (
                  <span key={x} className={c.row} style={{ gap: 8, fontSize: 14 }}>
                    <Icon name="check" size={14} />
                    {x}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {confirm && d.id && (
        <div className={c.modalBack} onClick={(e) => e.target === e.currentTarget && setConfirm(false)}>
          <div className={c.modal} role="dialog" aria-modal="true" aria-label={`Activar ${d.name}`} style={{ width: 600 }}>
            <div className={c.panelH}>
              <h3>Activar a {d.name}?</h3>
            </div>
            <div className={c.panelB}>
              <p className={c.small}>
                {special || !props.activeName || !exclusive ? (
                  <>
                    A <b>{d.name}</b> passa a aparecer no site{props.activeName && !special ? <>, ao lado da <b>{props.activeName}</b></> : ""}.
                  </>
                ) : (
                  <>
                    {festive || sale ? (
                      <>
                        Activar a <b>{d.name}</b> vai desactivar a <b>{props.activeName}</b>: a secção dela sai da página inicial e do menu, e entra a da {d.name}.
                      </>
                    ) : (
                      <>
                        Activar a <b>{d.name}</b> vai substituir a <b>{props.activeName}</b> no site, no menu e no botão da página inicial (“Comprar {d.name}”).
                      </>
                    )}
                  </>
                )}
              </p>
              <div className={c.kv}>
                <span>Peças disponíveis</span>
                <b className={c.num}>
                  {props.check.available} de {props.check.total}
                </b>
              </div>
              <div className={c.kv}>
                <span>Indisponíveis (vendidas, sem stock ou em rascunho)</span>
                <b className={c.num} style={{ color: "var(--warning)" }}>
                  {props.check.total - props.check.available}
                </b>
              </div>
              {/* EN: One active collection at a time by default; the rule can be switched off here (owner 2026-12-13).
                  PT: Uma colecção activa de cada vez por omissão; a regra desliga-se aqui (dona 13-12-2026). */}
              {props.activeName && !special && (
                <label className={c.small} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 4 }}>
                  <input type="checkbox" checked={exclusive} onChange={(e) => setExclusive(e.target.checked)} />
                  <span>
                    Desactivar a <b>{props.activeName}</b> (fica arquivada, com as ligações às peças guardadas)
                    <br />
                    <span className={c.xsMuted}>Desligue para as duas ficarem activas ao mesmo tempo: cada uma com a sua secção na página inicial.</span>
                  </span>
                </label>
              )}

              {/* EN: The shop follows the collection change (owner 2026-11-23). PT: A loja acompanha a mudança de colecção. */}
              <fieldset style={{ border: 0, padding: 0, margin: "8px 0 0", display: "flex", flexDirection: "column", gap: 8 }}>
                <legend className={c.small} style={{ fontWeight: 500, marginBottom: 6 }}>
                  Loja e armazém
                </legend>
                {!special && (
                  <>
                    <label className={c.small} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                      <input type="radio" name="send" checked={send === "all"} onChange={() => setSend("all")} />
                      <span>
                        Tirar da loja todas as peças que não são da {d.name} <b className={c.num}>({props.shop.all})</b> e enviá-las para o armazém
                      </span>
                    </label>
                    {props.activeName && exclusive && (
                      <label className={c.small} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                        <input type="radio" name="send" checked={send === "previous"} onChange={() => setSend("previous")} />
                        <span>
                          Enviar para o armazém só as peças da {props.activeName} <b className={c.num}>({props.shop.previous})</b>
                        </span>
                      </label>
                    )}
                  </>
                )}
                <label className={c.small} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <input type="radio" name="send" checked={send === "keep"} onChange={() => setSend("keep")} />
                  <span>Não tirar nada da loja</span>
                </label>
                <label className={c.small} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 4 }}>
                  <input type="checkbox" checked={publishNew} onChange={(e) => setPublishNew(e.target.checked)} />
                  <span>
                    Pôr na loja as peças da {d.name} que estão no armazém <b className={c.num}>({props.shop.toShop})</b>
                  </span>
                </label>
                <span className={c.xsMuted}>
                  {props.shop.fixedNames.length ? `Ficam sempre na loja: ${props.shop.fixedNames.join(", ")}` : "Nenhum grupo fixo na loja"}
                  {props.shop.fixed ? ` · ${props.shop.fixed} peças fixas` : ""}. Muda-se em Produtos → Fixas na loja.
                </span>
              </fieldset>
              <div className={c.end}>
                <button type="button" className={`${c.btn} ${c.sm}`} onClick={() => setConfirm(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className={`${c.btnPrimary} ${c.sm}`}
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await setCollectionStatusAction(d.id!, "active", { send: !exclusive && send === "previous" ? "keep" : send, publishNew, exclusive });
                      setRes(r);
                      if (r.ok) {
                        set({ status: "active" });
                        setConfirm(false);
                        router.refresh();
                      }
                    })
                  }
                >
                  Activar {d.name}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deactivating && d.id && (
        <div className={c.modalBack} onClick={(e) => e.target === e.currentTarget && setDeactivating(false)}>
          <div className={c.modal} role="dialog" aria-modal="true" aria-label={`Desactivar ${d.name}`} style={{ width: 520 }}>
            <div className={c.panelH}>
              <h3>Desactivar a {d.name}?</h3>
            </div>
            <div className={c.panelB}>
              <p className={c.small}>A colecção sai do site e do menu e fica arquivada, com as peças ligadas.</p>
              <label className={c.small} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <input type="checkbox" checked={sendOwn} onChange={(e) => setSendOwn(e.target.checked)} />
                <span>
                  Enviar as peças desta colecção para o armazém <b className={c.num}>({props.shop.own})</b>
                </span>
              </label>
              {props.shop.fixedNames.length > 0 && <span className={c.xsMuted}>As peças fixas ({props.shop.fixedNames.join(", ")}) ficam na loja.</span>}
              <div className={c.end}>
                <button type="button" className={`${c.btn} ${c.sm}`} onClick={() => setDeactivating(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className={`${c.btnPrimary} ${c.sm}`}
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await setCollectionStatusAction(d.id!, "archived", { send: sendOwn ? "this" : "keep" });
                      setRes(r);
                      if (r.ok) {
                        set({ status: "archived" });
                        setDeactivating(false);
                        router.refresh();
                      }
                    })
                  }
                >
                  Desactivar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
