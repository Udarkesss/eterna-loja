import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CategoryFilters, CategoryToolbar, HelpBox } from "@/components/category/CategoryControls";
import styles from "@/components/category/Category.module.css";
import { defaultSortFor, loadListing, Results, type Query } from "@/components/category/Listing";
import { TypeBar } from "@/components/category/TypeBar";
import { Parallax } from "@/components/home/Parallax";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/params";
import { categoryHref, festiveAccessoriesHref, resolveHref } from "@/lib/links";
import { formatLongDate, todayMaputo } from "@/lib/time";
import { festiveAccessories, findCategory, typeSlugsUnder } from "@/server/catalog";
import { getOccasionTiles } from "@/server/content";
import type { CategoryDTO, Locale } from "@/types";

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Query>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const category = await findCategory((await params).slug, locale);
  return category ? { title: category.name, description: category.description ?? undefined } : {};
}

/**
 * EN: Tabs of the two pages that gather everything (?grupo=, owner 2026-12-30): Acessórios = Festa, Executivos and Noiva;
 *     Noivas = Vestidos and Acessórios, with no "Tudo": it opens on the dresses. Other pages have none.
 * PT: Separadores das duas páginas que juntam tudo (?grupo=, dona 30-12-2026): Acessórios = Festa, Executivos e Noiva;
 *     Noivas = Vestidos e Acessórios, sem «Tudo»: abre nos vestidos. As outras páginas não têm.
 */
async function groupsOf(slug: string, locale: Locale): Promise<{ key: string; name: string; types: string[] }[]> {
  if (slug !== "acessorios" && slug !== "noivas") return [];
  const names = getDictionary(locale).catalog.groups;
  const [party, business, bridal] = await Promise.all(
    ["acessorios-festa", "acessorios-executivos", "acessorios-noiva"].map(async (s) => {
      const c = await findCategory(s, locale);
      return c ? typeSlugsUnder(c) : [];
    }),
  );
  const groups =
    slug === "acessorios"
      ? [
          { key: "festa", name: names.party, types: party },
          { key: "executivos", name: names.business, types: business },
          { key: "noiva", name: names.bridal, types: bridal },
        ]
      : [
          { key: "vestidos", name: names.dresses, types: ["vestidos-de-noiva"] },
          { key: "acessorios", name: names.accessories, types: [...bridal, ...party, ...business] },
        ];
  return groups.filter((g) => g.types.length);
}

/**
 * EN: Category page of design V3 ("Loja · Categoria com barra de tipos"): title, circular type bar, filters
 *     bar, side filters and a 3-column grid. A collection with lines (Essenza) uses the collection page instead.
 * PT: Página de categoria do V3: título, barra de tipos em círculo, barra de filtros, filtros laterais e
 *     grelha de 3 colunas. Uma colecção com linhas (Essenza) usa a página da colecção.
 */
export default async function CategoryPage({ params, searchParams }: Props) {
  const locale = await resolveLocale(params);
  const { slug } = await params;
  const query = await searchParams;
  const category = await findCategory(slug, locale);
  if (!category) notFound();
  if (category.kind === "collection" && (category.details?.lines.length || category.details?.parts.length)) return <CollectionPage category={category} query={query} locale={locale} />;
  const dict = getDictionary(locale);
  const groups = await groupsOf(slug, locale);
  const withAll = slug !== "noivas";
  // EN: A link straight to one type (?type=) opens on the tab that has it. PT: Uma ligação directa a um tipo (?type=)
  //     abre no separador que o tem.
  const group = groups.find((g) => g.key === query.grupo) ?? (withAll ? undefined : (groups.find((g) => typeof query.type === "string" && g.types.includes(query.type)) ?? groups[0]));
  // EN: The dresses' circles are their two collections (?linha=), as the accessories' circles are their types (owner
  //     2026-12-30). PT: Os círculos dos vestidos são as duas colecções (?linha=), como os dos acessórios são os tipos
  //     (dona 30-12-2026).
  const lines = group?.key === "vestidos" ? category.children.filter((c) => c.kind === "collection") : [];
  const line = lines.find((l) => l.slug === query.linha);
  const listing = await loadListing(
    { filter: { category: line?.slug ?? slug }, path: categoryHref(slug, locale), keep: ["grupo"], types: group?.types, settings: category.listing, defaultSort: defaultSortFor(category) },
    query,
    locale,
  );
  const groupLink = (key?: string) => {
    const q = new URLSearchParams();
    if (key) q.set("grupo", key);
    if (typeof query.sort === "string") q.set("sort", query.sort);
    return `${categoryHref(slug, locale)}${q.size ? `?${q}` : ""}`;
  };
  const shown = { color: true, price: true, types: true, ...(category.listing?.filters ?? {}) };
  // EN: The Occasions page shows the same occasions as the home page (Gestão → Conteúdo → Ocasiões), not piece types
  //     (owner 2026-11-23). PT: A página Ocasiões mostra as mesmas ocasiões do Início, não os tipos de peça (dona 23-11-2026).
  const occasions = category.children.some((c) => c.kind === "occasion") ? await getOccasionTiles(locale) : [];
  const tiles = occasions.length
    ? occasions.map((t) => ({
        href: t.href ? resolveHref(`category:${t.href}`, locale) : categoryHref(slug, locale),
        label: t.name,
        images: [t.imageUrl],
        current: false,
      }))
    : lines.length > 1
      ? lines.map((l) => ({
          href: l === line ? groupLink(group?.key) : `${groupLink(group?.key)}&linha=${l.slug}`,
          label: l.name,
          images: l.imageUrl ? [l.imageUrl] : [],
          current: l === line,
        }))
      : listing.tiles;

  return (
    <>
      <section className={`page-x ${styles.head}`}>
        <div className={styles.titleBox}>
          {category.parent && <span className="eyebrow">{category.parent.name}</span>}
          <h1 className={styles.title}>{category.name}</h1>
          {category.description && <p className={styles.description}>{category.description}</p>}
        </div>
        {groups.length > 0 && (
          <nav aria-label={dict.catalog.groups.label} className={styles.lines}>
            {[...(withAll ? [{ key: undefined, name: dict.catalog.groups.all }] : []), ...groups].map((g) => (
              <Link key={g.key ?? "all"} href={groupLink(g.key)} className={styles.line} aria-current={g.key === group?.key ? "page" : undefined} scroll={false}>
                {g.name}
              </Link>
            ))}
          </nav>
        )}
        {(occasions.length > 0 || shown.types) && <TypeBar tiles={tiles} label={occasions.length ? category.name : dict.catalog.types} />}
      </section>

      <CategoryToolbar total={listing.filtered.length} types={listing.types} defaultSort={listing.defaultSort} />

      <section className={`page-x ${styles.body}`}>
        <CategoryFilters types={listing.types} color={shown.color} price={shown.price} reserved={shown.reserved !== false} />
        <div className={styles.results}>
          <Results listing={listing} locale={locale} columns={3} />
          <div className={styles.phoneHelp}>
            <HelpBox />
          </div>
        </div>
      </section>
    </>
  );
}

/**
 * EN: Collection page of design V3 ("Loja · Colecção Essenza (Festa / Executiva)"): cover, edition and season,
 *     the lines as tabs (?linha=), the line's type bar, side filters and a 3-column grid like every piece list.
 * PT: Página da colecção do V3: capa, edição e época, as linhas em separadores (?linha=), a barra de tipos da linha,
 *     filtros laterais e grelha de 3 colunas como todas as listas de peças.
 */
async function CollectionPage({ category, query, locale }: { category: CategoryDTO; query: Query; locale: Locale }) {
  const dict = getDictionary(locale);
  // EN: Natal & Réveillon: its two parts are the tabs (?parte=). PT: Natal & Réveillon: as duas partes são os separadores.
  const parts = category.details!.parts;
  const lines: { slug: string; name: string; children?: CategoryDTO[] }[] = parts.length
    ? parts.map((p) => ({ slug: p.key, name: p.name }))
    : (await Promise.all(category.details!.lines.map((s) => findCategory(s, locale)))).filter((c): c is CategoryDTO => !!c);
  const current = lines.find((l) => l.slug === (parts.length ? query.parte : query.linha)) ?? lines[0];
  const part = parts.find((p) => p.key === current?.slug);
  // EN: The accessories have their own page, so the night shows its clothes. PT: Os acessórios têm página própria; a noite
  //     mostra a roupa.
  const accessories = parts.length ? (await festiveAccessories(category, locale)).filter((a) => a.products.length) : [];
  const isAccessory = new Set(accessories.flatMap((a) => a.products.map((p) => p.id)));
  const clothes = part?.ids.filter((id) => !isAccessory.has(id)) ?? [];
  const accessoriesOf = accessories.find((a) => a.key === part?.key) ?? accessories[0];
  const lineTypes = !parts.length && current?.children ? typeSlugsUnder({ children: current.children }) : undefined;
  const listing = await loadListing(
    {
      filter: { category: category.slug, ...(part?.ids.length ? { ids: clothes } : {}) },
      path: categoryHref(category.slug, locale),
      keep: [parts.length ? "parte" : "linha"],
      types: lineTypes,
      settings: category.listing,
      defaultSort: defaultSortFor(category),
    },
    query,
    locale,
  );
  const lineLink = (s: string) => `${categoryHref(category.slug, locale)}?${parts.length ? "parte" : "linha"}=${s}`;
  // EN: The active special edition (drafts stay private until activated). PT: A edição especial activa (rascunhos não aparecem).
  const today = todayMaputo();
  const special = category.children
    .filter((c) => c.kind === "collection" && c.details && !c.details.history && c.details.status === "active" && (!c.details.endsOn || c.details.endsOn >= today))
    .sort((a, b) => Number(b.details?.status === "active") - Number(a.details?.status === "active") || (a.details?.startsOn ?? "").localeCompare(b.details?.startsOn ?? ""))[0];
  const dayMonth = (d: string) => formatLongDate(d, locale).replace(/^[^,]+,\s*/, "");
  const specialDates = special?.details?.startsOn && special.details.endsOn ? dict.catalog.specialDates.replace("{from}", dayMonth(special.details.startsOn)).replace("{to}", dayMonth(special.details.endsOn)) : "";

  return (
    <>
      {category.imageUrl && (
        // EN: Cover photo with the home page's effect (owner 2026-11-22): it settles in slowly on arrival and moves slower
        //     than the page while scrolling. PT: Foto de capa com o efeito do Início (dona 22-11-2026): assenta devagar
        //     ao chegar e move-se mais devagar do que a página ao descer.
        <div className={styles.cover}>
          <div className={styles.coverLayer} data-parallax="">
            <Image src={category.imageUrl} alt={category.name} fill priority sizes="100vw" />
          </div>
          <Parallax />
        </div>
      )}
      <section className={`page-x ${styles.collectionHead}`}>
        <div className={styles.collectionTitle}>
          {category.details?.edition && <span className={styles.edition}>{category.details.edition}</span>}
          <h1 className={styles.title}>{category.name}</h1>
          {category.description && <p className={styles.collectionText}>{category.description}</p>}
          {category.details?.season && <span className={styles.season}>{category.details.season}</span>}
        </div>
        {lines.length > 1 && (
          <nav aria-label={dict.catalog.lines} className={styles.lines}>
            {lines.map((l) => (
              <Link key={l.slug} href={lineLink(l.slug)} className={styles.line} aria-current={l.slug === current?.slug ? "page" : undefined} scroll={false}>
                {l.name}
              </Link>
            ))}
            {accessoriesOf && (
              <Link href={festiveAccessoriesHref(category.slug, accessoriesOf.key, locale)} className={styles.line}>
                {dict.holiday.accessories}
              </Link>
            )}
          </nav>
        )}
        <TypeBar tiles={listing.tiles} label={dict.catalog.types} />
      </section>

      {/* EN: Same presentation as every piece list (owner 2026-11-22): side filters with "Tipos de peça" and 3 columns.
          PT: A mesma apresentação de todas as listas de peças (dona 22-11-2026): filtros laterais e 3 colunas. */}
      <CategoryToolbar total={listing.filtered.length} types={listing.types} defaultSort={listing.defaultSort} />

      <section className={`page-x ${styles.body}`}>
        <CategoryFilters types={listing.types} reserved={category.listing?.filters?.reserved !== false} />
        <div className={styles.results}>
          <Results listing={listing} locale={locale} columns={3} />
          <div className={styles.phoneHelp}>
            <HelpBox />
          </div>
        </div>
      </section>

      {/* EN: Special edition inside this collection (design V3-Colecao "Edição especial · dentro da Essenza").
          PT: Edição especial dentro desta colecção (V3). */}
      {special && (
        <section className={styles.special} data-theme="bridal">
          <div className={styles.specialImage}>{special.imageUrl && <Image src={special.imageUrl} alt={special.name} fill sizes="(max-width: 767px) 100vw, 50vw" />}</div>
          <div className={styles.specialText}>
            <span className={styles.specialBadge}>{dict.catalog.specialWithin.replace("{name}", category.name)}</span>
            <h2 className={styles.specialTitle}>{special.name}</h2>
            {(special.description || specialDates) && (
              <p className={styles.specialBody}>
                {special.description}
                {special.description && specialDates ? " " : ""}
                {specialDates}
              </p>
            )}
            <Link href={categoryHref(special.slug, locale)} className={styles.specialCta}>
              {special.details?.buttonText || dict.catalog.specialCta}
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
