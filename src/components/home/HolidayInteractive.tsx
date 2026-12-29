"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import styles from "./Holiday.module.css";

/**
 * EN: Moving parts of the Natal & Réveillon and Saldos home sections: effects only run while the section is on screen
 *     (data-play), the two nights follow the pointer or the keyboard, the countdowns and the "até −60%" count.
 *     Everything is still and complete with "reduce motion".
 * PT: Partes com movimento das secções Natal & Réveillon e Saldos: os efeitos só correm com a secção no ecrã
 *     (data-play), as duas noites seguem o rato ou o teclado, as contagens e o «até −60%». Com «reduzir movimento» fica
 *     tudo parado e completo.
 */

/** EN: Sets data-play while on screen (once seen, entrances stay). PT: data-play enquanto está no ecrã. */
export function InView({ className, children, as: Tag = "div", ...rest }: { className?: string; children: ReactNode; as?: "div" | "section"; "aria-label"?: string; id?: string; "data-wide"?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [play, setPlay] = useState(false);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        setPlay(e.isIntersecting);
        if (e.isIntersecting) setSeen(true);
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={className} data-play={play || undefined} data-seen={seen || undefined} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * EN: The two nights: pointer or focus on one opens it (the golden seam moves); leaving puts them back half and half.
 * PT: As duas noites: o rato ou o foco numa abre-a (a costura dourada desloca-se); ao sair voltam a meias.
 */
export function NightStage({ className, children }: { className: string; children: ReactNode }) {
  const [focus, setFocus] = useState<string | null>(null);
  const pick = (e: { target: EventTarget }) => setFocus((e.target as HTMLElement).closest<HTMLElement>("[data-night]")?.dataset.night ?? null);
  return (
    <div
      className={className}
      data-focus={focus ?? undefined}
      onPointerOver={(e) => e.pointerType === "mouse" && pick(e)}
      onPointerLeave={() => setFocus(null)}
      onFocus={pick}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setFocus(null)}
    >
      {children}
    </div>
  );
}

// EN: Maputo is UTC+2 all year. PT: Maputo é UTC+2 todo o ano.
const maputo = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h - 2);

/**
 * EN: "Faltam 11 dias para a noite de Natal · 18 dias para a meia-noite"; on the day, the greeting. Drawn after load so
 *     the server and the browser agree.
 * PT: «Faltam 11 dias para a noite de Natal · 18 dias para a meia-noite»; no dia, o cumprimento. Desenhado depois de
 *     carregar para o servidor e o browser concordarem.
 */
export function NightCount({ names }: { names: [string, string] }) {
  const { dict } = useI18n();
  const t = dict.holiday;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (now === null) return <p className={styles.count} aria-hidden="true" />;
  const y = new Date(now + 2 * 3_600_000).getUTCFullYear();
  const january = new Date(now + 2 * 3_600_000).getUTCMonth() === 0;
  const xmas = maputo(january ? y - 1 : y, 12, 24, 20);
  const ny = maputo(january ? y : y + 1, 1, 1, 0);
  const left = (ms: number) => {
    const m = Math.floor(ms / 60_000);
    const d = Math.floor(m / 1440);
    if (d >= 2) return { n: String(d), unit: t.days };
    if (d === 1) return { n: "1", unit: `${t.day} ${Math.floor((m % 1440) / 60)} ${t.hours}` };
    return { n: String(Math.floor(m / 60)).padStart(2, "0"), unit: `${t.hours} ${String(m % 60).padStart(2, "0")} ${t.minutes}` };
  };
  const item = (target: number, until: string, greeting: string, name: string) => {
    if (now < target) {
      const l = left(target - now);
      return (
        <span className={styles.countItem}>
          <span className={styles.countName}>{name}</span>
          <span>
            {t.left && `${t.left} `}
            <b className={styles.countNum}>{l.n}</b> {l.unit} {until}
          </span>
        </span>
      );
    }
    return now < target + 36 * 3_600_000 ? (
      <span className={styles.countItem}>
        <span className={styles.countName}>{name}</span>
        <b className={styles.countNum}>{greeting}</b>
      </span>
    ) : null;
  };
  return (
    <p className={styles.count} data-ready="" role="timer" aria-live="off">
      {item(xmas, t.christmasLeft, t.christmasNow, names[0])}
      {now < ny + 36 * 3_600_000 && (
        <span className={styles.countStar} aria-hidden="true">
          ✦
        </span>
      )}
      {item(ny, t.newYearLeft, t.newYearNow, names[1])}
    </p>
  );
}

/** EN: "−60%" counting up when it comes on screen. PT: «−60%» a contar quando aparece no ecrã. */
export function CountUp({ to, className }: { to: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(to);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const tick = (t: number) => {
          const k = Math.min(1, (t - t0) / 1100);
          setValue(Math.round(to * (1 - Math.pow(1 - k, 4))));
          if (k < 1) raf = requestAnimationFrame(tick);
        };
        setValue(0);
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to]);
  return (
    <span ref={ref} className={className} aria-label={`−${to}%`}>
      <span aria-hidden="true">−{value}%</span>
    </span>
  );
}

/** EN: Days · hours · min until the end of the sale (the page reloads at the end). PT: Até ao fim dos saldos. */
export function SaleEnds({ endsAt }: { endsAt: string }) {
  const { dict } = useI18n();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const ms = Date.parse(endsAt) - Date.now();
      setLeft(ms);
      return ms;
    };
    // EN: Already over when the page opened: nothing to count, and a reload would never stop. PT: Já tinha acabado ao
    //     abrir a página: não há que contar, e recarregar nunca mais parava.
    if (tick() <= 0) return;
    const id = setInterval(() => {
      if (tick() <= 0) {
        clearInterval(id);
        window.location.reload();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [endsAt]);
  if (left === null || left <= 0) return null;
  const s = Math.floor(left / 1000);
  const items: [number, string][] = [
    [Math.floor(s / 86400), dict.campaign.days],
    [Math.floor((s % 86400) / 3600), dict.campaign.hours],
    [Math.floor((s % 3600) / 60), dict.campaign.minutes],
    [s % 60, "s"],
  ];
  return (
    <div className={styles.ends} role="timer" aria-live="off">
      <span className={styles.endsLabel}>{dict.holiday.saleEnds}</span>
      <span className={styles.endsBoxes}>
        {items.map(([n, label]) => (
          <span key={label} className={styles.endsBox}>
            <b>{String(n).padStart(2, "0")}</b>
            <span>{label}</span>
          </span>
        ))}
      </span>
    </div>
  );
}
