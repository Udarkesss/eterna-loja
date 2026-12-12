"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { menuChips, type ChatAction } from "@/data/assistant";
import { useBackToClose } from "@/lib/useBackToClose";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n/I18nProvider";
import styles from "./ChatWidget.module.css";

/**
 * EN: The store assistant of design V3-Chat: a round button at the bottom right of every store page opens the window
 *     ("Assistente Eterna · Responde já"). It answers at once with the site's data and passes the conversation to a
 *     person when asked or when it doesn't know ("Continuar no WhatsApp" / "Deixar mensagem aqui"). The conversation
 *     stays in this browser; the team's replies appear in the window. Like the old eterna.co.mz chat it has a menu of
 *     buttons (owner 2026-12-12), and answers with pieces (photo, price) when the customer asks for them.
 * PT: O assistente da loja do V3: um botão redondo no canto inferior direito abre a janela. Responde logo com os dados
 *     do site e passa a conversa a uma pessoa quando a cliente pede ou quando não sabe. A conversa fica neste browser;
 *     as respostas da equipa aparecem na janela.
 */

type Msg = { id: string; from: "customer" | "bot" | "team"; text: string; action: ChatAction | null; at: string };
const KEY = "eterna.chat";
/** EN: A message's time: "14:05", or "12/12 14:05" on another day. PT: A hora de cada mensagem. */
function when(at: string) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === new Date().toDateString() ? time : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${time}`;
}

export function ChatWidget({ alwaysHuman, hours }: { alwaysHuman: boolean; hours: { week: string; sat: string } }) {
  const { dict, locale } = useI18n();
  const t = dict.chat;
  const [open, setOpen] = useState(false);
  // EN: Phone "back" closes the chat first. PT: O "voltar" do telemóvel fecha primeiro o chat.
  const dismiss = useBackToClose(open, () => setOpen(false));
  const [token, setToken] = useState<string | null>(null);
  const [log, setLog] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [human, setHuman] = useState(false);
  const [unsure, setUnsure] = useState(false);
  const [withTeam, setWithTeam] = useState(false);
  const [error, setError] = useState(false);
  // EN: Only customers with an account talk to the team (owner 2026-12-12). PT: Só clientes com conta falam com a equipa.
  const [signIn, setSignIn] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // EN: After sending, the customer's message goes to the top and the answer is read by scrolling down (owner
  //     2026-12-12); opening the chat shows the end. PT: Depois de enviar, a mensagem da cliente fica no topo e a
  //     resposta lê-se a descer (dona 12-12-2026); ao abrir mostra o fim.
  const [focus, setFocus] = useState<string | null>(null);
  const fab = useRef<HTMLButtonElement>(null);
  const last = log[log.length - 1]?.at ?? null;

  // EN: Restore the conversation of this browser. PT: Recuperar a conversa deste browser.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setToken(saved);
    } catch {
      /* EN: storage blocked. PT: armazenamento bloqueado. */
    }
  }, []);

  const load = useCallback(
    async (since: string | null) => {
      if (!token) return;
      const r = await fetch(`/api/v1/chat?token=${encodeURIComponent(token)}${since ? `&since=${encodeURIComponent(since)}` : ""}`).catch(() => null);
      if (r?.status === 404) {
        setToken(null);
        try {
          localStorage.removeItem(KEY);
        } catch {}
        return;
      }
      if (!r?.ok) return;
      const { data } = (await r.json()) as { data: { messages: Msg[]; human: boolean; withTeam: boolean } };
      if (data.messages.length) {
        setLog((l) => (since ? [...l, ...data.messages.filter((m) => !l.some((x) => x.id === m.id))] : data.messages.slice(1)));
        setFocus(since ? data.messages[0].id : null);
      }
      setWithTeam(data.withTeam);
    },
    [token],
  );

  useEffect(() => {
    if (open && token && !log.length) void load(null);
  }, [open, token, log.length, load]);

  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const el = focus ? box.querySelector<HTMLElement>(`[data-id="${focus}"]`) : null;
    if (el) box.scrollTo({ top: el.offsetTop - 12, behavior: "smooth" });
    else box.scrollTop = box.scrollHeight;
  }, [log, focus, open]);

  // EN: While the conversation is with the team, check for replies. PT: Com a equipa, procurar respostas.
  useEffect(() => {
    if (!open || !token || !(human || withTeam)) return;
    const id = setInterval(() => void load(last), 8000);
    return () => clearInterval(id);
  }, [open, token, human, withTeam, last, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dismiss();
        fab.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismiss]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(false);
    setDraft("");
    const r = await fetch("/api/v1/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, text: q, locale }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) {
      setDraft(q);
      return setError(true);
    }
    const { data } = (await r.json()) as { data: { token: string; messages: Msg[]; human: boolean; unsure: boolean; withTeam: boolean } };
    if (data.token !== token) {
      setToken(data.token);
      try {
        localStorage.setItem(KEY, data.token);
      } catch {}
    }
    setLog((l) => [...l, ...data.messages]);
    setFocus(data.messages.find((m) => m.from === "customer")?.id ?? data.messages[0]?.id ?? null);
    setHuman(data.human && !data.withTeam);
    setUnsure(data.unsure);
    setWithTeam(data.withTeam);
  };

  const handoff = async (mode: "here" | "whatsapp") => {
    if (!token) return;
    const win = mode === "whatsapp" ? window.open("about:blank", "_blank") : null;
    const r = await fetch("/api/v1/chat/handoff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, mode }) }).catch(() => null);
    if (!r?.ok) {
      win?.close();
      return setError(true);
    }
    const { data } = (await r.json()) as { data: { messages: Msg[]; whatsappUrl?: string; signIn?: boolean } };
    if (data.signIn) {
      win?.close();
      return setSignIn(true);
    }
    if (data.whatsappUrl && win) win.location.href = data.whatsappUrl;
    setLog((l) => [...l, ...data.messages]);
    if (mode === "here") {
      setHuman(false);
      setWithTeam(true);
      input.current?.focus();
    }
  };

  // EN: The team's days and hours (Gestão → Assistente), in a balloon over the buttons that lead to a person.
  // PT: Dias e horas da equipa, num balão sobre os botões que levam a uma pessoa.
  const here = typeof window === "undefined" ? `/${locale}` : window.location.pathname + window.location.search;
  const hoursText = `${t.hoursTitle} · ${[hours.week && t.hoursWeek.replace("{h}", hours.week), hours.sat && t.hoursSat.replace("{h}", hours.sat)].filter(Boolean).join(" · ")}`;

  const restart = () => {
    setToken(null);
    setLog([]);
    setHuman(false);
    setUnsure(false);
    setWithTeam(false);
    setError(false);
    try {
      localStorage.removeItem(KEY);
    } catch {}
  };

  if (!open)
    return (
      <button ref={fab} type="button" className={styles.fab} aria-label={t.open} onClick={() => setOpen(true)}>
        <Icon name="whatsapp" size={26} />
      </button>
    );

  // EN: Newest at the bottom (the list is reversed with column-reverse). PT: As mais recentes em baixo.
  const shown: Msg[] = [{ id: "hello", from: "bot", text: t.greeting, action: { label: "", href: "", chips: menuChips(locale) }, at: "" }, ...log];
  const lastId = shown[shown.length - 1].id;
  return (
    <div className={styles.window} role="dialog" aria-label={t.title}>
      <div className={styles.head}>
        <span className={styles.avatar} aria-hidden="true">
          E
        </span>
        <span className={styles.titles}>
          <b>{t.title}</b>
          <span className={styles.status}>
            <span className={styles.dot} aria-hidden="true" />
            {t.status}
          </span>
        </span>
        <button
          type="button"
          className={styles.close}
          aria-label={t.close}
          onClick={() => {
            dismiss();
            setTimeout(() => fab.current?.focus(), 0);
          }}
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      <div ref={list} className={styles.messages} aria-live="polite">
        {shown.map((m) => (
          <div key={m.id} className={styles.item} data-id={m.id}>
            {m.from === "team" && <span className={styles.who}>{t.team}</span>}
            <div className={m.from === "customer" ? styles.me : m.from === "team" ? styles.team : styles.bot}>{m.text}</div>
            {m.at && (
              <time className={styles.time} data-me={m.from === "customer" || undefined} dateTime={m.at}>
                {when(m.at)}
              </time>
            )}
            {!!m.action?.cards?.length && (
              <div className={styles.cards}>
                {m.action.cards.map((p) => (
                  <Link key={p.slug} href={p.href} className={styles.card}>
                    {p.image ? <Image src={p.image} alt="" width={56} height={72} sizes="56px" className={styles.cardImg} /> : <span className={styles.cardImg} />}
                    <span className={styles.cardText}>
                      <span className={styles.cardTitle}>{p.title}</span>
                      <span className={styles.cardPrice}>
                        {p.price}
                        {p.was && <s>{p.was}</s>}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
            {m.action?.href && (
              <Link href={m.action.href} className={styles.act}>
                {m.action.label}
                <Icon name="arrowRight" size={14} />
              </Link>
            )}
            {/* EN: Quick replies only under the latest message. PT: Respostas rápidas só na última mensagem. */}
            {m.id === lastId && !!m.action?.chips?.length && !withTeam && (
              <div className={styles.replies}>
                {m.action.chips.map((c) => (
                  <button key={c} type="button" className={styles.chip} disabled={busy} onClick={() => void ask(c)}>
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {/* EN: Talking to a person: always both ways, the site (this window) and WhatsApp (owner 2026-12-12).
            PT: Falar com uma pessoa: sempre as duas vias, o site (esta janela) e o WhatsApp (dona 12-12-2026). */}
        {(human || unsure) && !withTeam && (
          <div className={styles.actions} style={{ flexDirection: "column" }}>
            {signIn ? (
              <>
                <span className={styles.note}>{t.signInAsk}</span>
                <span className={styles.actions}>
                  <Link href={`/${locale}/sign-in?next=${encodeURIComponent(here)}`} className={styles.act}>
                    <Icon name="user" size={15} />
                    {t.signIn}
                  </Link>
                  <Link href={`/${locale}/sign-in?tab=register&next=${encodeURIComponent(here)}`} className={styles.act}>
                    {t.register}
                  </Link>
                </span>
              </>
            ) : (
              <>
                <Tip text={hoursText}>
                  <button type="button" className={styles.act} onClick={() => void handoff("here")}>
                    <Icon name="monitor" size={15} />
                    {t.here}
                  </button>
                </Tip>
                <Tip text={hoursText}>
                  <button type="button" className={`${styles.act} ${styles.wa}`} onClick={() => void handoff("whatsapp")}>
                    <Icon name="whatsapp" size={15} />
                    {t.whatsapp}
                  </button>
                </Tip>
                <span className={styles.hoursLine}>
                  <Icon name="clock" size={12} />
                  {hoursText}
                </span>
                <span className={styles.note}>
                  {t.hereNote} {t.offHours}
                </span>
              </>
            )}
          </div>
        )}
        {withTeam && (
          <div className={styles.actions}>
            <span className={styles.note}>{t.alsoWhatsapp}</span>
            <Tip text={hoursText}>
              <button type="button" className={`${styles.act} ${styles.wa}`} onClick={() => void handoff("whatsapp")}>
                <Icon name="whatsapp" size={15} />
                {t.whatsapp}
              </button>
            </Tip>
          </div>
        )}
      </div>
      <div className={styles.chips}>
        {lastId !== "hello" && !withTeam && (
          <button type="button" className={styles.chip} disabled={busy} onClick={() => void ask(t.menu)}>
            <Icon name="menu" size={13} />
            {t.menu}
          </button>
        )}
        {alwaysHuman && !unsure && !human && !withTeam && (
          <Tip text={hoursText}>
            <button type="button" className={`${styles.chip} ${styles.hum}`} disabled={busy} onClick={() => void ask(t.humanAsk)}>
              <Icon name="user" size={13} />
              {t.human}
            </button>
          </Tip>
        )}
      </div>
      {error && (
        <span role="alert" className={styles.error}>
          {t.error}
        </span>
      )}
      <form
        className={styles.input}
        onSubmit={(e) => {
          e.preventDefault();
          void ask(draft);
        }}
      >
        <input ref={input} enterKeyHint="send" placeholder={t.placeholder} aria-label={t.ask} value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} />
        <button type="submit" className={styles.send} aria-label={t.send} disabled={busy || !draft.trim()}>
          <Icon name="arrowUp" size={18} />
        </button>
      </form>
      <button type="button" className={styles.restart} onClick={restart}>
        {t.restart}
      </button>
    </div>
  );
}

/**
 * EN: A small balloon over a button on hover or keyboard focus; on phones (no hover) the hours show as a line instead.
 * PT: Um balão pequeno sobre um botão ao passar o rato ou com o teclado; no telemóvel as horas aparecem numa linha.
 */
function Tip({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <span className={styles.tipWrap}>
      {children}
      <span role="tooltip" className={styles.tip}>
        {text}
      </span>
    </span>
  );
}
