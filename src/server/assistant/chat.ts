import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, gte, isNotNull, lt, notExists, or, sql } from "drizzle-orm";
import type { ChatAction, Topic } from "@/data/assistant";
import { whatsappLink } from "@/data/site";
import type { Locale } from "@/types";
import { getDb } from "../db";
import { chatConversations, chatMessages, customers } from "../db/schema";
import { AppError } from "../errors";
import { setSetting } from "../settings";
import { answer, assistantSettings, greeting, piecesFor, teamOnline } from "./engine";
import { browse, cardsFor } from "./shop";
import { sendWhatsapp, whatsappConfigured, whatsappSentThisMonth } from "./whatsapp";

/**
 * EN: Conversations of the assistant: the site chat (a secret token kept in the browser), WhatsApp (by number), the
 *     hand-off to the team and the team's replies (Gestão → Assistente · "Para a equipa").
 * PT: Conversas do assistente: o chat do site (um token secreto guardado no browser), o WhatsApp (pelo número), a
 *     passagem à equipa e as respostas da equipa (Gestão → Assistente · "Para a equipa").
 */

type Conversation = typeof chatConversations.$inferSelect;
export interface ChatMessageDTO {
  id: string;
  from: "customer" | "bot" | "team";
  text: string;
  action: ChatAction | null;
  at: string;
}

const dto = (m: typeof chatMessages.$inferSelect): ChatMessageDTO => ({ id: m.id, from: m.sender, text: m.text, action: m.action ?? null, at: m.createdAt.toISOString() });

async function push(conversationId: string, sender: ChatMessageDTO["from"], text: string, action: ChatMessageDTO["action"] = null, staffUserId: string | null = null) {
  const db = await getDb();
  const [m] = await db.insert(chatMessages).values({ conversationId, sender, text, action, staffUserId }).returning();
  await db.update(chatConversations).set({ lastMessageAt: new Date() }).where(eq(chatConversations.id, conversationId));
  return m;
}

async function byToken(token: string) {
  const db = await getDb();
  const [c] = await db.select().from(chatConversations).where(and(eq(chatConversations.token, token), eq(chatConversations.channel, "site")));
  return c ?? null;
}

/**
 * EN: "Apagar mensagens depois de X dias" (Gestão → Assistente): deletes each message older than X days by its own
 *     time, then the conversations left empty (with the name or phone). At most once an hour per server, on the way.
 * PT: Apaga cada mensagem com mais de X dias pela sua hora, e depois as conversas que ficaram vazias (com o nome ou
 *     o telefone). No máximo uma vez por hora em cada servidor, de passagem.
 */
let lastForget = 0;
export async function forgetOldMessages(now = false) {
  if (!now && Date.now() - lastForget < 60 * 60 * 1000) return;
  lastForget = Date.now();
  const s = await assistantSettings();
  if (!s.forget) return;
  const cutoff = new Date(Date.now() - (s.forgetDays ?? 30) * 24 * 60 * 60 * 1000);
  const db = await getDb();
  await db.delete(chatMessages).where(lt(chatMessages.createdAt, cutoff));
  await db
    .delete(chatConversations)
    .where(
      and(
        lt(chatConversations.lastMessageAt, cutoff),
        notExists(db.select({ id: chatMessages.id }).from(chatMessages).where(eq(chatMessages.conversationId, chatConversations.id))),
      ),
    );
}

/** EN: Memory of the last assistant answer (pieces, answer buttons). PT: Memória da última resposta do assistente. */
async function lastContext(conversationId: string) {
  const db = await getDb();
  const [m] = await db
    .select({ action: chatMessages.action })
    .from(chatMessages)
    .where(and(eq(chatMessages.conversationId, conversationId), eq(chatMessages.sender, "bot")))
    .orderBy(desc(chatMessages.createdAt))
    .limit(1);
  return m?.action?.ctx ?? null;
}

/** EN: What is kept with an answer: button, pieces, quick replies, memory. PT: O que fica com uma resposta. */
const extraOf = (a: Awaited<ReturnType<typeof answer>>): ChatAction | null =>
  a.action || a.cards?.length || a.chips?.length || a.ctx
    ? { label: a.action?.label ?? "", href: a.action?.href ?? "", ...(a.cards?.length ? { cards: a.cards } : {}), ...(a.chips?.length ? { chips: a.chips } : {}), ...(a.ctx ? { ctx: a.ctx } : {}) }
    : null;

/** EN: Too many messages in a minute (abuse). PT: Mensagens a mais num minuto (abuso). */
async function flooding(conversationId: string) {
  const db = await getDb();
  const [r] = await db
    .select({ n: count() })
    .from(chatMessages)
    .where(and(eq(chatMessages.conversationId, conversationId), eq(chatMessages.sender, "customer"), gt(chatMessages.createdAt, new Date(Date.now() - 60_000))));
  return r.n >= 12;
}

/** EN: What the chat window shows after a message. PT: O que a janela mostra depois de uma mensagem. */
export interface SiteReply {
  token: string;
  messages: ChatMessageDTO[];
  human: boolean;
  unsure: boolean;
  withTeam: boolean;
}

/**
 * EN: A message written in the site chat. The first one opens the conversation (greeting + token). While the
 *     conversation is with the team, the assistant stays quiet and the message waits for a person.
 * PT: Uma mensagem no chat do site. A primeira abre a conversa (saudação + token). Enquanto está com a equipa, o
 *     assistente fica calado e a mensagem espera por uma pessoa.
 */
export async function siteMessage(token: string | null, text: string, locale: Locale, customerId: string | null): Promise<SiteReply> {
  const s = await assistantSettings();
  if (!s.site) throw new AppError("FORBIDDEN", "Assistant off", 403);
  const db = await getDb();
  let c = token ? await byToken(token) : null;
  const fresh: ChatMessageDTO[] = [];
  if (!c) {
  await forgetOldMessages();
    [c] = await db
      .insert(chatConversations)
      .values({ channel: "site", token: randomBytes(24).toString("base64url"), locale, customerId })
      .returning();
    // EN: The window already shows the greeting; it is kept for the team's history. PT: A janela já mostra a saudação.
    await push(c.id, "bot", greeting(locale));
  }
  if (await flooding(c.id)) throw new AppError("LOCKED", "Too many messages", 429);
  fresh.push(dto(await push(c.id, "customer", text)));
  // EN: With the team (waiting, or a person answered in the last 24 hours): the message goes to a person.
  // PT: Com a equipa (à espera, ou uma pessoa respondeu nas últimas 24 horas): a mensagem vai para uma pessoa.
  if (c.needsTeam || (c.teamRepliedAt && Date.now() - c.teamRepliedAt.getTime() < 24 * 3600_000)) {
    if (!c.needsTeam) await db.update(chatConversations).set({ needsTeam: true }).where(eq(chatConversations.id, c.id));
    return { token: c.token, messages: fresh, human: true, unsure: false, withTeam: true };
  }
  const a = await answer(text, locale, "site", s, await lastContext(c.id));
  const misses = a.miss ? c.misses + 1 : 0;
  fresh.push(dto(await push(c.id, "bot", a.text, extraOf(a))));
  // EN: The assistant never leaves the customer alone (owner 2026-12-12): after a few questions it did not understand
  //     it offers the team (WhatsApp or a message here), but the conversation only goes to a person when she chooses.
  // PT: O assistente nunca deixa a cliente sozinha (dona 12-12-2026): depois de algumas perguntas que não percebeu
  //     oferece a equipa, mas a conversa só passa a uma pessoa quando ela escolhe.
  const offer = misses >= s.handoffAfter;
  await db.update(chatConversations).set({ misses }).where(eq(chatConversations.id, c.id));
  return { token: c.token, messages: fresh, human: !!a.human || offer, unsure: !!a.miss && !offer, withTeam: false };
}

/**
 * EN: "Falar com uma pessoa": leave the message here (the team answers in this window) or continue on WhatsApp (the
 *     conversation goes as the first message, so nothing is repeated).
 * PT: "Falar com uma pessoa": deixar mensagem aqui (a equipa responde nesta janela) ou continuar no WhatsApp (a conversa
 *     vai como primeira mensagem, para não repetir nada).
 */
/**
 * EN: "Falar com uma pessoa" (site or WhatsApp) is for signed-in customers only (owner 2026-12-12): a visitor is asked
 *     to sign in or create an account; the team sees the account's name.
 * PT: "Falar com uma pessoa" (site ou WhatsApp) só para clientes com sessão (dona 12-12-2026): a visitante é
 *     convidada a entrar ou criar conta; a equipa vê o nome da conta.
 */
export async function siteHandoff(
  token: string,
  mode: "here" | "whatsapp",
  customer: { id: string; name: string } | null,
): Promise<{ messages: ChatMessageDTO[]; whatsappUrl?: string; signIn?: boolean }> {
  const s = await assistantSettings();
  const c = await byToken(token);
  if (!c) throw new AppError("NOT_FOUND", "Conversation not found", 404);
  if (!customer) return { messages: [], signIn: true };
  const db = await getDb();
  const pt = c.locale === "pt";
  if (mode === "whatsapp") {
    const rows = await db.select().from(chatMessages).where(eq(chatMessages.conversationId, c.id)).orderBy(asc(chatMessages.createdAt));
    const asked = rows.filter((m) => m.sender === "customer").map((m) => `• ${m.text}`).slice(-5);
    const text = [pt ? "Olá, vim do chat do site da Eterna." : "Hello, I come from the Eterna website chat.", ...asked].join("\n");
    await db.update(chatConversations).set({ handedOff: true, customerId: customer.id, name: customer.name }).where(eq(chatConversations.id, c.id));
    return { messages: [], whatsappUrl: whatsappLink(text) };
  }
  await db.update(chatConversations).set({ needsTeam: true, handedOff: true, name: customer.name, customerId: customer.id }).where(eq(chatConversations.id, c.id));
  const online = teamOnline(s);
  const text = online
    ? pt
      ? "Passámos a conversa à equipa. Pode continuar a escrever aqui: a resposta aparece nesta janela."
      : "We've passed the conversation to the team. You can keep writing here: the answer will appear in this window."
    : s.offHours;
  return { messages: [dto(await push(c.id, "bot", text))] };
}

/** EN: Messages after a moment (the window asks every few seconds while open). PT: Mensagens depois de um momento. */
export async function siteMessagesSince(token: string, since: string | null) {
  const c = await byToken(token);
  if (!c) throw new AppError("NOT_FOUND", "Conversation not found", 404);
  const db = await getDb();
  const after = since ? new Date(since) : new Date(0);
  const rows = await db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.conversationId, c.id), gt(chatMessages.createdAt, Number.isNaN(after.getTime()) ? new Date(0) : after)))
    .orderBy(asc(chatMessages.createdAt))
    .limit(200);
  const withTeam = c.needsTeam || (!!c.teamRepliedAt && Date.now() - c.teamRepliedAt.getTime() < 24 * 3600_000);
  return { messages: rows.map(dto), human: c.needsTeam, withTeam };
}

// ── WhatsApp ──────────────────────────────────────────────────────────

/**
 * EN: A WhatsApp message received (Meta webhook). The assistant answers unless it is off, the conversation is with the
 *     team, or the team answered in the last 24 hours ("fica calado 24 horas").
 * PT: Uma mensagem de WhatsApp recebida. O assistente responde, a não ser que esteja desligado, a conversa esteja com
 *     a equipa ou a equipa tenha respondido nas últimas 24 horas.
 */
export async function whatsappIncoming(phone: string, name: string | null, text: string) {
  await forgetOldMessages();
  const s = await assistantSettings();
  const db = await getDb();
  const token = `wa:${phone}`;
  let [c] = await db.select().from(chatConversations).where(eq(chatConversations.token, token));
  if (!c) [c] = await db.insert(chatConversations).values({ channel: "whatsapp", token, phone, name, locale: "pt" }).returning();
  await push(c.id, "customer", text.slice(0, 2000));
  if (!s.whatsapp) return;
  const silent = c.needsTeam || (s.waSilence && c.teamRepliedAt && Date.now() - c.teamRepliedAt.getTime() < 24 * 3600_000);
  if (silent) return;
  const a = await answer(text, "pt", "whatsapp", s, await lastContext(c.id));
  const misses = a.miss ? c.misses + 1 : 0;
  const pass = !!a.human;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  // EN: On WhatsApp the pieces go as lines with their link, the quick replies as a list. PT: Peças como linhas com ligação.
  let reply = [
    a.text,
    ...(a.cards ?? []).map((p) => `• ${p.title} · ${p.price}: ${site}${p.href}`),
    a.action ? `${a.action.label}: ${site}${a.action.href}` : "",
    a.chips?.length ? a.chips.map((x) => `– ${x}`).join("\n") : "",
  ]
    .filter(Boolean)
    .join("\n");
  if (a.human) reply = `${reply.replace(/ Como prefere continuar\?$/, "")} ${teamOnline(s) ? "Uma pessoa responde já a seguir." : s.offHours}`;
  else if (misses >= s.handoffAfter) reply = `${reply}\nSe preferir, escreva «pessoa» e uma pessoa da equipa responde.`;
  await push(c.id, "bot", reply, a.ctx ? { label: "", href: "", ctx: a.ctx } : null);
  await db.update(chatConversations).set({ misses, ...(pass ? { needsTeam: true, handedOff: true } : {}) }).where(eq(chatConversations.id, c.id));
  await sendWhatsapp(phone, reply);
}

/** EN: The team answered from the WhatsApp Business app (coexistence echo). PT: A equipa respondeu pela app. */
export async function whatsappTeamEcho(phone: string, text: string) {
  const db = await getDb();
  const [c] = await db.select().from(chatConversations).where(eq(chatConversations.token, `wa:${phone}`));
  if (!c) return;
  await push(c.id, "team", text.slice(0, 2000));
  await db.update(chatConversations).set({ needsTeam: false, teamRepliedAt: new Date() }).where(eq(chatConversations.id, c.id));
}

// ── Back-office / Gestão ──────────────────────────────────────────────

/** EN: Conversations waiting for the team. PT: Conversas à espera da equipa. */
export const inbox = () => conversations(true);

/**
 * EN: Conversations for Gestão → Assistente: waiting for the team (the side panel), or all the recent ones ("Todas as
 *     conversas", owner 2026-12-12). PT: Conversas à espera da equipa (painel lateral) ou todas as recentes.
 */
export async function conversations(waiting: boolean) {
  await forgetOldMessages();
  const db = await getDb();
  // EN: Site conversations reach the team only from signed-in customers (owner 2026-12-12); WhatsApp always.
  // PT: As conversas do site só chegam à equipa de clientes com sessão (dona 12-12-2026); o WhatsApp sempre.
  const known = or(eq(chatConversations.channel, "whatsapp"), isNotNull(chatConversations.customerId));
  const rows = waiting
    ? await db.select().from(chatConversations).where(and(eq(chatConversations.needsTeam, true), known)).orderBy(desc(chatConversations.lastMessageAt)).limit(50)
    : await db.select().from(chatConversations).where(known).orderBy(desc(chatConversations.lastMessageAt)).limit(80);
  const out = [];
  for (const c of rows) {
    const msgs = await db.select().from(chatMessages).where(eq(chatMessages.conversationId, c.id)).orderBy(desc(chatMessages.createdAt)).limit(30);
    const [account] = c.customerId ? await db.select({ name: customers.name }).from(customers).where(eq(customers.id, c.customerId)) : [];
    const name = account?.name || c.name;
    const lastCustomer = msgs.find((m) => m.sender === "customer");
    const askedHuman = lastCustomer && /pessoa|humano|alguem|alguém|person|human|someone/i.test(lastCustomer.text);
    out.push({
      id: c.id,
      channel: c.channel,
      who: name || (c.channel === "whatsapp" && c.phone ? `+${c.phone.slice(0, 3)} ${c.phone.slice(3, 5)} ••• ${c.phone.slice(-2)}` : "Visitante do site, sem nome"),
      registered: !!account,
      customerId: c.customerId,
      phone: c.phone,
      at: c.lastMessageAt.toISOString(),
      waiting: c.needsTeam,
      last: askedHuman ? "Pediu para falar com uma pessoa" : lastCustomer ? `“${lastCustomer.text.slice(0, 140)}”` : "",
      messages: msgs.reverse().map(dto),
    });
  }
  return out;
}

/** EN: Pieces the team suggests, seen before sending. PT: Peças que a equipa sugere, vistas antes de enviar. */
export async function previewPieces(search: string, locale: "pt" | "en" = "pt") {
  return browse(search, locale);
}

/**
 * EN: A team reply. With `search` the reply carries pieces like the assistant's; with `learn` the question and the
 *     reply become a new question of the assistant (owner 2026-12-12: "a inteligência cresce com as respostas").
 * PT: Uma resposta da equipa. Com `search` leva peças como as do assistente; com `learn` a pergunta e a resposta
 *     passam a ser uma pergunta nova do assistente (dona 12-12-2026).
 */
export async function teamReply(
  conversationId: string,
  text: string,
  staffUserId: string,
  opts: { search?: string; slugs?: string[]; learn?: { name: string; keywords: string[] } } = {},
): Promise<{ whatsappUrl?: string; sent: boolean; learned: Topic | null }> {
  const db = await getDb();
  const [c] = await db.select().from(chatConversations).where(eq(chatConversations.id, conversationId));
  if (!c) throw new AppError("NOT_FOUND", "Conversa não encontrada.", 404);
  const search = opts.search?.trim().slice(0, 120) || "";
  const locale = c.locale === "en" ? "en" : "pt";
  // EN: Pieces the team ticked, else the first ones of the description. PT: As peças marcadas, senão as primeiras.
  const chosen = opts.slugs?.length ? await cardsFor(opts.slugs, locale) : [];
  const pieces = chosen.length ? { cards: chosen, action: null } : search ? await piecesFor(search, locale) : null;
  await push(
    c.id,
    "team",
    text,
    pieces?.cards?.length ? { label: pieces.action?.label ?? "", href: pieces.action?.href ?? "", cards: pieces.cards, ...(search ? { ctx: { search } } : {}) } : null,
    staffUserId,
  );
  let learned: Topic | null = null;
  const keywords = (opts.learn?.keywords ?? []).map((k) => k.trim().slice(0, 40)).filter(Boolean).slice(0, 6);
  if (opts.learn && keywords.length) {
    const s = await assistantSettings();
    const topic: Topic = {
      id: `aprendida-${Date.now().toString(36)}`,
      name: opts.learn.name.trim().slice(0, 80) || keywords.join(" · "),
      keywords,
      kind: "custom",
      text: text.slice(0, 800),
      site: true,
      whatsapp: true,
      on: true,
      all: true,
      learned: new Date().toISOString().slice(0, 10),
      ...(search ? { search } : {}),
    };
    await setSetting("assistant", { ...s, topics: [...s.topics, topic].slice(-200) }, staffUserId);
    learned = topic;
  }
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const waText = pieces?.cards?.length ? [text, ...pieces.cards.map((p) => `• ${p.title} · ${p.price}: ${site}${p.href}`)].join("\n") : text;
  await db.update(chatConversations).set({ needsTeam: false, teamRepliedAt: new Date(), misses: 0 }).where(eq(chatConversations.id, c.id));
  if (c.channel === "whatsapp" && c.phone) {
    // EN: Through the API when connected; otherwise the WhatsApp app opens with the text. PT: Pela API ou pela app.
    if (whatsappConfigured()) return { sent: await sendWhatsapp(c.phone, waText), learned };
    return { sent: false, whatsappUrl: whatsappLink(waText, c.phone), learned };
  }
  return { sent: true, learned };
}

/** EN: "Fechar" a conversation without answering here (answered by phone, etc.). PT: Fechar sem responder aqui. */
export async function closeConversation(conversationId: string) {
  const db = await getDb();
  await db.update(chatConversations).set({ needsTeam: false }).where(eq(chatConversations.id, conversationId));
}

export async function assistantStats() {
  const db = await getDb();
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const [r] = await db
    .select({
      total: count(),
      site: sql<number>`count(*) filter (where ${chatConversations.channel} = 'site')`,
      whatsapp: sql<number>`count(*) filter (where ${chatConversations.channel} = 'whatsapp')`,
      handed: sql<number>`count(*) filter (where ${chatConversations.handedOff})`,
    })
    .from(chatConversations)
    .where(gte(chatConversations.createdAt, start));
  const [p] = await db.select({ n: count() }).from(chatConversations).where(eq(chatConversations.needsTeam, true));
  const total = Number(r.total);
  return {
    total,
    site: Number(r.site),
    whatsapp: Number(r.whatsapp),
    handed: Number(r.handed),
    pending: Number(p.n),
    resolvedPct: total ? Math.round(((total - Number(r.handed)) / total) * 100) : 0,
    waSent: await whatsappSentThisMonth(),
  };
}

export const pendingCount = async () => {
  const db = await getDb();
  const [p] = await db.select({ n: count() }).from(chatConversations).where(eq(chatConversations.needsTeam, true));
  return Number(p.n);
};

export type { Conversation };
