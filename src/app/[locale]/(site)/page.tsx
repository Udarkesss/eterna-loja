import type { ReactNode } from "react";
import { HeroSlides, HeroV3, type Clip, type HeroSlide, type HeroV3Data } from "@/components/home/HomeInteractive";
import { Acessorios, Contactos, Modeladores, Noivas, Novidades, Ocasioes, Sobre } from "@/components/home/HomeV3";
import { Parallax } from "@/components/home/Parallax";
import { FestiveSection, SaleSection } from "@/components/home/HolidaySections";
import { SeasonCollection, type SeasonIntro, type SeasonLine } from "@/components/home/SeasonCollection";
import { PAST_COVERS_KEY, type PastCover } from "@/data/pastCovers";
import { ScrollEffects } from "@/components/layout/Effects";
import { SiteFooter } from "@/components/layout/Footer";
import { resolveLocale } from "@/i18n/params";
import { CampaignBand } from "@/components/campaign/CampaignBand";
import { SeasonBand } from "@/components/season/SeasonBand";
import { SeasonFx } from "@/components/season/SeasonFx";
import seasonStyles from "@/components/season/Season.module.css";
import { contactsView } from "@/server/contacts";
import { getFraming } from "@/server/framing";
import { activeSeason } from "@/server/seasons";
import { siteCampaign } from "@/server/campaigns";
import { activeCollection, activeCollections, festiveAccessories, findCategory, listProducts, seasonalSlugs, typeSlugsUnder } from "@/server/catalog";
import { cardPriceVisible, getOccasionTiles, getPageSections, listStores } from "@/server/content";
import { getSetting } from "@/server/settings";

/**
 * EN: Home page of design V3 (Início 1/2 and 2/2). Sections are drawn in the order and visibility set in
 *     Gestão → Conteúdo do site; "announcement" is drawn by the layout.
 * PT: Página inicial do design V3. As secções aparecem pela ordem e visibilidade definidas em Gestão → Conteúdo do
 *     site; "announcement" é desenhada pelo layout.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const sections = await getPageSections("home", locale);
  const data = (key: string) => sections.find((s) => s.key === key)?.data as Record<string, unknown> | undefined;
  const novidades = data("novidades");
  const colecao = data("colecao");

  const [campaign, season, framing, contacts] = await Promise.all([siteCampaign(locale), activeSeason(locale), getFraming(), contactsView("contacts")]);
  // EN: Cover picked from a video frame in Gestão → Enquadrar. PT: Capa escolhida de um fotograma em Enquadrar.
  const posterOf = (video: string | undefined, fallback: string) => (video && framing[video]?.poster) || fallback;
  const clipsOf = (clips: Clip[] | undefined) => clips?.map((x) => ({ ...x, poster: posterOf(x.video, x.poster ?? "") }));
  const [tiles, [newClothes, newAccessories, newBridal], stores, active, showPrice, seasonal, campaignProducts, actives] = await Promise.all([
    getOccasionTiles(locale),
    // EN: "Acabadas de chegar" in three tabs: Roupas (Festa + Executiva), Acessórios and Noivas.
    // PT: «Acabadas de chegar» em três separadores: Roupas (Festa + Executiva), Acessórios e Noivas.
    Promise.all([
      listProducts({ anyCategory: ["roupa-de-festa", "roupa-executiva"], sort: "newest", limit: Number(novidades?.count) || 8 }, locale),
      listProducts({ category: "acessorios", sort: "newest", limit: Number(novidades?.count) || 8 }, locale),
      // EN: Noivas = Eterna Bridal pieces only (fitting pieces, no bridal shoes or accessories).
      // PT: Noivas = só peças da Eterna Bridal (as que vão a prova, sem sapatos nem acessórios de noiva).
      listProducts({ category: "noivas", fitting: true, sort: "newest", limit: Number(novidades?.count) || 8 }, locale),
    ]),
    listStores(locale),
    activeCollection(locale),
    cardPriceVisible(),
    seasonalSlugs(),
    campaign && campaign.homePlacement !== "none" ? listProducts({ ids: campaign.productIds.slice(0, 40) }, locale) : Promise.resolve([]),
    activeCollections(locale),
  ]);
  // EN: Natal & Réveillon and Saldos collections (Gestão → Colecções): each active one draws its own section, newest
  //     first, where the collection section is. PT: Cada colecção Natal & Réveillon ou Saldos activa desenha a sua secção.
  const holidays = await Promise.all(
    actives
      .filter((c) => c.details?.collectionType === "festive" || c.details?.collectionType === "sale")
      .map(async (c) => {
        if (c.details!.collectionType === "festive") {
          const accessories = await festiveAccessories(c, locale);
          // EN: The nights show the clothes; the accessories have their own trays. PT: As noites mostram a roupa; os
          //     acessórios têm os seus tabuleiros.
          const isAccessory = new Set(accessories.flatMap((a) => a.products.map((x) => x.id)));
          const partProducts = await Promise.all(
            c.details!.parts.slice(0, 2).map((p) => {
              const ids = p.ids.filter((id) => !isAccessory.has(id)).slice(0, 40);
              return ids.length ? listProducts({ ids }, locale) : Promise.resolve([]);
            }),
          );
          return <FestiveSection key={c.slug} collection={c} partProducts={partProducts.map((l) => l.filter((x) => x.stock > 0))} accessories={accessories} locale={locale} />;
        }
        const [all, ...lineCats] = await Promise.all([listProducts({ category: c.slug }, locale), ...c.details!.lines.map((l) => findCategory(l, locale))]);
        const lines = lineCats
          .filter((l): l is NonNullable<typeof l> => !!l)
          .map((l) => {
            const types = new Set(typeSlugsUnder(l));
            const products = all.filter((x) => x.type && types.has(x.type.slug));
            const percent = Math.max(0, ...products.map((x) => (x.salePrice && x.salePrice < x.price ? Math.round(((x.price - x.salePrice) / x.price) * 100) : 0)));
            return { slug: l.slug, name: l.name, products: products.filter((x) => x.stock > 0), count: products.length, percent };
          });
        return <SaleSection key={c.slug} collection={c} lines={lines} showPrice={showPrice} locale={locale} />;
      }),
  );
  // EN: Time of the year (Gestão → Conteúdo → Épocas do ano): section before or after the collection and the effect.
  // PT: Época do ano: secção antes ou depois da colecção e o efeito.
  // EN: Without chosen pieces, the newest of the button's category. PT: Sem peças escolhidas, as mais novas da categoria do botão.
  const seasonCategory = season?.href.startsWith("category:") ? season.href.slice(9) : null;
  const seasonProducts = !season
    ? []
    : season.codes.length
      ? await listProducts({ slugs: season.codes.map((x) => x.toLowerCase()) }, locale)
      : seasonCategory
        ? await listProducts({ category: seasonCategory, limit: 12 }, locale)
        : [];
  const seasonBand = season && season.placement !== "none" && <SeasonBand season={{ ...season, images: season.media === "video" ? [posterOf(season.video, season.images[0] ?? ""), ...season.images.slice(1)] : season.images }} products={seasonProducts.filter((p) => p.stock > 0)} showPrice={showPrice} locale={locale} />;
  // EN: Campaign band before or after the collection (Gestão → Nova campanha → Onde aparece). PT: Faixa antes ou depois da colecção.
  const band = campaign && campaign.homePlacement !== "none" && (
    <CampaignBand campaign={campaign} products={campaign.productIds.map((id) => campaignProducts.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p && p.stock > 0)} showPrice locale={locale} />
  );
  // EN: The active collection (Gestão → Colecções); otherwise the one chosen in the content. PT: A colecção activa.
  // PT: Com uma Natal & Réveillon ou Saldos activa sozinha, a secção dela ocupa o lugar da colecção.
  const mainType = !active?.details?.collectionType || active.details.collectionType === "seasonal";
  const collection = active ? (mainType ? active : null) : typeof colecao?.collection === "string" ? await findCategory(colecao.collection, locale) : null;
  // EN: Links to a seasonal collection follow the active one ("Comprar Essenza"). PT: Ligações a uma colecção seguem a activa.
  const shop = locale === "pt" ? "Comprar" : "Shop";
  const follow = <T extends { label: string; href: string } | undefined>(cta: T): T => {
    if (!cta) return cta;
    const slug = cta.href.startsWith("category:") ? cta.href.slice(9).split("?")[0] : null;
    if (!slug || !seasonal.includes(slug) || slug === active?.slug) return cta;
    // EN: Between collections, to Party Wear: a collection that is over has no page. PT: Entre colecções, para a Roupa de
    //     Festa: uma colecção que acabou não tem página.
    if (!active) return { ...cta, href: "category:roupa-de-festa", label: cta.label.startsWith(`${shop} `) ? `${shop} ${locale === "pt" ? "Roupa de Festa" : "Party Wear"}` : cta.label } as T;
    const label = cta.label.startsWith(`${shop} `) ? `${shop} ${active.name}` : cta.label;
    return { ...cta, href: cta.href.replace(`category:${slug}`, `category:${active.slug}`), label } as T;
  };
  // EN: The label over the video names the active collection when the content still speaks of another one.
  // PT: A etiqueta sobre o vídeo diz a colecção activa quando o conteúdo ainda fala de outra.
  const badgeOf = (d: HeroV3Data) => (follow(d.cta)?.href !== d.cta?.href ? (active?.name ?? "Eterna") : d.videoBadge);
  // EN: The collection's own message and button (Gestão → Colecções). PT: A mensagem e o botão da própria colecção.
  const introOf = (c: NonNullable<typeof collection>): SeasonIntro => {
    const own = active?.slug === c.slug ? active : null;
    return { body: own?.message ?? c.description ?? "", cta: { label: own?.buttonText ?? `${locale === "pt" ? "Descobrir" : "Discover"} ${c.name}`, href: own?.buttonLink ?? `category:${c.slug}` } };
  };
  // EN: Festa and Executiva of the collection: the photo and words of the content, three pieces of each line.
  // PT: Festa e Executiva da colecção: a foto e o texto do conteúdo, três peças de cada linha.
  // EN: The collection's pieces in stock (their count closes the section). PT: As peças em stock (o número fecha a secção).
  const seasonPieces = collection ? listProducts({ category: collection.slug }, locale).then((ps) => ps.filter((p) => p.stock > 0)) : Promise.resolve([]);
  const seasonLines = async (lines: { eyebrow: string; title: string; image: string; imagePhone?: string; position: string; links: { label: string; href: string }[] }[]): Promise<SeasonLine[]> => {
    if (!collection) return [];
    const all = await seasonPieces;
    return Promise.all(
      lines.map(async (l, i) => {
        const first = l.links[0];
        const slug = first?.href.match(/[?&]linha=([^&]+)/)?.[1] ?? collection.details?.lines[i];
        const cat = slug ? await findCategory(slug, locale) : null;
        const types = new Set((cat?.children ?? []).filter((x) => x.kind === "type").map((x) => x.slug));
        return { ...l, href: first?.href ?? null, label: first?.label ?? null, products: all.filter((p) => p.type && types.has(p.type.slug)).slice(0, 3) };
      }),
    );
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- EN: content editor data. PT: dados do editor.
  const lineData = await seasonLines(((colecao?.lines as any[]) ?? []));
  const pieceCount = (await seasonPieces).length;
  const pastCovers = await getSetting<PastCover[]>(PAST_COVERS_KEY, []);
  const hero = data("hero") as (HeroV3Data & { parallax?: boolean; parallaxIntensity?: number; progress?: boolean; reveal?: boolean }) | undefined;
  // EN: "Slides" or "Vídeo", chosen in Gestão; slides switched off are left out. PT: Slides desligados ficam de fora.
  const heroView = (d: HeroV3Data & { media?: string; slides?: HeroSlide[]; slidesAuto?: boolean; slidesSeconds?: number }) => {
    const slides = (d.slides ?? []).filter((s) => s.on && s.image);
    return d.media === "slides" && slides.length ? <HeroSlides slides={slides} auto={!!d.slidesAuto} seconds={d.slidesSeconds ?? 7} /> : <HeroV3 data={d} />;
  };

  /* eslint-disable @typescript-eslint/no-explicit-any -- EN: section data comes from the content editor. PT: dados vindos do editor. */
  const render: Record<string, (d: any) => ReactNode> = {
    // EN: A different opening video on each visit, drawn here so the page never starts one and swaps it. PT: O vídeo de
    //     abertura muda em cada visita; é sorteado aqui para a página nunca começar um e trocá-lo.
    hero: (d) => heroView({ ...d, poster: posterOf(d.videoDesktop, d.poster), clips: clipsOf(d.clips), videoBadge: badgeOf(d), cta: follow(d.cta), draw: Math.random() }),
    colecao: () => (
      <>
        {campaign?.homePlacement === "before" && band}
        {season?.placement === "before" && seasonBand}
        {holidays}
        {collection && <SeasonCollection collection={collection} intro={introOf(collection)} lines={lineData} pieces={pieceCount} locale={locale} />}
        {season?.placement === "after" && seasonBand}
        {campaign?.homePlacement === "after" && band}
      </>
    ),
    ocasioes: (d) => <Ocasioes data={d} tiles={tiles} locale={locale} />,
    novidades: (d) => <Novidades data={{ ...d, href: follow({ label: "", href: d.href }).href }} clothes={newClothes} accessories={newAccessories} bridal={newBridal} showPrice={showPrice} locale={locale} />,
    noivas: (d) => <Noivas data={{ ...d, poster: posterOf(d.video, d.poster), clips: clipsOf(d.clips), draw: Math.random() }} locale={locale} />,
    acessorios: (d) => <Acessorios data={d} locale={locale} />,
    modeladores: (d) => <Modeladores data={d} locale={locale} />,
    sobre: (d) => <Sobre data={d} social={contacts.social} pastCovers={pastCovers} locale={locale} />,
    contactos: (d) => <Contactos data={d} stores={stores} contacts={contacts} locale={locale} />,
  };
  /* eslint-enable @typescript-eslint/no-explicit-any */

  return (
    <>
      {season && <div className={seasonStyles.garland} aria-hidden="true" />}
      {season && season.effect !== "none" && <SeasonFx effect={season.effect} />}
      <Parallax enabled={hero?.parallax ?? true} intensity={hero?.parallaxIntensity ?? 0.25} />
      <ScrollEffects progress={hero?.progress !== false} reveal={hero?.reveal !== false} />
      {sections.filter((s) => s.key in render).map((s, i) => (
        <div key={s.key} data-reveal={i > 0 ? "" : undefined} data-hero-full={i === 0 && s.key === "hero" ? "" : undefined}>
          {render[s.key]?.(s.data)}
        </div>
      ))}
      <SiteFooter locale={locale} />
    </>
  );
}
