"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { saveAuthPhotosAction, uploadContentFileAction } from "@/app/gestao/actions/content";
import { Icon } from "@/components/ui/Icon";
import { AUTH_AUDIENCES, DEFAULT_AUTH_PHOTOS, focusPosition, type AuthAudience, type AuthFocus, type AuthPhotos } from "@/data/authScreens";
import c from "./AdminV3.module.css";
import d3 from "./Dashboard.module.css";
import k from "./Collections.module.css";

/**
 * EN: "Ecrãs de entrada" in Gestão → Conteúdo do site: one photo per audience (clients, team, drivers), with the part
 *     that stays in view when cropped, a link to see the screen and "Repor a original".
 * PT: «Ecrãs de entrada» no Conteúdo do site: uma foto por público (clientes, equipa, entregadores), com a parte que fica
 *     à vista quando é cortada, uma ligação para ver o ecrã e «Repor a original».
 */
const SEE: Record<AuthAudience, string> = { customer: "/pt/sign-in", staff: "/gestao/entrar?ver=1", driver: "/gestao/convite/exemplo" };
const FOCUS: { key: AuthFocus; label: string }[] = [
  { key: "top", label: "Cima" },
  { key: "center", label: "Centro" },
  { key: "bottom", label: "Baixo" },
];

export function AuthPhotosEditor({ photos }: { photos: AuthPhotos }) {
  const router = useRouter();
  const [p, setP] = useState(photos);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [target, setTarget] = useState<AuthAudience | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(p) !== JSON.stringify(photos);
  const set = (key: AuthAudience, patch: Partial<AuthPhotos[AuthAudience]>) => setP((cur) => ({ ...cur, [key]: { ...cur[key], ...patch } }));

  return (
    <section className={d3.panel} id="ecras-de-entrada" style={{ marginTop: 24 }}>
      <div className={d3.panelHead}>
        <h2>Ecrãs de entrada</h2>
        <button
          type="button"
          className={`${c.btnPrimary} ${c.sm}`}
          disabled={!dirty || pending}
          onClick={() =>
            start(async () => {
              const r = await saveAuthPhotosAction(p);
              setMsg({ ok: r.ok, text: r.message ?? "" });
              if (r.ok) router.refresh();
            })
          }
        >
          Publicar
        </button>
      </div>
      <div className={k.body}>
        <span className={c.xsMuted}>Cada ecrã de entrada tem a sua foto, pensada para quem entra por ali. JPG ou WebP, até 2 MB.</span>
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            const key = target;
            e.target.value = "";
            if (!f || !key) return;
            const form = new FormData();
            form.set("file", f);
            start(async () => {
              const r = await uploadContentFileAction(form);
              if (r.ok && r.url) set(key, { url: r.url });
              else setMsg({ ok: false, text: r.message ?? "Não foi possível carregar a foto." });
            });
          }}
        />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 20 }}>
          {AUTH_AUDIENCES.map((a) => {
            const photo = p[a.key];
            const isDefault = photo.url === DEFAULT_AUTH_PHOTOS[a.key].url;
            return (
              <div key={a.key} className={c.field} style={{ gap: 10 }}>
                <span className={c.lbl}>{a.name}</span>
                <span className={c.xsMuted}>{a.where}</span>
                <button
                  type="button"
                  className={k.cover}
                  style={{ aspectRatio: a.key === "driver" ? "16 / 10" : "4 / 5", width: "100%", maxWidth: a.key === "driver" ? 360 : 260 }}
                  onClick={() => {
                    setTarget(a.key);
                    file.current?.click();
                  }}
                  aria-label={`Trocar a foto · ${a.name}`}
                >
                  <Image src={photo.url} alt="" fill sizes="320px" style={{ objectFit: "cover", objectPosition: focusPosition(photo.focus) }} />
                  <span style={{ position: "absolute", left: 10, bottom: 10, padding: "4px 10px", borderRadius: 999, background: "var(--white)", fontSize: 12 }}>
                    <Icon name="image" size={13} /> Trocar foto
                  </span>
                </button>
                <div className={c.seg} role="group" aria-label={`Parte à vista · ${a.name}`}>
                  {FOCUS.map((f) => (
                    <button key={f.key} type="button" aria-pressed={photo.focus === f.key} onClick={() => set(a.key, { focus: f.key })}>
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className={c.xsMuted}>Foto {a.size}.</span>
                <span className={c.row} style={{ gap: 14 }}>
                  <a href={SEE[a.key]} target="_blank" rel="noopener noreferrer" className={c.small} style={{ textDecoration: "underline" }}>
                    Ver o ecrã
                  </a>
                  {!isDefault && (
                    <button type="button" className={c.textBtn} style={{ padding: 0 }} onClick={() => set(a.key, DEFAULT_AUTH_PHOTOS[a.key])}>
                      Repor a original
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
        {dirty && <span className={c.xsMuted}>Alterações por publicar.</span>}
        {msg && (
          <span className={c.xsMuted} role="status" style={{ color: msg.ok ? "var(--success)" : "var(--danger)" }}>
            {msg.text}
          </span>
        )}
      </div>
    </section>
  );
}
