import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CategoryFilters, CategoryToolbar, HelpBox } from "@/components/category/CategoryControls";
import styles from "@/components/category/Category.module.css";
import { loadListing, Results, type Query } from "@/components/category/Listing";
import { TypeBar } from "@/components/category/TypeBar";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/params";
import { categoryHref, festiveAccessoriesHref } from "@/lib/links";
import { festiveAccessories, findCategory } from "@/server/catalog";

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Query>;
};

const fill = (s: string, name: string) => s.replace("{name}", name);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const category = await findCategory((await params).slug, locale);
  return category ? { title: `${getDictionary(locale).holiday.accessories} · ${category.name}` } : {};
}

/**
 * EN: Accessories of the Natal & Réveillon collection (owner 2026-12-30): one tab per night (?parte=), then the same
 *     filters and grid as every piece list. Exists only while the collection is active and has accessories.
 * PT: Acessórios da colecção Natal & Réveillon (dona 30-12-2026): um separador por noite (?parte=) e depois os mesmos
 *     filtros e grelha de todas as listas. Só existe com a colecção activa e com acessórios.
 */
export default async function FestiveAccessoriesPage({ params, searchParams }: Props) {
  const locale = await resolveLocale(params);
  const { slug } = await params;
  const query = await searchParams;
  const category = await findCategory(slug, locale);
  if (!category?.details?.parts.length) notFound();
  const nights = (await festiveAccessories(category, locale)).filter((n) => n.products.length);
  const current = nights.find((n) => n.key === query.parte) ?? nights[0];
  if (!current) notFound();
  const dict = getDictionary(locale);
  const t = dict.holiday;
  const listing = await loadListing(
    {
      filter: { category: slug, ids: current.products.map((p) => p.id) },
      path: `${categoryHref(slug, locale)}/acessorios`,
      keep: ["parte"],
    },
    query,
    locale,
  );

  return (
    <>
      <section className={`page-x ${styles.collectionHead}`}>
        <div className={styles.collectionTitle}>
          <Link href={categoryHref(slug, locale)} className="eyebrow">
            {category.name}
          </Link>
          <h1 className={styles.title}>
            {t.accessories} {current.name}
          </h1>
          <p className={styles.collectionText}>{fill(t.accessoriesText, current.name)}</p>
        </div>
        {nights.length > 1 && (
          <nav aria-label={dict.catalog.lines} className={styles.lines}>
            {nights.map((n) => (
              <Link key={n.key} href={festiveAccessoriesHref(slug, n.key, locale)} className={styles.line} aria-current={n.key === current.key ? "page" : undefined} scroll={false}>
                {n.name}
              </Link>
            ))}
          </nav>
        )}
        {listing.types.length > 1 && <TypeBar tiles={listing.tiles} label={dict.catalog.types} />}
      </section>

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
    </>
  );
}
