import "server-only";
import { DEFAULT_PRICING, type DeliveryPricing } from "@/lib/delivery";
import { currentCustomer } from "./accounts";
import { customerVouchers, discountSettings } from "./discounts";
import { customerLevel, loyaltySettings } from "./loyalty";
import { getSetting } from "./settings";
import { and, asc, eq } from "drizzle-orm";
import { cache } from "react";
import { SHOP_PAYMENT_METHODS, type CardPrice, type CheckoutOptionsDTO, type DeliveryZoneDTO, type Locale, type OccasionTileDTO, type ShopPaymentMethod, type StoreDTO } from "@/types";
import { getDb } from "./db";
import { contentSections, deliveryZones, occasionTiles, paymentMethodSettings, stores } from "./db/schema";

/**
 * EN: Editable site content (Gestão · 8/9) and store data, resolved to one language.
 * PT: Conteúdo editável do site (Gestão · 8/9) e dados das lojas, num só idioma.
 */

/**
 * EN: Replaces every { pt, en } object inside `value` with the text for `locale`.
 * PT: Troca cada objecto { pt, en } dentro de `value` pelo texto do `locale`.
 */
export function resolveLocalized<T = unknown>(value: unknown, locale: Locale): T {
  if (Array.isArray(value)) return value.map((v) => resolveLocalized(v, locale)) as T;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 2 && "pt" in obj && "en" in obj) return obj[locale] as T;
    return Object.fromEntries(keys.map((k) => [k, resolveLocalized(obj[k], locale)])) as T;
  }
  return value as T;
}

export interface PageSection<T = Record<string, unknown>> {
  key: string;
  data: T;
}

/** EN: Visible sections of a page, in order. PT: Secções visíveis de uma página, por ordem. */
export const getPageSections = cache(async (page: string, locale: Locale): Promise<PageSection[]> => {
  const db = await getDb();
  const rows = await db
    .select()
    .from(contentSections)
    .where(eq(contentSections.page, page))
    .orderBy(asc(contentSections.position));
  return rows.filter((r) => r.visible).map((r) => ({ key: r.key, data: resolveLocalized(r.data, locale) }));
});

/**
 * EN: Scroll effects chosen in Gestão → Conteúdo → Imagem principal (kept with the hero data; all on by default).
 * PT: Efeitos de scroll escolhidos na gestão (guardados com os dados do topo; todos ligados por defeito).
 */
export async function getSiteEffects() {
  const db = await getDb();
  const [row] = await db.select({ data: contentSections.data }).from(contentSections).where(and(eq(contentSections.page, "home"), eq(contentSections.key, "hero")));
  const d = (row?.data ?? {}) as Record<string, unknown>;
  return { scrollbar: d.scrollbar !== false, progress: d.progress !== false, reveal: d.reveal !== false };
}

/** EN: One section's data, or null when hidden/missing. PT: Dados de uma secção, ou null se escondida. */
export async function getSection<T>(page: string, key: string, locale: Locale): Promise<T | null> {
  const section = (await getPageSections(page, locale)).find((s) => s.key === key);
  return (section?.data as T) ?? null;
}

export async function getOccasionTiles(locale: Locale): Promise<OccasionTileDTO[]> {
  const db = await getDb();
  const rows = await db.query.occasionTiles.findMany({
    orderBy: [asc(occasionTiles.position)],
    with: { category: true },
  });
  return rows.map((t) => ({
    name: t.name[locale],
    phrase: t.phrase[locale],
    imageUrl: t.imageUrl,
    href: t.category?.slug ?? null,
    size: t.size,
  }));
}

export const listStores = cache(async (locale: Locale): Promise<StoreDTO[]> => {
  const db = await getDb();
  const rows = await db.select().from(stores).orderBy(asc(stores.position));
  return rows.map((s) => ({ code: s.code, name: s.name, location: s.location, phone: s.phone, hours: s.hours?.[locale] ?? null }));
});

export async function listDeliveryZones(locale: Locale): Promise<DeliveryZoneDTO[]> {
  const db = await getDb();
  const rows = await db.select().from(deliveryZones).where(eq(deliveryZones.active, true)).orderBy(asc(deliveryZones.position));
  return rows.map((z) => ({ id: z.id, name: z.name, neighbourhoods: z.neighbourhoods, fee: z.fee, eta: z.eta[locale] }));
}

/**
 * EN: Methods switched on in Gestão → Pagamentos, among those the shop offers (M-Pesa only, 15-12-2026).
 * PT: Métodos ligados em Gestão → Pagamentos, entre os que a loja oferece (só M-Pesa, 15-12-2026).
 */
export async function enabledPaymentMethods(): Promise<ShopPaymentMethod[]> {
  const db = await getDb();
  const rows = await db.select().from(paymentMethodSettings).orderBy(asc(paymentMethodSettings.position));
  const shop: readonly string[] = SHOP_PAYMENT_METHODS;
  return rows.filter((r) => r.enabled && shop.includes(r.method)).map((r) => r.method as ShopPaymentMethod);
}

/**
 * EN: Delivery module (design V3: built but switched off at launch; Gestão → Definições). Off → only collection in store.
 * PT: Módulo de entregas (V3: construído mas desligado no arranque; Gestão → Definições). Desligado → só levantamento.
 */
export const deliveryEnabled = () => getSetting<boolean>("delivery.enabled", false);

/**
 * EN: "Preço nos cartões" (Gestão → Definições): off by default in design V3; pieces on sale always show the price.
 * PT: "Preço nos cartões": desligado por defeito no V3; as peças em saldo mostram sempre o preço.
 */
/**
 * EN: "Preço nos cartões" (Definições): true = every card; "sale" = only pieces on sale or in a campaign (the exception
 *     "as campanhas mostram sempre o preço"); false = none.
 * PT: true = todos os cartões; "sale" = só peças em saldo ou campanha (a excepção); false = nenhum.
 */
export async function cardPriceVisible(): Promise<CardPrice> {
  const [on, campaigns] = await Promise.all([getSetting<boolean>("catalog.cardPrice", false), getSetting<boolean>("catalog.cardPriceCampaigns", true)]);
  return on ? true : campaigns ? "sale" : false;
}

export async function getCheckoutOptions(locale: Locale): Promise<CheckoutOptionsDTO> {
  const customer = await currentCustomer();
  const [methods, allStores, zones, pricing, delivery, level, discounts, loyalty] = await Promise.all([
    enabledPaymentMethods(),
    listStores(locale),
    listDeliveryZones(locale),
    getSetting<DeliveryPricing>("delivery.pricing", DEFAULT_PRICING),
    deliveryEnabled(),
    customer ? customerLevel(customer.id) : null,
    discountSettings(),
    loyaltySettings(),
  ]);
  return {
    methods,
    pickupStores: allStores,
    zones: delivery ? zones : [],
    pricing,
    delivery,
    level: level && discounts.level ? { key: level.key, name: level.name[locale], pct: level.pct } : null,
    levelDisplay: discounts.display,
    loyalty: { on: loyalty.on, mtPerPoint: loyalty.mtPerPoint, stack: loyalty.withSales === "stack", onReservations: loyalty.onReservations },
    vouchers: discounts.vouchers,
    myVouchers: customer && discounts.vouchers ? (await customerVouchers(customer.id, level?.key ?? null)).filter((v) => v.state === "unused") : [],
  };
}
