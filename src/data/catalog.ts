import type { CategoryDetails, CategoryKind, CollectionPart, Localized } from "@/types";

/**
 * EN: Category tree of design V3 (menu Essenza · Ocasiões · Noivas · Acessórios · Modeladores; type groups of
 *     "Gestão → Tipos de peça"). Slugs match the old eterna.co.mz collection handles (/collections/<slug>), so old
 *     links can be redirected. Changes to an existing database are applied by src/server/db/seed.ts (catalogue version).
 * PT: Árvore de categorias do design V3 (menu e grupos de "Tipos de peça"). Os slugs coincidem com as colecções do
 *     eterna.co.mz antigo, para redireccionar os links antigos. Numa base já criada, as mudanças entram pelo seed.ts.
 */

export interface CategorySeed {
  slug: string;
  kind: CategoryKind;
  name: Localized;
  singular?: Localized;
  description?: Localized;
  children?: CategorySeed[];
}

const node = (kind: CategoryKind, slug: string, pt: string, en: string, extra: Partial<CategorySeed> = {}): CategorySeed => ({
  kind,
  slug,
  name: { pt, en },
  ...extra,
});

/** EN: A garment type with singular + plural names. PT: Um tipo de peça com nome no singular e plural. */
const type = (slug: string, pt: string, en: string, ptOne: string, enOne: string) =>
  node("type", slug, pt, en, { singular: { pt: ptOne, en: enOne } });

export const categoryTree: CategorySeed[] = [
  // EN: Active seasonal collection (menu "Essenza"); its page shows Festa / Executiva. PT: Colecção activa (menu "Essenza").
  node("collection", "essenza", "Essenza", "Essenza", {
    description: {
      pt: "Descubra a ESSENZA, a nova colecção ETERNA que celebra a mulher através da elegância, sofisticação, versatilidade e feminilidade, do universo executivo às ocasiões especiais.",
      en: "Discover ESSENZA, the new ETERNA collection celebrating women through elegance, sophistication, versatility and femininity, from the business world to special occasions.",
    },
  }),
  node("department", "roupa-de-festa", "Roupa de Festa", "Party Wear", {
    description: { pt: "Brilho para a noite, do cocktail à gala.", en: "Sparkle for the evening, from cocktail to gala." },
    children: [
      type("vestidos-longos", "Vestidos longos", "Long dresses", "Vestido longo", "Long dress"),
      type("vestidos-cocktail", "Vestidos cocktail", "Cocktail dresses", "Vestido cocktail", "Cocktail dress"),
      type("fatos-cerimonia", "Fatos de cerimónia", "Ceremony suits", "Fato de cerimónia", "Ceremony suit"),
      type("macaoes-festa", "Macacões de festa", "Party jumpsuits", "Macacão de festa", "Party jumpsuit"),
    ],
  }),
  node("department", "roupa-executiva", "Roupa Executiva", "Business Wear", {
    description: { pt: "Corte impecável, do escritório à reunião.", en: "Impeccable tailoring, from the office to the meeting room." },
    children: [
      type("fatos-executivos", "Fatos executivos", "Business suits", "Fato executivo", "Business suit"),
      type("vestidos-executivos", "Vestidos executivos", "Business dresses", "Vestido executivo", "Business dress"),
      type("macaoes-executivos", "Macacões executivos", "Business jumpsuits", "Macacão executivo", "Business jumpsuit"),
      type("blazers-casacos", "Blazers", "Blazers", "Blazer", "Blazer"),
      type("casaquinhos", "Casaquinhos", "Cardigans", "Casaquinho", "Cardigan"),
      type("calcas", "Calças", "Trousers", "Calças", "Trousers"),
      type("saias", "Saias", "Skirts", "Saia", "Skirt"),
      type("blusas", "Blusas", "Blouses", "Blusa", "Blouse"),
    ],
  }),
  node("department", "ocasioes", "Ocasiões", "Occasions", {
    description: {
      pt: "Na ETERNA, cada ocasião merece um look à sua altura. Descubra vestidos, macacões e conjuntos pensados para casamentos, galas, formaturas, eventos corporativos e outras celebrações especiais.",
      en: "At ETERNA, every occasion deserves a look to match. Discover dresses, jumpsuits and sets for weddings, galas, graduations, corporate events and other special celebrations.",
    },
    children: [
      node("occasion", "madrinha-mae-noiva", "Madrinha & Mãe da Noiva", "Bridesmaid & Mother of the Bride"),
      node("occasion", "noivado-lobolo", "Noivado & Lobolo", "Engagement & Lobolo"),
      node("occasion", "evento-corporativo", "Evento Corporativo", "Corporate Event"),
      node("occasion", "gala", "Gala", "Gala"),
      node("occasion", "convidada", "Convidada", "Wedding guest", {
        description: {
          pt: "Casamentos, aniversários e galas: vestidos longos, cocktail e macacões com cortes que valorizam a silhueta.",
          en: "Weddings, birthdays and galas: long and cocktail dresses and jumpsuits with flattering cuts.",
        },
      }),
      node("occasion", "finalistas-debutantes", "Finalistas & Debutantes", "Graduation & Debutante"),
    ],
  }),
  node("department", "noivas", "Noivas", "Bridal", {
    description: {
      pt: "Entre a suavidade etérea da THE WHITE COLLECTION e o esplendor da ETERNA PRIVÉE, cada noiva descobre o vestido que traduz os seus sonhos.",
      en: "Between the ethereal softness of THE WHITE COLLECTION and the splendour of ETERNA PRIVÉE, every bride finds the dress that tells her dream.",
    },
    children: [
      node("collection", "white-collection", "The White Collection", "The White Collection", {
        description: { pt: "Leveza etérea e fluidez de cortes clássicos.", en: "Ethereal lightness and the flow of classic cuts." },
      }),
      node("collection", "eterna-privee", "Eterna Privée", "Eterna Privée", {
        description: { pt: "A elegância envolvente de silhuetas mais ajustadas.", en: "The captivating elegance of more fitted silhouettes." },
      }),
      type("vestidos-de-noiva", "Vestidos de noiva", "Wedding dresses", "Vestido de noiva", "Wedding dress"),
      node("department", "acessorios-noiva", "Acessórios de Noiva", "Bridal Accessories", {
        description: { pt: "Véus, tiaras e detalhes.", en: "Veils, tiaras and details." },
        children: [
          type("veus-noiva", "Véus", "Veils", "Véu", "Veil"),
          type("tiaras-noiva", "Tiaras", "Tiaras", "Tiara", "Tiara"),
          type("capas-noiva", "Capas", "Capes", "Capa", "Cape"),
          type("sapatos-noiva", "Sapatos de noiva", "Bridal shoes", "Sapatos de noiva", "Bridal shoes"),
          type("cintos-noiva", "Cintos", "Belts", "Cinto", "Belt"),
          type("pochettes-de-noiva", "Pochettes de noiva", "Bridal clutches", "Pochette de noiva", "Bridal clutch"),
        ],
      }),
    ],
  }),
  node("department", "acessorios", "Acessórios", "Accessories", {
    children: [
      node("department", "acessorios-festa", "Acessórios de Festa", "Party Accessories", {
        children: [
          type("pochettes", "Pochettes", "Clutches", "Pochette", "Clutch"),
          type("fascinators", "Fascinators", "Fascinators", "Fascinator", "Fascinator"),
          type("echarpes", "Echarpes", "Scarves", "Echarpe", "Scarf"),
          type("sapatos-cerimonia", "Sapatos de cerimónia", "Occasion shoes", "Sapatos", "Shoes"),
          type("bijuteria", "Bijuteria", "Jewellery", "Bijuteria", "Jewellery"),
        ],
      }),
      node("department", "acessorios-executivos", "Acessórios Executivos", "Business Accessories", {
        children: [
          type("carteiras", "Carteiras", "Handbags", "Carteira", "Handbag"),
          type("sapatos-executivos", "Sapatos executivos", "Business shoes", "Sapatos executivos", "Business shoes"),
        ],
      }),
    ],
  }),
  node("department", "modeladores", "Modeladores", "Shapewear", {
    children: [
      type("bodys-modeladores", "Bodys", "Shaping bodysuits", "Body modelador", "Shaping bodysuit"),
      type("calcoes-modeladores", "Calções", "Shaping shorts", "Calções modeladores", "Shaping shorts"),
      type("soutiens", "Soutiens", "Bras", "Soutien", "Bra"),
      type("calcinhas-modeladoras", "Calcinhas", "Shaping briefs", "Calcinha modeladora", "Shaping briefs"),
      type("modeladores-bracos", "Modeladores de braços", "Arm shapers", "Modelador de braços", "Arm shaper"),
      type("saias-modeladoras", "Saias modeladoras", "Shaping skirts", "Saia modeladora", "Shaping skirt"),
      type("macaoes-modeladores", "Macacões modeladores", "Shaping jumpsuits", "Macacão modelador", "Shaping jumpsuit"),
    ],
  }),
];

/**
 * EN: Old eterna.co.mz (Shopify) collection handles whose name differs from the category slug here. Every other old
 *     handle that matches a slug maps to itself. Used by the import (which categories a product is in) and by the
 *     redirects of old links (/collections/<handle>). Old collections without an equivalent (Plus Size, Natal…) are left out.
 * PT: Colecções do eterna.co.mz antigo (Shopify) cujo nome é diferente do slug daqui; as restantes que coincidem com um
 *     slug ligam a si mesmas. Usado na importação e nos redireccionamentos dos links antigos. As que não têm
 *     equivalente (Plus Size, Natal…) ficam de fora.
 */
export const OLD_COLLECTIONS: Record<string, string> = {
  "acessorios-1": "acessorios",
  acessorios: "acessorios-festa",
  "convidada-list": "convidada",
  "evento-corporativo-new": "evento-corporativo",
  "finalistas-debutants-new": "finalistas-debutantes",
  "gala-new": "gala",
  "madrinha-mae-da-noiva-new": "madrinha-mae-noiva",
  "noivado-lobolo-new": "noivado-lobolo",
};

/**
 * EN: Starting images of design V3 (public/images/v3): the circle photo of each type, the cover of each collection and
 *     the picture of each group. The team changes them in Gestão → Tipos de peça / Colecções.
 * PT: Imagens iniciais do design V3: a foto do círculo de cada tipo, a capa de cada colecção e a imagem de cada grupo.
 *     A equipa muda-as em Gestão → Tipos de peça / Colecções.
 */
const V3 = (key: string) => `/images/v3/${key}.webp`;
export const CATEGORY_IMAGES: Record<string, string> = {
  essenza: V3("s-essenza"),
  "roupa-de-festa": V3("s-festa"),
  "roupa-executiva": V3("t-blazers"),
  ocasioes: V3("s-ocasioes"),
  noivas: V3("s-noivas"),
  acessorios: V3("s-acessorios"),
  "acessorios-festa": V3("s-acessorios-festa"),
  modeladores: V3("s-modeladores"),
  convidada: V3("s-convidada"),
  gala: V3("occ-gala"),
  "evento-corporativo": V3("occ-corporativo"),
  "finalistas-debutantes": V3("occ-formatura"),
  "madrinha-mae-noiva": V3("occ-mae"),
  "noivado-lobolo": V3("occ-noivado"),
  "white-collection": V3("t-white"),
  "eterna-privee": V3("t-privee"),
  "vestidos-de-noiva": V3("t-white2"),
  "vestidos-longos": V3("t-vestidos-longos"),
  "vestidos-cocktail": V3("t-vestidos-cocktail"),
  "fatos-cerimonia": V3("t-fatos-cerimonia"),
  "macaoes-festa": V3("t-macaoes-festa"),
  "fatos-executivos": V3("t-fatos-executivos"),
  "vestidos-executivos": V3("t-vestidos-executivos"),
  "macaoes-executivos": V3("t-macaoes-executivos"),
  "blazers-casacos": V3("t-blazers"),
  casaquinhos: V3("t-casaquinhos"),
  calcas: V3("t-calcas"),
  saias: V3("t-saias"),
  blusas: V3("t-blusas"),
  pochettes: V3("t-pochettes"),
  fascinators: V3("t-fascinators"),
  echarpes: V3("t-echarpes"),
  "sapatos-cerimonia": V3("t-sapatos-cerimonia"),
  bijuteria: V3("t-bijuteria"),
  carteiras: V3("t-carteiras"),
  "sapatos-executivos": V3("t-sapatos-executivos"),
  "bodys-modeladores": V3("t-bodys"),
  "calcoes-modeladores": V3("t-calcoes"),
  soutiens: V3("t-soutiens"),
  "calcinhas-modeladoras": V3("t-calcinhas"),
  "modeladores-bracos": V3("t-bracos"),
  "saias-modeladoras": V3("t-saias-mod"),
  "macaoes-modeladores": V3("t-macaoes-mod"),
  "veus-noiva": V3("t-veus"),
  "tiaras-noiva": V3("t-tiaras"),
  "capas-noiva": V3("t-capas"),
  "sapatos-noiva": V3("t-sapatos-noiva"),
  "cintos-noiva": V3("t-cintos"),
  "pochettes-de-noiva": V3("t-pochettes-noiva"),
};

/** EN: The active collection of design V3. PT: A colecção activa do design V3. */
export const COLLECTION_DETAILS: Record<string, CategoryDetails> = {
  // EN: Type, number and planned dates as the data version "colecoes-v3" gives existing databases (a new one has them
  //     from the start, for the planning calendar). PT: Tipo, número e datas como a versão «colecoes-v3» dá às bases
  //     existentes (uma base nova já os tem, para o calendário de planeamento).
  essenza: {
    collectionType: "seasonal",
    number: "II",
    year: 2026,
    startsOn: "2026-08-03",
    endsOn: "2026-12-31",
    edition: { pt: "Colecção II · 2026", en: "Collection II · 2026" },
    season: { pt: "Agosto a dezembro · na Loja 2 e no site", en: "August to December · at Store 2 and online" },
    lines: ["roupa-de-festa", "roupa-executiva"],
    active: true,
    status: "active",
  },
};

/**
 * EN: The two parts of Natal & Réveillon, as first shown (Gestão → Colecções and the seed's 2027 calendar).
 * PT: As duas partes de Natal & Réveillon, como aparecem ao início (Gestão → Colecções e o calendário 2027 do seed).
 */
export const FESTIVE_PARTS: CollectionPart[] = [
  {
    key: "natal",
    name: { pt: "Natal", en: "Christmas" },
    text: { pt: "Veludo, vermelho e dourado para a noite de 24, à mesa com quem mais importa.", en: "Velvet, red and gold for the night of the 24th, at the table with those who matter most." },
    imageUrl: null,
    ids: [],
  },
  {
    key: "reveillon",
    name: { pt: "Réveillon", en: "New Year's Eve" },
    text: { pt: "Brilho, lantejoulas e champanhe para entrar no ano novo à meia-noite.", en: "Sparkle, sequins and champagne to step into the new year at midnight." },
    imageUrl: null,
    ids: [],
  },
];

export interface PlannedCollection {
  slug: string;
  name: Localized;
  details: CategoryDetails;
}

const season = (pt: string, en: string): Localized => ({ pt: `${pt} · na Loja 2 e no site`, en: `${en} · at Store 2 and online` });
const seasonal2027 = (number: string, startsOn: string, endsOn: string, when: Localized): PlannedCollection => ({
  slug: `coleccao-${number.toLowerCase()}-2027`,
  name: { pt: `Colecção ${number} · 2027`, en: `Collection ${number} · 2027` },
  details: {
    collectionType: "seasonal",
    number,
    year: 2027,
    startsOn,
    endsOn,
    edition: { pt: `Colecção ${number} · 2027`, en: `Collection ${number} · 2027` },
    season: when,
    lines: ["roupa-de-festa", "roupa-executiva"],
    buttonLink: "auto",
    status: "draft",
  },
});

/**
 * EN: The owner's 2027 collection calendar («Eterna - Calendário de Coleções 2027»): drafts with the planned dates, for
 *     Gestão → Colecções → Calendário de planeamento. The team gives each one its name, texts and pieces and activates
 *     it by hand. Natal e Fim do Ano is part of Colecção III, not a new collection: it runs alongside it as Natal &
 *     Réveillon, like in 2026. "saldos-2027" is the address of the Saldos the team already made.
 * PT: Calendário de colecções 2027 da dona: rascunhos com as datas planeadas, para o calendário de planeamento da
 *     gestão. A equipa dá a cada um o nome, os textos e as peças, e activa-o à mão. O Natal e Fim do Ano faz parte da
 *     Colecção III, não é uma colecção nova: corre ao lado dela como Natal & Réveillon, como em 2026. «saldos-2027» é o
 *     endereço dos Saldos que a equipa já criou.
 */
export const CALENDAR_2027: PlannedCollection[] = [
  {
    slug: "saldos-2027",
    name: { pt: "Saldos 2027", en: "Saldos 2027" },
    details: {
      collectionType: "sale",
      year: 2027,
      startsOn: "2027-01-06",
      endsOn: "2027-02-06",
      season: season("Janeiro a fevereiro", "January to February"),
      lines: ["roupa-de-festa", "roupa-executiva", "acessorios"],
      salePercent: 40,
      saleItems: {},
      lineCovers: {},
      buttonLink: "auto",
      status: "draft",
    },
  },
  seasonal2027("I", "2027-02-08", "2027-05-29", season("Fevereiro a maio", "February to May")),
  seasonal2027("II", "2027-06-01", "2027-09-07", season("Junho a setembro", "June to September")),
  seasonal2027("III", "2027-09-09", "2027-12-31", season("Setembro a dezembro", "September to December")),
  {
    slug: "natal-e-fim-do-ano-2027",
    name: { pt: "Natal e Fim do Ano 2027", en: "Christmas & New Year 2027" },
    details: {
      collectionType: "festive",
      year: 2027,
      startsOn: "2027-11-29",
      endsOn: "2027-12-31",
      season: season("Novembro a dezembro", "November to December"),
      lines: [],
      parts: FESTIVE_PARTS.map((p) => ({ ...p, ids: [] })),
      buttonLink: "auto",
      status: "draft",
    },
  },
];

/** EN: Every slug in the tree. PT: Todos os slugs da árvore. */
export function categorySlugs(nodes: CategorySeed[] = categoryTree, out: string[] = []): string[] {
  for (const n of nodes) {
    out.push(n.slug);
    if (n.children) categorySlugs(n.children, out);
  }
  return out;
}

/** EN: Category for an old Shopify collection handle, or null. PT: Categoria de uma colecção antiga, ou null. */
export function categoryForOldCollection(handle: string): string | null {
  if (OLD_COLLECTIONS[handle]) return OLD_COLLECTIONS[handle];
  return categorySlugs().includes(handle) ? handle : null;
}

/** EN: Size scale used by the category filter. PT: Escala de tamanhos do filtro de categoria. */
export const SIZE_SCALE = [
  "00US/30EUR/XXS",
  "0US/32EUR/XS",
  "2US/34EUR/XS",
  "4US/36EUR/S",
  "6US/38EUR/S",
  "8US/40EUR/M",
  "10US/42EUR/M",
  "12US/44EUR/L",
  "14US/46EUR/L",
  "16US/48EUR/XL",
  "18US/50EUR/XL",
  "20US/52EUR/XXL",
  "22US/54EUR/XXL",
];
