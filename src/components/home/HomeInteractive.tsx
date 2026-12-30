"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { SiteImage } from "@/components/ui/SiteImage";
import { Icon } from "@/components/ui/Icon";
import { RichText } from "@/components/ui/RichText";
import { useI18n } from "@/i18n/I18nProvider";
import { resolveHref } from "@/lib/links";
import styles from "./HomeV3.module.css";

/**
 * EN: Interactive pieces of the V3 home page (videos with pause, carousel, "more occasions", accessories tabs).
 *     Videos respect "reduce motion" and data saver (they start paused / show the poster).
 * PT: Partes interactivas do Início V3. Os vídeos respeitam "reduzir movimento" e a poupança de dados.
 */

/** EN: One video of a reel. PT: Um vídeo da sequência. */
export interface Clip {
  video: string;
  /** EN: Lighter copy for phones (optional). PT: Cópia mais leve para o telemóvel (opcional). */
  videoPhone?: string;
  poster?: string;
  videoLabel?: string;
}

/**
 * EN: Videos as slides (owner 2026-12-29): each plays to its end, then the next fades in; dashes and arrows change it
 *     by hand. Only the video on screen downloads; the others wait for their turn. With one video, it just loops.
 * PT: Vídeos em slides (dona 29-12-2026): cada um toca até ao fim e o seguinte entra a esbater; traços e setas mudam à
 *     mão. Só o vídeo à vista é descarregado; os outros esperam pela vez. Com um só vídeo, repete-se.
 */
function useReel(count: number, autoplay: boolean) {
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(autoplay);
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || connection?.saveData) setPlaying(false);
  }, []);
  // EN: The video that enters starts from its beginning. PT: O vídeo que entra começa do início.
  useEffect(() => {
    const v = videos.current[current];
    if (v && v.currentTime > 0) v.currentTime = 0;
  }, [current]);
  useEffect(() => {
    videos.current.forEach((v, i) => {
      if (!v) return;
      if (i !== current || !playing) return v.pause();
      // EN: A pause during loading also rejects play(): only a real refusal stops the reel. PT: Uma pausa durante o
      //     carregamento também rejeita o play(): só uma recusa a sério pára a sequência.
      v.play().catch((e: DOMException) => e.name !== "AbortError" && setPlaying(false));
    });
  }, [current, playing]);
  const go = (i: number) => setCurrent((i + count) % count);
  return { videos, current, go, playing, setPlaying };
}

function ReelVideos({ clips, reel, loop = true, className }: { clips: Clip[]; reel: ReturnType<typeof useReel>; loop?: boolean; className?: string }) {
  const one = clips.length === 1;
  return clips.map((c, i) => (
    <video
      key={`${i} ${c.video}`}
      ref={(el) => {
        reel.videos.current[i] = el;
      }}
      className={`${styles.reelVideo} ${className ?? ""}`}
      data-on={i === reel.current}
      aria-hidden={i !== reel.current}
      muted
      loop={one && loop}
      playsInline
      preload={i === reel.current ? "metadata" : "none"}
      poster={c.poster || undefined}
      aria-label={c.videoLabel}
      onEnded={() => {
        if (one) return;
        if (loop || i < clips.length - 1) reel.go(i + 1);
      }}
    >
      {/* EN: Phones download the lighter copy when there is one. PT: O telemóvel descarrega a cópia leve, se houver. */}
      {c.videoPhone && c.videoPhone !== c.video && <source src={c.videoPhone} type="video/mp4" media="(max-width: 767px)" />}
      <source src={c.video} type="video/mp4" />
    </video>
  ));
}

/**
 * EN: Video controls. One video: only pause. Several: dashes in the middle at the bottom, under the subtitles, with pause
 *     beside them (owner 2026-12-30).
 * PT: Comandos do vídeo. Um vídeo: só a pausa. Vários: traços ao meio em baixo, por baixo das legendas, com a pausa ao
 *     lado (dona 30-12-2026).
 */
function ReelNav({ clips, reel, pauseClass }: { clips: Clip[]; reel: ReturnType<typeof useReel>; pauseClass: string }) {
  const h = useI18n().dict.home;
  const { playing, setPlaying } = reel;
  const pause = (
    <button type="button" className={clips.length < 2 ? pauseClass : styles.reelPause} aria-label={playing ? h.pauseVideo : h.playVideo} onClick={() => setPlaying(!playing)}>
      <Icon name={playing ? "pause" : "play"} size={16} />
    </button>
  );
  if (clips.length < 2) return pause;
  return (
    <div className={styles.reelNav}>
      <button type="button" className={styles.reelArrow} aria-label={h.prevSlide} onClick={() => reel.go(reel.current - 1)}>
        <Icon name="chevronLeft" size={16} />
      </button>
      {clips.map((c, i) => (
        <button key={i} type="button" className={styles.reelDash} aria-current={i === reel.current ? "true" : undefined} aria-label={`${h.slide} ${i + 1}${c.videoLabel ? `: ${c.videoLabel}` : ""}`} onClick={() => reel.go(i)} />
      ))}
      <button type="button" className={styles.reelArrow} aria-label={h.nextSlide} onClick={() => reel.go(reel.current + 1)}>
        <Icon name="chevronRight" size={16} />
      </button>
      {pause}
    </div>
  );
}

const withVideo = (clips: Clip[] | undefined) => (clips ?? []).filter((c) => c.video);

/**
 * EN: The reel starts at the video drawn for this visit (`draw`, 0 to 1, from the server) and the others follow in order
 *     (owner 2026-12-29). PT: A sequência começa no vídeo sorteado para esta visita e os outros seguem pela ordem.
 */
function fromDraw(clips: Clip[], draw = 0): Clip[] {
  const first = Math.floor(draw * clips.length) % clips.length;
  return [...clips.slice(first), ...clips.slice(0, first)];
}

export interface HeroV3Data {
  videoDesktop: string;
  /** EN: Lighter copy for phones (optional). PT: Cópia mais leve para o telemóvel (opcional). */
  videoMobile?: string;
  poster: string;
  videoLabel: string;
  videoBadge: string;
  showTitle?: boolean;
  title?: string;
  cta?: { label: string; href: string };
  autoplay?: boolean;
  loop?: boolean;
  /** EN: More videos after the first, as slides. PT: Mais vídeos a seguir ao primeiro, em slides. */
  clips?: Clip[];
  /** EN: Which video opens this visit (0 to 1). PT: Que vídeo abre esta visita (0 a 1). */
  draw?: number;
}

/**
 * EN: Hero of design V3: the 16:9 video, never cropped on computers; on phones the whole video sits over a blurred
 *     copy of its poster. Label + title + button bottom-left ("com frase") or only the label pill.
 * PT: Topo do V3: o vídeo 16:9, sem corte no computador; no telemóvel o vídeo inteiro sobre o cartaz desfocado.
 *     Etiqueta + frase + botão em baixo à esquerda ("com frase") ou só a cápsula da etiqueta.
 */
export function HeroV3({ data }: { data: HeroV3Data }) {
  const { locale } = useI18n();
  const clips = fromDraw([{ video: data.videoDesktop, videoPhone: data.videoMobile, poster: data.poster, videoLabel: data.videoLabel }, ...withVideo(data.clips)], data.draw);
  const reel = useReel(clips.length, data.autoplay !== false);
  return (
    <section className={styles.hero} data-reel={clips.length > 1 || undefined} aria-label={clips[reel.current].videoLabel}>
      <Image src={clips[reel.current].poster || data.poster} alt="" fill sizes="100vw" className={styles.heroBlur} aria-hidden="true" />
      <ReelVideos clips={clips} reel={reel} loop={data.loop !== false} className={styles.heroVideo} />
      {data.showTitle !== false && data.title ? (
        <>
          <span className={styles.heroScrim} aria-hidden="true" />
          <div className={styles.heroText}>
            <span className={styles.eyebrowLight}>{data.videoBadge}</span>
            <h1 ref={trackTitleWidth} className={styles.heroTitle}>
              <RichText text={data.title} />
            </h1>
            {data.cta && (
              <Link href={resolveHref(data.cta.href, locale)} className={styles.btnLight}>
                {data.cta.label}
              </Link>
            )}
          </div>
        </>
      ) : (
        <span className={styles.heroPill}>{data.videoBadge}</span>
      )}
      <ReelNav clips={clips} reel={reel} pauseClass={styles.pause} />
    </section>
  );
}

/** EN: The hero button is as wide as the title's longest line (owner 2026-12-30). CSS cannot measure wrapped text, so the
 *  width goes into --title-w; measured again when the size or the font changes.
 *  PT: O botão do vídeo tem a largura da linha mais comprida do título (dona 30-12-2026). O CSS não mede texto partido
 *  em linhas, por isso a largura vai para --title-w; mede-se de novo quando o tamanho ou a letra mudam. */
function trackTitleWidth(title: HTMLHeadingElement | null) {
  if (!title) return;
  const measure = () => {
    const range = document.createRange();
    range.selectNodeContents(title);
    title.parentElement?.style.setProperty("--title-w", `${Math.round(range.getBoundingClientRect().width)}px`);
  };
  const observer = new ResizeObserver(measure);
  observer.observe(title);
  void document.fonts.ready.then(measure);
  return () => observer.disconnect();
}

export interface HeroSlide {
  image: string;
  imagePhone?: string;
  position: string;
  eyebrow: string;
  title: string;
  text: string;
  cta: string;
  href: string;
  on: boolean;
}


/**
 * EN: Hero in "Slides" mode (design V3, chosen in Gestão): photos that fade into each other, each with overline,
 *     title, line and button. Computer: "01 / 03", dashes and arrows bottom-right; phone: dashes across the bottom.
 *     With "Avançar sozinho" on, it moves every N seconds (Gestão, default 7) and shows a pause button; never with "reduce motion".
 * PT: Topo em modo "Slides" (V3, escolhido na gestão): fotografias que se fundem, cada uma com sobretítulo, título,
 *     frase e botão. Computador: "01 / 03", traços e setas em baixo à direita; telemóvel: traços em toda a largura.
 *     Com "Avançar sozinho" ligado, muda a cada N segundos (gestão, por omissão 7) e mostra pausa; nunca com "reduzir movimento".
 */
export function HeroSlides({ slides, auto, seconds }: { slides: HeroSlide[]; auto: boolean; seconds: number }) {
  const { dict, locale } = useI18n();
  const h = dict.home;
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(auto);
  const count = slides.length;
  const pad = (n: number) => String(n).padStart(2, "0");

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);
  useEffect(() => {
    if (!playing || count < 2) return;
    const timer = setInterval(() => setCurrent((c) => (c + 1) % count), Math.max(3, seconds) * 1000);
    return () => clearInterval(timer);
  }, [playing, count, current, seconds]);

  return (
    <section className={styles.slides} aria-roledescription={h.carousel} aria-label={h.highlights}>
      {slides.map((s, i) => (
        <div key={i} className={styles.slide} aria-hidden={i !== current} data-on={i === current} inert={i !== current}>
          <SiteImage src={s.image} phone={s.imagePhone} alt="" fill priority={i === 0} sizes="100vw" style={{ objectPosition: s.position }} />
          <span className={styles.slideScrim} aria-hidden="true" />
          <div className={styles.slideText}>
            {s.eyebrow && <span className={styles.eyebrowLight}>{s.eyebrow}</span>}
            {i === 0 ? (
              <h1 className={styles.slideTitle}>
                <RichText text={s.title} />
              </h1>
            ) : (
              <h2 className={styles.slideTitle}>
                <RichText text={s.title} />
              </h2>
            )}
            {s.text && <p className={styles.slideLine}>{s.text}</p>}
            {s.cta && s.href && (
              <Link href={resolveHref(s.href, locale)} className={styles.btnLight}>
                {s.cta}
              </Link>
            )}
          </div>
        </div>
      ))}
      {count > 1 && (
        <div className={styles.slideControls}>
          <span className={styles.slideCount} aria-live="polite">
            {pad(current + 1)} / {pad(count)}
          </span>
          <div className={styles.dashes}>
            {slides.map((s, i) => (
              <button
                key={i}
                type="button"
                className={styles.dash}
                aria-current={i === current ? "true" : undefined}
                aria-label={`${h.slide} ${i + 1}: ${s.title.replace(/\*/g, "")}`}
                onClick={() => setCurrent(i)}
              />
            ))}
          </div>
          {auto && (
            <button type="button" className={styles.ctrl} aria-label={playing ? h.pauseSlides : h.playSlides} onClick={() => setPlaying(!playing)}>
              <Icon name={playing ? "pause" : "play"} size={16} />
            </button>
          )}
          <button type="button" className={`${styles.ctrl} ${styles.arrow}`} aria-label={h.prevSlide} onClick={() => setCurrent((current + count - 1) % count)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <button type="button" className={`${styles.ctrl} ${styles.arrow}`} aria-label={h.nextSlide} onClick={() => setCurrent((current + 1) % count)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
      )}
    </section>
  );
}

/** EN: Bridal video band (parallax), pill and pause. PT: Faixa em vídeo da Bridal, cápsula e pausa. */
export function VideoBand({ src, srcPhone, poster, label, pill, more, draw }: { src: string; srcPhone?: string; poster: string; label: string; pill: string; more?: Clip[]; draw?: number }) {
  const clips = fromDraw([{ video: src, videoPhone: srcPhone, poster, videoLabel: label }, ...withVideo(more)], draw);
  const reel = useReel(clips.length, true);
  return (
    <div className={styles.band} data-see-through="" data-reel={clips.length > 1 || undefined}>
      {clips.length > 1 ? (
        // EN: Subtitled videos stay still and whole: the parallax would cut the words. PT: Com legendas, sem parallax (cortava-as).
        <>
          <Image src={clips[reel.current].poster || poster} alt="" fill sizes="100vw" className={styles.heroBlur} aria-hidden="true" />
          <ReelVideos clips={clips} reel={reel} className={styles.bandVideo} />
        </>
      ) : (
        <div className={styles.parallaxLayer} data-parallax="">
          <ReelVideos clips={clips} reel={reel} />
        </div>
      )}
      <span className={styles.bandPill}>{pill}</span>
      <ReelNav clips={clips} reel={reel} pauseClass={styles.bandPause} />
    </div>
  );
}

export interface ArrivalTab {
  key: string;
  label: string;
  href: string;
  cards: ReactNode[];
}

/**
 * EN: "Acabadas de chegar": tabs (Roupas, Noivas, Acessórios) over a native scroll-snap rail.
 *     - Tabs: the list is drawn twice; the dark copy on top is clipped to the chosen tab, and the clip slides, so the
 *       pill and its text colour change as one (no two states overlapping). Arrow keys move between tabs.
 *     - Changing tab: the rail goes back to the start and the new cards come in with a short stagger.
 *     - Rail: the browser's own scroll and snap (touch and trackpad feel native). With a mouse, round arrows sit over
 *       the photos at each side and go away at the ends; phones and tablets get a hairline showing where you are.
 * PT: «Acabadas de chegar»: separadores (Roupas, Noivas, Acessórios) sobre uma fila com deslizar nativo.
 *     - Separadores: a lista é desenhada duas vezes; a cópia escura por cima fica recortada no separador escolhido e
 *       o recorte desliza, por isso a pastilha e a cor do texto mudam juntas (sem dois estados sobrepostos). As setas
 *       do teclado passam de um separador para outro.
 *     - Ao trocar: a fila volta ao início e os cartões novos entram em escada curta.
 *     - Fila: o deslizar e o encaixe do próprio browser (toque e trackpad naturais). Com rato, setas redondas sobre as
 *       fotos, de cada lado, que saem nas pontas; telemóveis e tablets têm um filete que mostra onde se está.
 */
export function NewArrivals({ title, subtitle, tabs }: { title: string; subtitle: string; tabs: ArrivalTab[] }) {
  const { dict } = useI18n();
  const [current, setCurrent] = useState(0);
  const [switched, setSwitched] = useState(false);
  const [clip, setClip] = useState<string | null>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const list = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);

  // EN: Clip the dark copy to the chosen tab. PT: Recorta a cópia escura no separador escolhido.
  useEffect(() => {
    const measure = () => {
      const el = tabRefs.current[current];
      const box = list.current;
      if (!el || !box) return;
      const right = box.offsetWidth - el.offsetLeft - el.offsetWidth;
      setClip(`inset(0 ${right}px 0 ${el.offsetLeft}px round 999px)`);
    };
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [current]);

  // EN: Where the rail is: the hairline's thumb moves with the scroll (set directly, no re-render).
  // PT: Onde a fila está: o cursor do filete segue o deslizar (posto directamente, sem voltar a desenhar).
  const onScroll = () => {
    const t = track.current;
    if (!t) return;
    const max = t.scrollWidth - t.clientWidth;
    if (thumb.current) {
      thumb.current.style.width = `${Math.min(100, (t.clientWidth / t.scrollWidth) * 100)}%`;
      thumb.current.style.transform = `translateX(${(t.scrollLeft / t.clientWidth) * 100}%)`;
    }
    const start = t.scrollLeft < 4;
    const end = t.scrollLeft > max - 4;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  };
  useEffect(() => {
    const t = track.current;
    if (t) t.scrollLeft = 0;
    onScroll();
    window.addEventListener("resize", onScroll);
    return () => window.removeEventListener("resize", onScroll);
  }, [current]);

  const pick = (i: number) => {
    if (i === current) return;
    setSwitched(true);
    setCurrent(i);
  };
  const move = (dir: number) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: "smooth" });
  const tab = tabs[current];

  // EN: Beside the tabs on a computer, under the rail on phones and tablets (CSS shows one of the two).
  // PT: Ao lado dos separadores no computador, por baixo da fila em telemóveis e tablets (o CSS mostra uma das duas).
  const seeAll = (
    <Link href={tab.href} className={styles.ulink}>
      {dict.home.arrivalsSeeAll.replace("{name}", tab.label.toLowerCase())}
    </Link>
  );

  const tabList = (live: boolean) =>
    tabs.map((t, i) => (
      <button
        key={t.key}
        ref={live ? (el) => void (tabRefs.current[i] = el) : undefined}
        type="button"
        role={live ? "tab" : undefined}
        id={live ? `arrivals-tab-${t.key}` : undefined}
        aria-selected={live ? i === current : undefined}
        aria-controls={live ? "arrivals-panel" : undefined}
        tabIndex={live ? (i === current ? 0 : -1) : -1}
        className={styles.arrTab}
        onClick={live ? () => pick(i) : undefined}
      >
        {t.label}
      </button>
    ));

  return (
    <section className={`page-x ${styles.arrivals}`}>
      <div className={styles.arrHead}>
        <div className={styles.arrTitles}>
          <h2 className={styles.title44}>{title}</h2>
          <p className={styles.small}>{subtitle}</p>
        </div>
        <span className={styles.arrSeeAll}>{seeAll}</span>
        {tabs.length > 1 && (
          <div className={styles.arrTabsWrap}>
            <div
              ref={list}
              role="tablist"
              aria-label={title}
              className={styles.arrTabs}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const i = (current + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
                pick(i);
                tabRefs.current[i]?.focus();
              }}
            >
              {tabList(true)}
            </div>
            <div className={styles.arrTabsInk} style={clip ? { clipPath: clip } : { visibility: "hidden" }} aria-hidden="true">
              {tabList(false)}
            </div>
          </div>
        )}
      </div>

      <div className={styles.arrRail}>
        <div
          id="arrivals-panel"
          role="tabpanel"
          aria-labelledby={`arrivals-tab-${tab.key}`}
          key={tab.key}
          ref={track}
          className={styles.arrTrack}
          data-switched={switched ? "" : undefined}
          onScroll={onScroll}
        >
          {tab.cards.map((card, i) => (
            <div key={i} className={styles.arrCard} style={{ "--i": Math.min(i, 6) } as CSSProperties}>
              {card}
            </div>
          ))}
        </div>
        <button type="button" className={styles.arrRound} aria-label={dict.home.previous} disabled={edges.start} onClick={() => move(-1)}>
          <Icon name="chevronLeft" size={18} />
        </button>
        <button type="button" className={styles.arrRound} aria-label={dict.home.next} disabled={edges.end} onClick={() => move(1)}>
          <Icon name="chevronRight" size={18} />
        </button>
      </div>

      <div className={styles.arrFoot}>
        <span className={styles.arrBar} aria-hidden="true">
          <span ref={thumb} className={styles.arrThumb} />
        </span>
        {seeAll}
      </div>
    </section>
  );
}

/** EN: "Mais ocasiões" — opens the rest of the mosaic smoothly. PT: Abre o resto do mosaico com suavidade. */
export function MoreOccasions({ children }: { children: ReactNode }) {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={`${styles.occMore} ${open ? styles.occMoreOpen : ""}`} aria-hidden={!open}>
        {children}
      </div>
      <button type="button" className={styles.vButton} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{open ? dict.home.lessOccasions : dict.home.moreOccasions}</span>
        <svg width="44" height="18" viewBox="0 0 44 18" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : undefined }}>
          <path d="M2 3l20 12L42 3" />
        </svg>
      </button>
    </>
  );
}

export interface AccessoryTab {
  label: string;
  body: string;
  linkLabel: string;
  href: string;
  image: string;
  imagePhone?: string;
  contain?: boolean;
}

/**
 * EN: Accessories section, editorial index. Left: a photo stage; each new photo is revealed upwards over the old one
 *     (clip-path wipe) while it settles from slightly closer. Right: a numbered list (01 Festa, 02 Executivos…); the
 *     chosen line opens its text and link, and the hairline above it fills up while the timer (seconds from the
 *     back-office) runs. The timer waits while the section is off screen, the window is hidden or the mouse / keyboard
 *     is in the section, and stops for good once the visitor picks a line. Phones: a sideways swipe on the photo
 *     changes the line.
 * PT: Secção Acessórios, índice editorial. À esquerda, um palco de fotos: cada foto nova é revelada de baixo para
 *     cima sobre a anterior (cortina com clip-path) enquanto assenta de um pouco mais perto. À direita, uma lista
 *     numerada (01 Festa, 02 Executivos…): a linha escolhida abre o texto e a ligação, e o filete por cima dela
 *     enche-se enquanto o tempo (segundos da gestão) corre. O tempo espera com a secção fora do ecrã, a janela
 *     escondida ou o rato / teclado na secção, e pára de vez quando a visitante escolhe uma linha. Telemóvel:
 *     deslizar o dedo para o lado sobre a foto troca a linha.
 */
export function AccessoriesTabs({ eyebrow, title, tabs, seconds }: { eyebrow: string; title: string; tabs: AccessoryTab[]; seconds: number }) {
  const { locale } = useI18n();
  const [current, setCurrent] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [auto, setAuto] = useState(true);
  const [motionOk, setMotionOk] = useState(false);
  const [inView, setInView] = useState(false);
  const [visible, setVisible] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const swipe = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);
  const autoplay = auto && motionOk && tabs.length > 1;
  const paused = !inView || !visible || hovered || focused;

  useEffect(() => {
    setMotionOk(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.4 });
    if (sectionRef.current) io.observe(sectionRef.current);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      io.disconnect();
    };
  }, []);

  const show = (i: number, manual: boolean) => {
    const next = (i + tabs.length) % tabs.length;
    if (manual) setAuto(false);
    if (next === current) return;
    setPrev(current);
    setCurrent(next);
  };
  const tab = tabs[current];
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <section
      id="acessorios"
      ref={sectionRef}
      className={styles.acc}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHovered(false)}
      onFocus={(e) => e.target.matches(":focus-visible") && setFocused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocused(false)}
    >
      {/* EN: The photo opens the line's page, with the Bridal hover (owner 2026-11-22). PT: A foto abre a página da
          linha, com o efeito das Noivas (dona 22-11-2026). */}
      <Link
        href={resolveHref(tab.href, locale)}
        className={`${styles.accStage} ${styles.photoLink}`}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
        }}
        onPointerUp={(e) => {
          const s = swipe.current;
          if (!s || tabs.length < 2) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          const fast = Math.abs(dx) / Math.max(1, performance.now() - s.t) > 0.11;
          if (Math.abs(dx) > Math.abs(dy) && (Math.abs(dx) > 50 || (fast && Math.abs(dx) > 20))) {
            s.moved = true;
            show(current + (dx < 0 ? 1 : -1), true);
          }
        }}
        onPointerCancel={() => (swipe.current = null)}
        onClickCapture={(e) => {
          // EN: A swipe is not a tap: stay on the page. PT: Deslizar não é tocar: fica na página.
          if (swipe.current?.moved) e.preventDefault();
          swipe.current = null;
        }}
      >
        {tabs.map((t, i) => (
          <span key={t.image} className={styles.accSlide} data-state={i === current ? "active" : i === prev ? "prev" : "idle"}>
            <SiteImage
              src={t.image}
              phone={t.imagePhone}
              alt=""
              fill
              sizes="(min-width: 768px) 50vw, 100vw"
              className={`${styles.accImg} ${t.contain ? styles.contain : ""}`}
            />
          </span>
        ))}
        <span className={styles.photoShade} />
        <span className={styles.photoCta}>{tab.linkLabel}</span>
        {tabs.length > 1 && (
          <span className={styles.accCount}>
            <span key={current} className={styles.accCountNow}>
              {pad(current + 1)}
            </span>
            <span className={styles.accCountAll}>/ {pad(tabs.length)}</span>
          </span>
        )}
      </Link>

      <div className={styles.accText}>
        <span className="eyebrow">{eyebrow}</span>
        <h2 className={styles.title44}>
          <RichText text={title} />
        </h2>
        <ol className={styles.accList}>
          {tabs.map((t, i) => {
            const active = i === current;
            return (
              <li key={t.label} className={styles.accRow} data-active={active}>
                <span className={styles.accLine} aria-hidden="true">
                  {active &&
                    (autoplay ? (
                      <span
                        key={current}
                        className={`${styles.accFill} ${styles.accFillTimed}`}
                        style={{ animationDuration: `${Math.max(3, seconds)}s`, animationPlayState: paused ? "paused" : "running" }}
                        onAnimationEnd={() => show(current + 1, false)}
                      />
                    ) : (
                      <span className={styles.accFill} />
                    ))}
                </span>
                <button
                  type="button"
                  className={styles.accHead}
                  aria-expanded={active}
                  aria-controls={`acc-body-${i}`}
                  onClick={() => show(i, true)}
                >
                  <span className={styles.accNum}>{pad(i + 1)}</span>
                  <span className={styles.accLabel}>{t.label}</span>
                  <svg className={styles.accArrow} width="28" height="12" viewBox="0 0 28 12" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
                    <path d="M0 6h26M21 1l5 5-5 5" />
                  </svg>
                </button>
                {/* EN: Closed lines keep their text for the height animation, out of reach (inert).
                    PT: As linhas fechadas guardam o texto para a animação da altura, fora de alcance (inert). */}
                <div id={`acc-body-${i}`} className={styles.accBody} inert={!active}>
                  <div className={styles.accBodyInner}>
                    <p className={styles.muted}>{t.body}</p>
                    <Link href={resolveHref(t.href, locale)} className={styles.ulink}>
                      {t.linkLabel}
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

