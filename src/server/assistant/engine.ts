import "server-only";
import { eq } from "drizzle-orm";
import { ASSISTANT_DEFAULT, menuChips, norm, type AssistantSettings, type ChatCard, type ChatContext, type Topic } from "@/data/assistant";
import { BRIDAL_DEFAULT } from "@/data/bridal";
import { formatMZN } from "@/lib/format";
import { productHref } from "@/lib/links";
import type { Locale } from "@/types";
import { listProducts } from "../catalog";
import { deliveryEnabled, enabledPaymentMethods, listStores } from "../content";
import { getDb } from "../db";
import { getContacts } from "../contacts";
import { orders, products } from "../db/schema";
import { reservationSettings } from "../reservations";
import { getSetting } from "../settings";
import { isShopQuery, namedPieces, readShopQuery, sameWord, shopAnswer, stockSizes, type ShopQuery } from "./shop";

/**
 * EN: The assistant's answers (design V3-Chat): words that ask for a person, an order number, a piece code, then the
 *     questions of Gestão → Assistente in order. Answers read the live data of the site, so a price, a package or an
 *     hour changed in the back-office is answered at once. No paid AI: nothing is sent outside.
 * PT: As respostas do assistente (V3-Chat): palavras que pedem uma pessoa, número de encomenda, código de peça e depois
 *     as perguntas da gestão, por ordem. As respostas lêem os dados do site, por isso uma mudança na gestão responde-se
 *     logo. Sem inteligência artificial paga: nada sai do site.
 */

export const assistantSettings = () => getSetting<AssistantSettings>("assistant", ASSISTANT_DEFAULT);

export interface Answer {
  text: string;
  action?: { label: string; href: string };
  human?: boolean;
  miss?: boolean;
  cards?: ChatCard[];
  chips?: string[];
  ctx?: ChatContext;
}

const L = (locale: Locale, pt: string, en: string) => (locale === "pt" ? pt : en);
const HUMAN = ["pessoa", "humano", "atendente", "falar com", "alguem", "gerente", "person", "human", "someone", "agent"];
const HELLO = ["ola", "bom dia", "boa tarde", "boa noite", "obrigad", "hello", "hi ", "thanks", "thank you"];
const PAY_NAMES: Record<string, string> = {
  mpesa: "M-Pesa",
  emola: "e-Mola",
  mkesh: "mKesh",
  card: "cartão Visa ou Mastercard",
  paypal: "PayPal",
  transfer: "transferência bancária",
  cod: "pagamento na entrega",
  test: "",
};
const STATUS: Record<string, [string, string]> = {
  pending: ["está a ser preparada", "is being prepared"],
  ready: ["está pronta para levantar na loja", "is ready to collect in store"],
  collected: ["já foi levantada", "has been collected"],
  assigned: ["está pronta e já tem entregador", "is ready and has a driver"],
  in_transit: ["está a caminho", "is on its way"],
  delivered: ["foi entregue", "has been delivered"],
  confirmed: ["foi entregue", "has been delivered"],
  cancelled: ["foi cancelada", "was cancelled"],
};

/** EN: Greeting at the start of a conversation. PT: Saudação no início da conversa. */
export const greeting = (locale: Locale) =>
  L(
    locale,
    "Olá! Bem-vinda à ETERNA. Posso ajudar com as nossas colecções, tamanhos, reservas, pagamentos, provas de noiva, horário e encomendas. Será também um prazer recebê-la na nossa loja no Glória Mall. A qualquer momento pode falar com uma pessoa da equipa.",
    "Hello! Welcome to ETERNA. I can help with our collections, sizes, reservations, payments, bridal fittings, opening hours and orders. We'd also love to welcome you at our store in Glória Mall. You can talk to a person from the team at any time.",
  );

export const humanText = (s: AssistantSettings, locale: Locale) =>
  L(
    locale,
    `Claro. A equipa responde de segunda a sexta, ${s.teamWeek}, e ao sábado, ${s.teamSat}. Passamos esta conversa, para não ter de repetir nada. Como prefere continuar?`,
    `Of course. The team answers Monday to Friday, ${s.teamWeek}, and Saturday, ${s.teamSat}. We pass this conversation on so you don't have to repeat anything. How would you like to continue?`,
  );

/**
 * EN: A word of a question in the text: short words (1–2 letters, "M", "38") must be whole words; longer ones may start
 *     a word ("reserv" → "reservar").
 * PT: Palavras curtas têm de ser palavras inteiras; as mais longas podem começar uma palavra.
 */
function matches(n: string, word: string, exact = false) {
  const w = norm(word).trim();
  if (!w) return false;
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(w.length <= 2 ? `(^|[^a-z0-9])${esc}([^a-z0-9-]|$)` : `(^|[^a-z0-9])${esc}`).test(n)) return true;
  // EN: One typo or a plural forgiven in longer single words ("horaro", "devolucoes"). PT: Um erro ou plural perdoado.
  return !exact && w.length >= 5 && !/[^a-z]/.test(w) && sameWord(n, w);
}

// EN: Frequent questions of the menu (those of the old chat and more). PT: Perguntas frequentes do menu.
const FAQ = (locale: Locale) =>
  locale === "pt"
    ? ["Onde ficam as lojas?", "Qual é o horário?", "É preciso marcação?", "Que tamanhos têm?", "Posso reservar uma peça?", "Que formas de pagamento aceitam?", "Fazem trocas ou devoluções?", "Fazem entregas?", "Como funciona a prova de noiva?", "Têm estacionamento?"]
    : ["Where are the stores?", "What are the opening hours?", "Do I need an appointment?", "What sizes do you have?", "Can I reserve a piece?", "Which payments do you accept?", "Do you accept exchanges or returns?", "Do you deliver?", "How does a bridal fitting work?", "Is there parking?"];

// EN: Topics about the pieces themselves: a question that also names pieces ("vestido azul") is answered with pieces.
// PT: Temas sobre as próprias peças: se a pergunta também nomeia peças ("vestido azul"), responde-se com peças.
const ABOUT_PIECES = new Set(["preco", "tamanho", "disponibilidade", "colecoes", "plus-size", "marcas", "acessorios"]);
// EN: Words that name a piece or an occasion more than a service ("noiva" in "vestido de noiva"). PT: Palavras fracas.
const WEAK = new Set(["noiva", "casamento", "bridal", "festa", "executiva", "cerimonia", "gala", "madrinha", "convidada", "noivado", "showroom", "sapato", "sapatos", "carteira", "pochette"]);

async function contactsAnswer(locale: Locale): Promise<Answer> {
  const c = await getContacts();
  const on = c.channels.filter((x) => x.on);
  const wa = on.find((x) => x.whatsapp);
  const phones = on.filter((x) => x.kind === "phone" && !x.whatsapp).map((x) => `${x.label}: ${x.value}`);
  const mails = on.filter((x) => x.kind === "email").map((x) => x.value);
  const social = c.social.filter((x) => x.on).map((x) => x.handle);
  const parts = [
    wa ? `WhatsApp: ${wa.value}` : "",
    phones.join(" · "),
    mails.length ? `E-mail: ${mails.join(", ")}` : "",
    social.length ? `${L(locale, "Redes sociais", "Social media")}: ${[...new Set(social)].join(", ")}` : "",
  ].filter(Boolean);
  return {
    text: L(locale, `Pode falar connosco por: ${parts.join(". ")}.`, `You can reach us on: ${parts.join(". ")}.`),
    action: wa ? { label: L(locale, "Abrir o WhatsApp", "Open WhatsApp"), href: "/api/v1/whatsapp" } : undefined,
  };
}

/** EN: Piece codes in the text ("M164", "SUIT311", "8G1L7"). PT: Códigos de peça no texto. */
function codesIn(text: string) {
  return [...new Set((text.toUpperCase().match(/\b[A-Z0-9]*\d[A-Z0-9]*\b/g) ?? []).filter((x) => x.length >= 3 && !/^\d{1,2}$/.test(x) && !/^ET$/.test(x)))].slice(0, 3);
}

/**
 * EN: What the chat says about one piece, never the price (owner 2026-12-17): wedding dresses by name and size; other
 *     pieces by reference, colours and sizes.
 * PT: O que o chat diz de uma peça, nunca o preço (dona 17-12-2026): vestidos de noiva pelo nome e tamanho; as outras
 *     pela referência, cores e tamanhos.
 */
async function pieceAnswer(code: string, locale: Locale, withStock: boolean): Promise<Answer | null> {
  const [p] = await listProducts({ slugs: [code.toLowerCase()] }, locale);
  if (!p) return null;
  void withStock;
  const href = productHref(p.slug, locale);
  const action = { label: L(locale, "Ver a peça", "See the piece"), href };
  const sizes = stockSizes(p);
  const unique = L(locale, " Como as nossas peças são únicas, a disponibilidade pode mudar rapidamente: confirme com a equipa ou visite-nos.", " As our pieces are unique, availability can change quickly: check with the team or visit us.");
  if (p.bridal) {
    return {
      text: sizes.length
        ? L(locale, `O vestido «${p.name}» está disponível no tamanho ${sizes.join(", ")}.`, `The "${p.name}" dress is available in size ${sizes.join(", ")}.`) + unique
        : L(locale, `O vestido «${p.name}» não tem tamanhos disponíveis neste momento; a nossa equipa terá todo o prazer em sugerir alternativas.`, `The "${p.name}" dress has no sizes available right now; our team will be happy to suggest alternatives.`),
      action,
    };
  }
  const type = p.type?.name ? ` (${p.type.name.toLowerCase()})` : "";
  const colors = p.colors.map((c) => c.name.toLowerCase());
  if (!sizes.length)
    return {
      text: L(
        locale,
        `O ${p.code}${type} está esgotado neste momento. Como as nossas peças são únicas, não há reposição garantida; a nossa equipa terá todo o prazer em sugerir alternativas.`,
        `${p.code}${type} is sold out right now. As our pieces are unique, a restock is not guaranteed; our team will be happy to suggest alternatives.`,
      ),
      action,
    };
  return {
    text:
      L(
        locale,
        `O ${p.code}${type} existe${colors.length ? ` em ${colors.join(", ")}` : ""}, nos tamanhos ${sizes.join(", ")}.`,
        `${p.code}${type} comes${colors.length ? ` in ${colors.join(", ")}` : ""}, in sizes ${sizes.join(", ")}.`,
      ) + unique,
    action,
  };
}

async function orderAnswer(number: string, locale: Locale): Promise<Answer> {
  const db = await getDb();
  const [o] = await db.select({ number: orders.number, status: orders.fulfillmentStatus, payment: orders.paymentStatus, type: orders.fulfillmentType }).from(orders).where(eq(orders.number, number));
  if (!o) return { text: L(locale, `Não encontro a encomenda ${number}. Confirme o número (começa por ET-, por exemplo ET-2026-0024).`, `I can't find order ${number}. Please check the number (it starts with ET-, e.g. ET-2026-0024).`) };
  if (o.payment === "pending") return { text: L(locale, `A encomenda ${o.number} está à espera da confirmação do pagamento.`, `Order ${o.number} is waiting for the payment to be confirmed.`) };
  const st = STATUS[o.status] ?? STATUS.pending;
  const tail =
    o.status === "pending"
      ? L(locale, o.type === "pickup" ? " Avisamos por WhatsApp quando estiver pronta para levantar na loja." : " Avisamos por WhatsApp quando sair para entrega.", o.type === "pickup" ? " We'll message you on WhatsApp when it's ready to collect." : " We'll message you on WhatsApp when it leaves for delivery.")
      : "";
  return { text: L(locale, `A encomenda ${o.number} ${st[0]}.${tail}`, `Order ${o.number} ${st[1]}.${tail}`) };
}

async function topicAnswer(t: Topic, text: string, locale: Locale): Promise<Answer> {
  switch (t.kind) {
    case "price":
      return { text: L(locale, "Diga-me a referência da peça (por exemplo SUIT311 ou M164) e digo-lhe o preço, as cores e os tamanhos que temos.", "Tell me the piece reference (e.g. SUIT311 or M164) and I'll tell you the price, colours and sizes we have.") };
    case "stock":
      return {
        text: L(
          locale,
          "Recomendamos que consulte o guia de tamanhos e compare as suas medidas de busto, cintura e anca. Se estiver entre dois tamanhos, a recomendação geral é escolher o maior; o corte e o tecido também influenciam o ajuste. Temos tamanhos do XS ao XXL, mas como as peças são únicas variam de peça para peça: diga-me a referência e vejo os tamanhos no site. A melhor forma de confirmar é experimentar na loja.",
          "We recommend checking the size guide and comparing your bust, waist and hip measurements. If you are between two sizes, the general advice is to choose the larger one; cut and fabric also affect the fit. We carry XS to XXL, but as pieces are unique sizes vary per piece: tell me the reference and I'll check the sizes on the site. The best way to be sure is to try it on in store.",
        ),
        action: { label: L(locale, "Guia de tamanhos", "Size guide"), href: `/${locale}/info/tamanhos` },
      };
    case "reservations": {
      const r = await reservationSettings();
      return {
        text: L(
          locale,
          `Sim. A reserva faz-se com um sinal de ${r.depositPct}% do valor e a peça fica reservada em seu nome até ${r.days} dias (${r.bridalDays} nos vestidos de noiva e peças da Bridal). O restante paga-se no levantamento. Se a peça não for levantada no prazo, a reserva termina automaticamente. O sinal não é reembolsável e a reserva não pode ser transferida para outro artigo.`,
          `Yes. You reserve with a ${r.depositPct}% deposit and the piece is kept in your name for up to ${r.days} days (${r.bridalDays} for bridal pieces). You pay the rest when you collect it. If it is not collected in time, the reservation ends automatically. The deposit is not refundable and the reservation cannot be moved to another piece.`,
        ),
        action: { label: L(locale, "Como reservar", "How to reserve"), href: `/${locale}/como-comprar` },
      };
    }
    case "payments": {
      const names = (await enabledPaymentMethods()).map((m) => PAY_NAMES[m] ?? m).filter(Boolean);
      const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${L(locale, "e", "and")} ${names[names.length - 1]}` : (names[0] ?? "");
      return {
        text: L(
          locale,
          `Aceitamos ${list}. Nos pagamentos por telemóvel, o PIN introduz-se no seu telemóvel: o site nunca o pede.`,
          `We accept ${list}. For mobile payments the PIN is entered on your phone: the site never asks for it.`,
        ),
      };
    }
    case "fittings": {
      const b = await getSetting("fittings.bridal", BRIDAL_DEFAULT);
      const pk = b.packages
        .filter((p) => p.status === "active")
        .map((p) => `${p.name}: ${p.dresses} ${L(locale, "vestidos", "dresses")}, ${p.minutes >= 60 ? `${p.minutes / 60} ${L(locale, p.minutes === 60 ? "hora" : "horas", p.minutes === 60 ? "hour" : "hours")}` : `${p.minutes} min`}, ${formatMZN(p.price, locale).replace(",00", "")}`)
        .join(". ");
      return {
        text: L(
          locale,
          `A ETERNA Bridal Showroom (Glória Mall, Loja 22) funciona exclusivamente mediante marcação, feita no nosso website com pelo menos ${b.advanceHours} horas de antecedência; fica confirmada depois do pagamento do pacote. ${pk}. Pode trazer até ${b.companions} acompanhantes e juntar até ${b.extraMax} vestidos extra a ${formatMZN(b.extraPrice, locale).replace(",00", "")} cada. O valor da prova é descontado no vestido se o comprar em ${b.discountDays} dias.`,
          `The ETERNA Bridal Showroom (Glória Mall, Store 22) works by appointment only, booked on our website at least ${b.advanceHours} hours ahead and confirmed once the package is paid. ${pk}. You can bring up to ${b.companions} companions and add up to ${b.extraMax} extra dresses at ${formatMZN(b.extraPrice, locale).replace(",00", "")} each. The fitting fee is deducted from the dress if you buy it within ${b.discountDays} days.`,
        ),
        action: { label: L(locale, "Agendar prova", "Book a fitting"), href: `/${locale}/fitting` },
      };
    }
    case "hours": {
      const stores = await listStores(locale);
      const lines = stores.map((s) => `${s.location}${s.hours ? ` · ${s.hours}` : ""}`).join(". ");
      return {
        text: L(locale, `Estamos no Glória Mall, em Maputo. ${lines}. Será um prazer recebê-la!`, `We're at Glória Mall, Maputo. ${lines}. We look forward to welcoming you!`),
        action: { label: L(locale, "Como chegar", "Directions"), href: `/${locale}#contactos` },
      };
    }
    case "order":
      return { text: L(locale, "Diga-me o número da encomenda (começa por ET-, por exemplo ET-2026-0024) e vejo como está.", "Tell me the order number (it starts with ET-, e.g. ET-2026-0024) and I'll check it.") };
    case "deliveries":
      if (await deliveryEnabled())
        return { text: L(locale, "Entregamos em Maputo e Matola. O valor e o prazo da sua zona aparecem no checkout, antes de pagar.", "We deliver in Maputo and Matola. The fee and time for your area show at checkout, before you pay.") };
      return {
        miss: true,
        text: L(
          locale,
          "Neste momento as compras levantam-se na loja do Glória Mall, em Maputo. As entregas ao domicílio estão a ser preparadas. Para envios para outra cidade, a equipa pode ajudar: quer falar com uma pessoa?",
          "Right now purchases are collected at our Glória Mall store in Maputo. Home delivery is being prepared. For other cities the team can help: would you like to talk to a person?",
        ),
      };
    default:
      return { text: t.text || text };
  }
}

/** EN: Pieces for a description, with an introduction. PT: Peças para uma descrição, com introdução. */
export async function piecesFor(search: string, locale: Locale, intro = ""): Promise<Answer> {
  const r = await shopAnswer(await readShopQuery(search, locale), locale);
  return {
    text: intro ? `${intro}\n\n${r.text}` : r.text,
    cards: r.cards,
    action: r.more ?? undefined,
    chips: r.chips.length ? r.chips : undefined,
    ctx: { search },
  };
}

/** EN: Did she say which pieces she wants (type, colour or part), not only the occasion? PT: Disse que peças quer? */
const namesPieces = (q: ShopQuery) => q.types.length > 0 || q.colors.length > 0 || !!q.detail;

/**
 * EN: A situation ("vou a uma apresentação"): advice; then the pieces if she already said what she wants, otherwise
 *     the question with its answer buttons. PT: Uma situação: conselho; depois as peças se já disse o que quer, senão
 *     a pergunta com os botões.
 */
async function situationAnswer(t: Topic, text: string, q: ShopQuery, locale: Locale): Promise<Answer> {
  const base = t.search ?? "";
  if (namesPieces(q)) return piecesFor(`${base} ${text}`.trim(), locale, t.text);
  if (t.ask)
    return {
      text: `${t.text}\n\n${t.ask.question}`.trim(),
      chips: t.ask.options.map((o) => o.label),
      ctx: { search: base, options: t.ask.options },
    };
  if (base) return piecesFor(base, locale, t.text);
  return { text: t.text };
}

/**
 * EN: The answer to one message. `channel` filters the questions switched on for the site or WhatsApp.
 * PT: A resposta a uma mensagem. `channel` filtra as perguntas ligadas para o site ou o WhatsApp.
 */
export async function answer(text: string, locale: Locale, channel: "site" | "whatsapp", s?: AssistantSettings, ctx?: ChatContext | null): Promise<Answer> {
  const settings = s ?? (await assistantSettings());
  const n = ` ${norm(text)} `;
  const has = (words: string[]) => words.some((w) => matches(n, w));
  const topics = settings.topics.filter((t) => t.on && t[channel]);
  const topic = (kind: Topic["kind"]) => topics.find((t) => t.kind === kind);

  // EN: Exact words only ("algum" is not "alguém"). PT: Só palavras exactas ("algum" não é "alguém").
  if (HUMAN.some((w) => matches(n, w, true))) return { human: true, text: humanText(settings, locale) };

  if (/^\s*(menu|inicio|voltar|start|home)\s*$/.test(n)) return { text: L(locale, "O que pretende explorar?", "What would you like to explore?"), chips: menuChips(locale) };
  if (has(["perguntas frequentes", "pergunta frequente", "faq", "duvidas frequentes", "frequent questions"]))
    return { text: L(locale, "Perguntas frequentes: escolha uma.", "Frequent questions: choose one."), chips: FAQ(locale) };

  // EN: An answer button of the previous question ("Fato com saia"). PT: Um botão da pergunta anterior.
  const picked = ctx?.options?.find((o) => norm(o.label).trim() === norm(text).trim());
  if (picked?.search) return piecesFor(`${ctx?.search ?? ""} ${picked.search}`.trim(), locale);

  const ord = text.toUpperCase().match(/ET-\d{4}-\d{3,5}/);
  if (ord && topic("order")) return orderAnswer(ord[0], locale);

  if (has(["whatsapp", "e-mail", "email", "telefone", "telemovel", "contacto", "contactos", "contato", "ligar", "instagram", "facebook", "tiktok", "redes sociais", "phone number", "contact"])) return contactsAnswer(locale);

  const codes = codesIn(text);
  if (codes.length && (topic("price") || topic("stock"))) {
    const stockWords = topic("stock")?.keywords ?? [];
    for (const code of codes) {
      const a = await pieceAnswer(code, locale, has(stockWords) && !has(topic("price")?.keywords ?? []));
      if (a) return a;
    }
    // EN: A real code of the store that is not shown (sold, or still without photo). PT: Código real que não aparece.
    const db = await getDb();
    const [hidden] = await db.select({ code: products.code }).from(products).where(eq(products.code, codes[0]));
    if (hidden)
      return {
        miss: true,
        text: L(
          locale,
          `A peça ${hidden.code} não está visível no site neste momento: pode já ter sido vendida ou ainda estar a ser fotografada. A nossa equipa confirma consigo.`,
          `Piece ${hidden.code} is not shown on the site right now: it may be sold or still being photographed. Our team will check for you.`,
        ),
      };
  }

  // EN: The question whose matched word is the most specific (longest) wins: "m-pesa" beats "M". PT: Ganha a palavra
  //     mais específica (mais longa).
  // EN: Learned questions need all their words; "não sei o que vestir" only when nothing more precise fits.
  // PT: As aprendidas precisam de todas as palavras; "não sei o que vestir" só quando nada mais preciso serve.
  let best: { t: Topic; score: number; words: string[] } | null = null;
  for (const general of [false, true]) {
    for (const x of topics.filter((t) => !!t.general === general)) {
      const words = x.keywords.filter((w) => matches(n, w));
      if (x.all && words.length < x.keywords.length) continue;
      const best1 = x.all ? words.reduce((a, w) => a + norm(w).length, 0) : Math.max(0, ...words.map((w) => norm(w).length));
      // EN: On a tie a situation wins ("gala": advice and pieces, not the list of collections). PT: Num empate ganha a situação.
      const score = best1 && (x.search !== undefined || x.ask) ? best1 + 0.5 : best1;
      if (score && (!best || score > best.score)) best = { t: x, score, words: x.keywords.filter((w) => matches(n, w, true)) };
    }
    if (best) break;
  }

  // EN: Pieces asked for ("vestido longo preto tamanho M", "Alexandra"). PT: Peças pedidas.
  const q = await readShopQuery(text, locale);
  // EN: The exact name of a category ("Roupa de festa", a menu button) opens it, not the situation "festa".
  // PT: O nome exacto de uma categoria (botão do menu) abre-a, não a situação "festa".
  const categoryName = !!q.place && [q.place.name.pt, q.place.name.en].some((x) => norm(x).trim() === norm(text).trim());
  if (best && !categoryName && (best.t.search !== undefined || best.t.ask) && (best.words.length || best.t.all)) return situationAnswer(best.t, text, q, locale);
  // EN: A service question wins only with an exact, strong word ("prova de noiva"; not "macacoes" ≈ "marcacoes").
  // PT: Uma pergunta de serviço só ganha com uma palavra exacta e forte.
  const service = best && !ABOUT_PIECES.has(best.t.id) && best.t.kind !== "price" && best.t.kind !== "stock" && best.words.some((w) => !WEAK.has(norm(w).trim()));
  if (!service && q.names.length) {
    const named = await namedPieces(q, locale);
    if (named) return { text: named.text, cards: named.cards, action: named.more ?? undefined };
    if (q.proper.length)
      return {
        miss: true,
        text: L(
          locale,
          `Não encontro nenhuma peça «${q.written[q.proper[0]] ?? q.proper[0]}» disponível no site neste momento: pode já ter sido vendida ou ainda não estar no site. Diga-me a referência (por exemplo 44249), ou descreva a peça (tipo, cor, tamanho), e procuro. A nossa equipa também pode confirmar na loja.`,
          `I can't find any "${q.written[q.proper[0]] ?? q.proper[0]}" piece on the site right now: it may be sold or not on the site yet. Tell me the reference (e.g. 44249), or describe the piece (type, colour, size), and I'll look. Our team can also check in store.`,
        ),
      };
  }
  // EN: Continuing the pieces of the conversation: "e em preto?", "tamanho M", "até 15 000" (or any answer to the
  //     question just asked). PT: Continuar as peças da conversa: "e em preto?", "tamanho M", "até 15 000".
  const refines = q.colors.length > 0 || q.letters.length > 0 || q.numbers.length > 0 || q.priceMax !== undefined || q.priceMin !== undefined || !!q.detail;
  if (!service && ctx?.search && !q.types.length && !q.place && (refines || ctx.options)) {
    const joined = `${ctx.search} ${text}`;
    if (isShopQuery(await readShopQuery(joined, locale))) return piecesFor(joined, locale);
  }
  if (!service && isShopQuery(q)) return piecesFor(text, locale);
  if (best) return topicAnswer(best.t, text, locale);

  if (has(HELLO))
    return {
      text: L(
        locale,
        "Olá! Em que posso ajudar? Pode escrever o que procura (por exemplo «vestido longo azul tamanho M») ou escolher abaixo.",
        "Hello! How can I help? Write what you are looking for (e.g. \"long blue dress size M\") or choose below.",
      ),
      chips: menuChips(locale),
    };

  // EN: Not understood: suggest how to ask; the team is offered after a few. PT: Não percebido: sugerir como perguntar.
  return {
    miss: true,
    text: L(
      locale,
      "Não tenho a certeza de ter percebido. Pode escrever de outra forma (por exemplo «vestido de festa vermelho tamanho M», «horário» ou «reservas») ou escolher no menu. Se preferir, uma pessoa da equipa responde.",
      "I'm not sure I understood. Try other words (e.g. \"red party dress size M\", \"opening hours\" or \"reservations\") or choose from the menu. If you prefer, a person from the team will answer.",
    ),
    chips: menuChips(locale),
  };
}

/** EN: Is the team working now (Maputo time)? PT: A equipa está a trabalhar agora (hora de Maputo)? */
export function teamOnline(s: AssistantSettings, now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Maputo", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const day = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hm = `${parts.find((p) => p.type === "hour")?.value}:${parts.find((p) => p.type === "minute")?.value}`;
  const range = day === "Sun" ? "" : day === "Sat" ? s.teamSat : s.teamWeek;
  const m = range.match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
  if (!m) return false;
  const pad = (x: string) => x.padStart(5, "0");
  return hm >= pad(m[1]) && hm < pad(m[2]);
}
