"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { savePastCoversAction, uploadCoverAction } from "@/app/gestao/actions/collections";
import { Icon } from "@/components/ui/Icon";
import { PAST_COVERS_MAX, type PastCover } from "@/data/pastCovers";
import c from "./AdminV3.module.css";
import s from "./PastCovers.module.css";

/**
 * EN: "Capas das colecções antigas": drop many covers at once, name and dates optional, order and remove. Nothing here
 *     touches the collections, and closing one never adds a cover (owner 2026-12-30). Shown on the site after saving.
 * PT: Carregar várias capas de uma vez, nome e datas opcionais, ordenar e retirar. Não mexe nas colecções, e fechar uma
 *     nunca acrescenta uma capa (dona 30-12-2026). Aparece no site depois de guardar.
 */

/** EN: Any photo becomes a light WebP in the browser (≤1200×1600). PT: Qualquer foto fica um WebP leve no browser. */
async function shrink(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / bitmap.width, 1800 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // EN: Browsers without WebP give back a PNG: ask for JPEG then. PT: Sem WebP no browser, usa-se JPEG.
  for (const [type, q] of [["image/webp", 0.86], ["image/jpeg", 0.86], ["image/jpeg", 0.7]] as const) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
    if (blob && blob.type === type && blob.size < 950_000) return new File([blob], "capa", { type });
  }
  throw new Error("too big");
}

export function PastCovers({ initial }: { initial: PastCover[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [list, setList] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [over, setOver] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const change = (next: PastCover[]) => {
    setList(next);
    setDirty(true);
    setMsg(null);
  };
  const patch = (id: string, p: Partial<PastCover>) => change(list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const move = (i: number, by: number) => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    change(next);
  };

  async function add(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/")).slice(0, PAST_COVERS_MAX - list.length);
    if (!images.length) return setMsg({ ok: false, text: list.length >= PAST_COVERS_MAX ? `O máximo são ${PAST_COVERS_MAX} capas.` : "Escolha imagens JPG, PNG ou WebP." });
    const added: PastCover[] = [];
    const failed: string[] = [];
    for (const [i, f] of images.entries()) {
      setBusy(`A carregar ${i + 1} de ${images.length}…`);
      try {
        const form = new FormData();
        form.set("file", await shrink(f));
        const r = await uploadCoverAction(form);
        if (!r.ok || !r.url) throw new Error();
        added.push({ id: crypto.randomUUID?.() ?? `${Date.now()}-${i}`, imageUrl: r.url, name: "", period: "" });
      } catch {
        failed.push(f.name);
      }
    }
    setBusy("");
    if (added.length) change([...list, ...added]);
    if (failed.length) setMsg({ ok: false, text: `Não entraram: ${failed.join(", ")}. Tente outra vez.` });
  }

  async function save() {
    setBusy("A guardar…");
    const r = await savePastCoversAction(list).catch(() => ({ ok: false as const, message: "Não foi possível guardar. Tente outra vez." }));
    setBusy("");
    setMsg({ ok: r.ok, text: r.message });
    if (r.ok) setDirty(false);
  }

  return (
    <div className={s.wrap}>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void add(files);
        }}
      />
      <ul className={s.grid}>
        {list.map((x, i) => (
          <li key={x.id} className={s.item}>
            <div className={s.cover}>
              <Image src={x.imageUrl} alt={x.name || `Capa ${i + 1}`} fill sizes="200px" />
            </div>
            <input className={c.input} value={x.name} maxLength={60} placeholder="Nome (opcional)" aria-label={`Nome da capa ${i + 1}`} onChange={(e) => patch(x.id, { name: e.target.value })} />
            <input className={c.input} value={x.period} maxLength={40} placeholder="Datas, ex.: Out – Dez 2024" aria-label={`Datas da capa ${i + 1}`} onChange={(e) => patch(x.id, { period: e.target.value })} />
            <div className={s.tools}>
              <button type="button" className={`${c.btn} ${c.xs}`} disabled={!!busy || i === 0} aria-label={`Passar a capa ${i + 1} para trás`} onClick={() => move(i, -1)}>
                ←
              </button>
              <button type="button" className={`${c.btn} ${c.xs}`} disabled={!!busy || i === list.length - 1} aria-label={`Passar a capa ${i + 1} para a frente`} onClick={() => move(i, 1)}>
                →
              </button>
              <button type="button" className={`${c.btn} ${c.xs} ${s.remove}`} disabled={!!busy} aria-label={`Retirar a capa ${i + 1}`} onClick={() => change(list.filter((y) => y.id !== x.id))}>
                <Icon name="trash" size={13} />
              </button>
            </div>
          </li>
        ))}
        <li className={s.item}>
          <button
            type="button"
            className={s.drop}
            data-over={over || undefined}
            disabled={!!busy}
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void add([...e.dataTransfer.files]);
            }}
          >
            <Icon name="upload" size={22} />
            <span>{list.length ? "Juntar capas" : "Carregar capas"}</span>
            <span className={c.xsMuted}>Pode escolher ou largar várias. Ao alto, 3:4.</span>
          </button>
        </li>
      </ul>
      <div className={s.foot}>
        <button type="button" className={`${c.btnPrimary} ${c.sm}`} disabled={!!busy || !dirty} onClick={save}>
          Guardar capas
        </button>
        <span role={msg && !msg.ok ? "alert" : "status"} className={msg && !busy ? (msg.ok ? c.ok : c.err) : c.small}>
          {busy || msg?.text || (dirty ? "Por guardar: só aparece no site depois de guardar." : "")}
        </span>
      </div>
    </div>
  );
}
