"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { uploadContentFileAction } from "@/app/gestao/actions/content";
import { getFrameAction, saveFrameAction } from "@/app/gestao/actions/framing";
import { Icon } from "@/components/ui/Icon";
import s from "./admin.module.css";
import { FRAME_DEFAULT, type Frame, type FrameKind } from "@/data/framing";
import { FrameButton, FrameDialog, look } from "./FrameDialog";

/**
 * EN: Generic editor for a section's fields (stored as JSON). Texts { pt, en } get two boxes; image/video paths get
 *     an upload button; lists can grow and shrink. New sections work without writing a new form.
 * PT: Editor genérico dos campos de uma secção (guardados em JSON). Textos { pt, en } têm duas caixas; imagens e
 *     vídeos têm botão de carregar; listas podem crescer e encolher.
 */

const LABELS: Record<string, string> = {
  eyebrow: "Sobretítulo",
  title: "Título",
  body: "Texto",
  cta: "Texto do botão",
  label: "Texto do botão",
  primaryCta: "Botão principal",
  secondaryCta: "Botão secundário",
  linkLabel: "Texto da ligação",
  href: "Ligação",
  image: "Imagem",
  images: "Imagens",
  alt: "Texto alternativo",
  badge: "Selo sobre a imagem",
  messages: "Mensagens",
  mode: "Comportamento da barra",
  startsAt: "Mostrar a partir de",
  endsAt: "Até",
  cards: "Cartões",
  steps: "Passos",
  items: "Itens",
  whatsapp: "WhatsApp (só dígitos, com 258)",
  hoursLine: "Linha do horário",
  showPaymentLogos: "Mostrar logótipos de pagamento",
  icon: "Ícone",
  // EN: Home sections of design V3. PT: Secções do Início do V3.
  message: "Mensagem",
  showTitle: "Mostrar frase e botão (senão, só a etiqueta)",
  videoBadge: "Etiqueta sobre o vídeo",
  imageBadge: "Etiqueta sobre a imagem",
  videoLabel: "Descrição do vídeo (acessibilidade)",
  imageAlt: "Descrição da imagem (acessibilidade)",
  subtitle: "Subtítulo",
  count: "Quantas peças",
  collection: "Colecção (endereço, ex.: essenza)",
  lines: "Linhas",
  line: "Linha",
  links: "Ligações",
  link: "Ligação",
  position: "Enquadramento da imagem",
  visible: "Visível",
  band: "Faixa escura",
  pill: "Etiqueta",
  note: "Nota",
  card: "Cartão",
  experience: "A experiência Eterna",
  step: "Passo",
  tabs: "Separadores",
  tab: "Separador",
  seconds: "Segundos até mudar sozinho (carrossel)",
  quote: "Citação",
  values: "Valores",
  value: "Valor",
  figures: "Números",
  figure: "Número",
  founderLabel: "Nome da fundadora",
  founderCaption: "Legenda da fundadora",
  teamTitle: "Título da equipa",
  teamCaption: "Legenda da equipa",
  socialEyebrow: "Sobretítulo das redes sociais",
  socialTitle: "Título das redes sociais",
  socialImages: "Imagens das redes sociais",
  stores: "Lojas",
  store: "Loja",
  code: "Código",
  name: "Nome",
  action: "Texto do botão",
  description: "Descrição",
  mapsUrl: "Ligação do mapa (Google Maps)",
  team: "Foto da equipa",
  founder: "Foto da fundadora",
  signature: "Assinatura",
  video: "Vídeo",
  poster: "Imagem de capa do vídeo",
  clips: "Mais vídeos (passam em slides, um a seguir ao outro)",
  clip: "Vídeo",
};

// EN: Hero media, slides and effects are edited on their own page. PT: Media, slides e efeitos do topo têm página própria.
const HIDDEN = new Set([
  "seconds", // EN: old Acessórios slides. PT: antigos slides dos Acessórios.
  "contain",
  // EN: Old text framing ("center 22%"): replaced by "Enquadrar" per device. PT: Substituído por "Enquadrar".
  "position",
  "media",
  "videoDesktop",
  "videoMobile",
  "poster",
  "posterMobile",
  "parallax",
  "parallaxIntensity",
  "autoplay",
  "loop",
  "slides",
  "slidesAuto",
  "progress",
  "reveal",
  "scrollbar",
]);

// EN: Fields with a fixed set of choices (shown as a list). PT: Campos com escolhas fixas (lista).
const CHOICES: Record<string, [string, string][]> = {
  mode: [
    ["fixed", "Fixa: em cima do cabeçalho, sai ao descer a página (actual)"],
    ["auto", "Esconde ao descer e volta ao subir (por cima da página, sem a aumentar)"],
    ["off", "Desligada (nunca aparece, nem com campanhas ou épocas)"],
  ],
};

type Json = unknown;
const isLocalized = (v: Json): v is { pt: string; en: string } =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 2 && "pt" in v && "en" in v;
const isMedia = (key: string, v: Json) => typeof v === "string" && (/image|poster|video/i.test(key) || /\.(webp|jpe?g|png|mp4)$/.test(v));
const label = (key: string) => LABELS[key] ?? key;

function Upload({ onDone, accept }: { onDone: (url: string) => void; accept: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button type="button" className={`${s.btnOutline} ${s.small}`} disabled={busy} onClick={() => ref.current?.click()}>
        <Icon name="upload" size={14} />
        {busy ? "A carregar…" : "Substituir"}
      </button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          const form = new FormData();
          form.set("file", file);
          const r = await uploadContentFileAction(form);
          setBusy(false);
          if (r.ok && r.url) onDone(r.url);
          else setError(r.message ?? "Erro");
        }}
      />
      {error && <span className={s.hint} style={{ color: "var(--danger)" }}>{error}</span>}
    </>
  );
}

export function MediaField({ name, value, onChange, frame }: { name: string; value: string; onChange: (v: string) => void; frame?: FrameKind }) {
  const video = /\.mp4$/.test(value) || /video/i.test(name);
  const pdf = /\.pdf$/i.test(value) || /pdf/i.test(name);
  return (
    <div className={s.fieldset}>
      <span className={s.label}>{label(name)}</span>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        {value &&
          (pdf ? (
            <a href={value} target="_blank" rel="noopener noreferrer" className={s.a}>
              Abrir PDF ↗
            </a>
          ) : video ? (
            <video src={value} muted style={{ width: 120, height: 72, objectFit: "cover", background: "var(--blush-light)" }} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- EN: preview of any path. PT: pré-visualização.
            <img src={value} alt="" style={{ width: 96, height: 72, objectFit: "cover", background: "var(--blush-light)" }} />
          ))}
        <input className={s.input} style={{ flex: "1 1 200px" }} value={value} onChange={(e) => onChange(e.target.value)} />
        <Upload onDone={onChange} accept={video ? "video/mp4" : pdf ? "application/pdf" : "image/jpeg,image/png,image/webp"} />
        {value && !pdf && <FrameButton url={value} kind={video ? "video" : (frame ?? "cover")} title={label(name)} className={`${s.btnOutline} ${s.small}`} />}
      </div>
    </div>
  );
}

/**
 * EN: One block per photo / video of the site content (owner 2026-12-10): computer and phone side by side. The phone
 *     uses the computer's file and framing until a box breaks the link: "Foto própria no telemóvel" (another file,
 *     with its own framing) or "Enquadramento próprio no telemóvel" (same file, framed apart). Products never use it.
 * PT: Um bloco por foto / vídeo do conteúdo do site (dona 10-12-2026): computador e telemóvel lado a lado. O telemóvel
 *     usa o ficheiro e o enquadramento do computador até uma caixa cortar a ligação: "Foto própria no telemóvel"
 *     (outro ficheiro, com o seu enquadramento) ou "Enquadramento próprio no telemóvel" (o mesmo ficheiro, enquadrado à
 *     parte). Os produtos nunca o usam.
 */
export function MediaBlock({ name, value, phone, onChange, onPhoneChange }: { name: string; value: string; phone: string | null; onChange: (v: string) => void; onPhoneChange: (v: string | null) => void }) {
  const video = /\.mp4$/i.test(value) || /video/i.test(name);
  const kind: FrameKind = video ? "video" : "cover";
  const [frame, setFrame] = useState<Frame>(FRAME_DEFAULT);
  const [phoneFrame, setPhoneFrame] = useState<Frame>(FRAME_DEFAULT);
  const [open, setOpen] = useState<null | { url: string; device: "d" | "m"; title: string }>(null);
  const framable = (u: string) => !!u && u.startsWith("/");
  const load = useCallback(() => {
    // EN: Without framing rights the previews stay unframed. PT: Sem permissão de enquadrar, ficam sem enquadramento.
    if (framable(value)) getFrameAction(value).then(setFrame, () => {});
    if (phone && framable(phone)) getFrameAction(phone).then(setPhoneFrame, () => {});
  }, [value, phone]);
  useEffect(load, [load]);

  const ownFile = phone !== null;
  const ownFrame = !ownFile && !!frame.m;
  const phoneLook = ownFile && phone !== value ? phoneFrame : frame.m ? { ...frame, ...frame.m } : frame;
  const preview = (url: string, f: Frame, ratio: string) => (
    <div style={{ position: "relative", aspectRatio: ratio, width: "100%", overflow: "hidden", background: "var(--blush-light)" }}>
      {url &&
        (video ? (
          <video src={url} muted preload="metadata" style={look(f)} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- EN: preview of any path. PT: pré-visualização.
          <img src={url} alt="" style={look(f)} />
        ))}
    </div>
  );
  const what = video ? "vídeo" : "foto";

  return (
    <div className={s.fieldset} style={{ padding: 12, border: "1px solid var(--line)" }}>
      <span className={s.label}>{label(name)}</span>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
        <div className={s.fieldset}>
          <span className={s.hint}>Computador</span>
          {preview(value, frame, video ? "1440 / 520" : "16 / 9")}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Upload onDone={onChange} accept={video ? "video/mp4" : "image/jpeg,image/png,image/webp"} />
            {framable(value) && (
              <button type="button" className={`${s.btnOutline} ${s.small}`} onClick={() => setOpen({ url: value, device: "d", title: `${label(name)} · computador` })}>
                <Icon name="crop" size={13} />
                Enquadrar
              </button>
            )}
          </div>
        </div>
        <div className={s.fieldset}>
          <span className={s.hint}>Telemóvel</span>
          <div style={{ width: "62%" }}>{preview(phone ?? value, phoneLook, video ? "390 / 300" : "4 / 5")}</div>
          <label className={s.check}>
            <input type="checkbox" checked={ownFile} onChange={(e) => onPhoneChange(e.target.checked ? value : null)} />
            {video ? "Vídeo próprio" : "Foto própria"} no telemóvel
          </label>
          {!ownFile && framable(value) && (
            <label className={s.check}>
              <input
                type="checkbox"
                checked={ownFrame}
                onChange={async (e) => {
                  if (e.target.checked) return setOpen({ url: value, device: "m", title: `${label(name)} · telemóvel` });
                  await saveFrameAction(value, { ...frame, m: undefined });
                  load();
                }}
              />
              Enquadramento próprio no telemóvel
            </label>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {ownFile && <Upload onDone={(v) => onPhoneChange(v)} accept={video ? "video/mp4" : "image/jpeg,image/png,image/webp"} />}
            {(ownFile ? framable(phone ?? "") : ownFrame) && (
              <button
                type="button"
                className={`${s.btnOutline} ${s.small}`}
                onClick={() =>
                  // EN: Own file still equal to the computer's: frame the phone side only. PT: Ainda o mesmo ficheiro: só o lado do telemóvel.
                  setOpen(ownFile && phone !== value ? { url: phone ?? "", device: "d", title: `${label(name)} · telemóvel` } : { url: value, device: "m", title: `${label(name)} · telemóvel` })
                }
              >
                <Icon name="crop" size={13} />
                Enquadrar
              </button>
            )}
          </div>
          {!ownFile && !ownFrame && <span className={s.hint}>Igual ao computador (a mesma {what} e o mesmo enquadramento).</span>}
        </div>
      </div>
      <details>
        <summary className={s.hint} style={{ cursor: "pointer" }}>
          Endereço do ficheiro
        </summary>
        <div className={s.fieldset} style={{ marginTop: 8 }}>
          <input className={s.input} aria-label="Endereço · computador" value={value} onChange={(e) => onChange(e.target.value)} />
          {ownFile && <input className={s.input} aria-label="Endereço · telemóvel" value={phone ?? ""} onChange={(e) => onPhoneChange(e.target.value)} />}
        </div>
      </details>
      {open &&
        createPortal(
          <FrameDialog
            url={open.url}
            kind={kind}
            title={open.title}
            device={open.device}
            onClose={() => {
              setOpen(null);
              load();
            }}
          />,
          document.body,
        )}
    </div>
  );
}

/**
 * EN: Groups that open one at a time (owner 2026-12-10: "while editing one part, the other closes").
 * PT: Grupos que abrem um de cada vez (dona 10-12-2026: "se eu estiver a editar uma parte, a outra fecha").
 */
function Accordion({ items, initial = 0 }: { items: { title: string; body: ReactNode }[]; initial?: number }) {
  const [open, setOpen] = useState(initial);
  return (
    <div style={{ display: "flex", flexDirection: "column", border: "1px solid var(--line)" }}>
      {items.map((it, i) => (
        <section key={i} style={{ borderTop: i ? "1px solid var(--line)" : undefined }}>
          <button
            type="button"
            aria-expanded={open === i}
            onClick={() => setOpen(open === i ? -1 : i)}
            style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 16px", border: 0, background: open === i ? "var(--blush-light)" : "none", cursor: "pointer", textAlign: "left" }}
          >
            <span className={s.legend} style={{ padding: 0 }}>
              {it.title}
            </span>
            <span aria-hidden="true" style={{ transform: open === i ? "rotate(180deg)" : undefined, transition: "transform var(--dur-ui) var(--ease-out)", display: "inline-flex" }}>
              <Icon name="chevronDown" size={16} />
            </span>
          </button>
          {open === i && (
            <div className={s.fieldset} style={{ padding: "4px 16px 20px" }}>
              {it.body}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/**
 * EN: Fields of a section in the order of the page, in named groups (owner 2026-12-10: "organised logically").
 * PT: Campos de uma secção pela ordem da página, em grupos com nome (dona 10-12-2026: "organizado de forma lógica").
 */
export const GROUPS: Record<string, [string, string[]][]> = {
  colecao: [
    ["Colecção", ["collection"]],
    ["Roupa de Festa e Roupa Executiva", ["lines"]],
  ],
  noivas: [
    ["Faixa em vídeo", ["video", "poster", "videoLabel", "clips", "pill"]],
    ["Título e texto", ["title", "body"]],
    ["Cartões", ["cards"]],
    ["A experiência Eterna", ["experience"]],
    ["Faixa escura", ["band"]],
  ],
  acessorios: [
    ["Título", ["eyebrow", "title"]],
    ["Festa e Executivos · palavras, textos e ligações (a foto só aparece se faltarem peças em fundo branco)", ["tabs"]],
  ],
  modeladores: [
    ["Imagem", ["image"]],
    ["Texto e botão", ["eyebrow", "title", "body", "linkLabel", "href"]],
  ],
  sobre: [
    ["1 · Fundadora", ["founder", "founderLabel", "founderCaption", "eyebrow", "title", "body", "quote", "signature"]],
    ["2 · A nossa equipa", ["team", "teamTitle", "teamCaption"]],
    ["3 · Missão, visão e valores", ["values"]],
    ["4 · Números", ["figures"]],
    ["5 · Redes sociais", ["socialEyebrow", "socialTitle", "socialImages"]],
  ],
  contactos: [
    ["Título", ["eyebrow", "title", "mapsUrl"]],
    ["Lojas", ["stores"]],
  ],
};

export function FieldEditor({ name, value, onChange, group }: { name: string; value: Json; onChange: (v: Json) => void; group?: string }) {
  if (HIDDEN.has(name)) return null;

  if (isLocalized(value)) {
    const long = value.pt.length > 70 || value.pt.includes("\n") || name === "body";
    const Box = long ? "textarea" : "input";
    return (
      <div className={s.row2}>
        {(["pt", "en"] as const).map((l) => (
          <label key={l} className={s.label}>
            {label(name)} ({l.toUpperCase()})
            <Box className={long ? s.textarea : s.input} rows={long ? 3 : undefined} value={value[l]} onChange={(e) => onChange({ ...value, [l]: e.target.value })} />
          </label>
        ))}
      </div>
    );
  }

  if (typeof value === "boolean") {
    return (
      <label className={s.check}>
        <input type="checkbox" checked={value} onChange={() => onChange(!value)} />
        {label(name)}
      </label>
    );
  }

  if (CHOICES[name] && typeof value === "string") {
    return (
      <label className={s.label}>
        {label(name)}
        <select className={s.input} value={value} onChange={(e) => onChange(e.target.value)}>
          {CHOICES[name].map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (isMedia(name, value)) return <MediaField name={name} value={value as string} onChange={onChange} />;

  if (typeof value === "string" || typeof value === "number" || value === null) {
    const date = name === "startsAt" || name === "endsAt";
    return (
      <label className={s.label}>
        {label(name)}
        <input
          className={s.input}
          type={date ? "date" : typeof value === "number" ? "number" : "text"}
          value={value === null ? "" : String(value)}
          onChange={(e) => onChange(typeof value === "number" ? Number(e.target.value) : e.target.value || (date ? null : ""))}
        />
        {name === "href" && <span className={s.hint}>category:essenza · product:7g184 · #prova (Agendar prova) · https://…</span>}
      </label>
    );
  }

  if (Array.isArray(value)) {
    const blank = (sample: Json): Json =>
      isLocalized(sample) ? { pt: "", en: "" } : typeof sample === "string" ? "" : sample && typeof sample === "object" ? Object.fromEntries(Object.entries(sample).map(([k, v]) => [k, blank(v)])) : sample;
    const add =
      value.length > 0 ? (
        <button type="button" className={`${s.btnOutline} ${s.small}`} style={{ alignSelf: "flex-start" }} onClick={() => onChange([...value, blank(value[value.length - 1])])}>
          <Icon name="plus" size={14} />
          Adicionar
        </button>
      ) : null;
    // EN: Lists of cards (Party / Business wear, Bridal cards, stores, tabs, values, figures): one item open at a time,
    //     each named by its own title (owner 2026-12-10). PT: Listas de cartões: um de cada vez, com o seu título.
    if (value.length && value.every((x) => x && typeof x === "object" && !Array.isArray(x) && !isLocalized(x))) {
      const titleOf = (item: Json, i: number) => {
        const o = item as Record<string, Json>;
        for (const k of ["eyebrow", "title", "name", "label", "videoLabel", "value", "code"]) {
          const v = o[k];
          const t = isLocalized(v) ? v.pt : typeof v === "string" ? v : "";
          if (t.trim()) return t.replace(/\*/g, "").slice(0, 60);
        }
        return `${label(name.replace(/s$/, ""))} ${i + 1}`;
      };
      return (
        <div className={s.fieldset}>
          <span className={s.label}>{label(name)}</span>
          <Accordion
            initial={-1}
            items={value.map((item, i) => ({
              title: titleOf(item, i),
              body: (
                <>
                  <FieldEditor name={name.replace(/s$/, "")} value={item} onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))} />
                  <button type="button" className={s.linkBtn} style={{ alignSelf: "flex-start", color: "var(--danger)" }} onClick={() => onChange(value.filter((_, j) => j !== i))}>
                    Remover
                  </button>
                </>
              ),
            }))}
          />
          {add}
        </div>
      );
    }
    return (
      <fieldset className={s.fieldset} style={{ padding: 12, border: "1px solid var(--line)" }}>
        <legend className={s.legend}>{label(name)}</legend>
        {value.map((item, i) => (
          <div key={i} className={s.fieldset} style={{ paddingBottom: 10, borderBottom: "1px dashed var(--line)" }}>
            <FieldEditor name={typeof item === "string" && /\//.test(item) ? "image" : name.replace(/s$/, "")} value={item} onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))} />
            <button type="button" className={s.linkBtn} style={{ alignSelf: "flex-start", color: "var(--danger)" }} onClick={() => onChange(value.filter((_, j) => j !== i))}>
              Remover
            </button>
          </div>
        ))}
        {add}
      </fieldset>
    );
  }

  if (value && typeof value === "object") {
    const obj = value as Record<string, Json>;
    // EN: "<field>Phone" = the phone's own file, edited inside its field's block. Photos first, then texts.
    // PT: "<campo>Phone" = ficheiro próprio do telemóvel, editado no bloco do seu campo. Fotos primeiro, depois textos.
    const isPhone = (k: string) => k.endsWith("Phone") && k.slice(0, -5) in obj;
    const media = (k: string) => k !== "signature" && typeof obj[k] === "string" && isMedia(k, obj[k]) && !/\.pdf$/i.test(obj[k] as string);
    const field = (k: string) =>
      HIDDEN.has(k) ? null : media(k) ? (
        <MediaBlock
          key={k}
          name={k}
          value={obj[k] as string}
          phone={typeof obj[`${k}Phone`] === "string" ? (obj[`${k}Phone`] as string) : null}
          onChange={(v) => onChange({ ...obj, [k]: v })}
          onPhoneChange={(pv) => {
            const next = { ...obj };
            if (pv === null) delete next[`${k}Phone`];
            else next[`${k}Phone`] = pv;
            onChange(next);
          }}
        />
      ) : (
        <FieldEditor key={k} name={k} value={obj[k]} onChange={(nv) => onChange({ ...obj, [k]: nv })} />
      );
    const keys = Object.keys(obj).filter((k) => !isPhone(k));
    const groups = name === "root" && group ? GROUPS[group] : undefined;
    if (groups) {
      const used = new Set(groups.flatMap(([, ks]) => ks));
      const rest = keys.filter((k) => !used.has(k));
      const list = [...groups, ...(rest.length ? ([["Outros", rest]] as [string, string[]][]) : [])]
        .map(([title, ks]) => [title, ks.filter((k) => k in obj && !HIDDEN.has(k))] as [string, string[]])
        .filter(([, ks]) => ks.length);
      return <Accordion items={list.map(([title, ks]) => ({ title, body: ks.map(field) }))} />;
    }
    const ordered = [...keys.filter(media), ...keys.filter((k) => !media(k))];
    return (
      <fieldset className={s.fieldset}>
        {name !== "root" && <legend className={s.legend}>{label(name)}</legend>}
        {ordered.map(field)}
      </fieldset>
    );
  }
  return null;
}
