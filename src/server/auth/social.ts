import "server-only";
import { and, eq } from "drizzle-orm";
import type { Locale } from "@/types";
import { audit } from "../audit";
import { getDb } from "../db";
import { customerIdentities, customers } from "../db/schema";
import { AppError } from "../errors";
import { getSetting, setSetting } from "../settings";
import type { StaffContext } from "../staff/access";
import { createSession, currentSubjectId } from "./sessions";

/**
 * EN: "Continuar com Google / Facebook" (OAuth 2.0, authorization-code flow). The developer keys live in Gestão →
 *     Definições, so the owner tests with her own apps now and swaps them for Eterna's at hand-over without touching
 *     code. The secret is only read here, on the server: the back-office sees whether it is set and its last 4
 *     characters, never the value.
 * PT: "Continuar com Google / Facebook" (OAuth 2.0). As chaves de programador ficam em Gestão → Definições: a dona
 *     testa já com as suas aplicações e troca-as pelas da Eterna na entrega, sem mexer no código. O segredo só é lido
 *     aqui, no servidor: a gestão vê se está guardado e os últimos 4 caracteres, nunca o valor.
 */

export type SocialProvider = "google" | "facebook";
export const SOCIAL_PROVIDERS: readonly SocialProvider[] = ["google", "facebook"];

interface ProviderKeys {
  on: boolean;
  id: string;
  secret: string;
}
type SocialKeys = Record<SocialProvider, ProviderKeys>;

const KEY = "auth.social";
const EMPTY: ProviderKeys = { on: false, id: "", secret: "" };
const DEFAULT: SocialKeys = { google: EMPTY, facebook: EMPTY };

async function loadKeys(): Promise<SocialKeys> {
  const v = await getSetting<Partial<SocialKeys>>(KEY, DEFAULT);
  return { google: { ...EMPTY, ...v.google }, facebook: { ...EMPTY, ...v.facebook } };
}

const ready = (k: ProviderKeys) => k.on && !!k.id && !!k.secret;

// ── Back-office / Gestão ──────────────────────────────────────────────

/** EN: What the back-office may see (no secret). PT: O que a gestão pode ver (sem o segredo). */
export interface SocialAdminView {
  provider: SocialProvider;
  on: boolean;
  id: string;
  secretEnd: string | null;
}

export async function loadSocialAdmin(): Promise<SocialAdminView[]> {
  const keys = await loadKeys();
  return SOCIAL_PROVIDERS.map((p) => ({ provider: p, on: keys[p].on, id: keys[p].id, secretEnd: keys[p].secret ? keys[p].secret.slice(-4) : null }));
}

export interface SocialSave {
  provider: SocialProvider;
  on: boolean;
  id: string;
  /** EN: Empty = keep the saved one. PT: Vazio = manter o guardado. */
  secret: string;
  /** EN: Remove the saved keys. PT: Apagar as chaves guardadas. */
  clear?: boolean;
}

export async function saveSocial(staff: StaffContext, input: SocialSave) {
  if (!SOCIAL_PROVIDERS.includes(input.provider)) throw new AppError("VALIDATION_ERROR", "Fornecedor desconhecido.", 400);
  const keys = await loadKeys();
  const name = input.provider === "google" ? "Google" : "Facebook";
  const next: ProviderKeys = input.clear
    ? EMPTY
    : { on: input.on, id: input.id.trim().slice(0, 300), secret: input.secret.trim() ? input.secret.trim().slice(0, 300) : keys[input.provider].secret };
  if (next.on && (!next.id || !next.secret)) {
    throw new AppError("VALIDATION_ERROR", `Para ligar o ${name} preencha o ${input.provider === "google" ? "Client ID" : "App ID"} e o segredo.`, 400);
  }
  await setSetting(KEY, { ...keys, [input.provider]: next }, staff.id);
  const what = input.clear ? "chaves apagadas" : `${next.on ? "ligado" : "desligado"}${input.secret.trim() ? " · segredo trocado" : ""}`;
  await audit({ actor: { type: "staff", id: staff.id, name: staff.name, role: staff.roleName }, action: `Entrar com ${name}`, detail: what });
}

// ── Sign-in flow / Fluxo de entrada ───────────────────────────────────

/** EN: Which buttons work right now. PT: Que botões funcionam agora. */
export async function socialAvailable(provider: SocialProvider): Promise<boolean> {
  return ready((await loadKeys())[provider]);
}

export const callbackPath = (p: SocialProvider) => `/api/v1/auth/customer/oauth/${p}/callback`;

/** EN: Address of the provider's consent screen. PT: Endereço do ecrã de autorização do fornecedor. */
export async function authorizeUrl(provider: SocialProvider, origin: string, state: string, locale: Locale): Promise<string> {
  const k = (await loadKeys())[provider];
  const redirect = origin + callbackPath(provider);
  if (provider === "google") {
    const q = new URLSearchParams({ client_id: k.id, redirect_uri: redirect, response_type: "code", scope: "openid email profile", state, prompt: "select_account", hl: locale });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  const q = new URLSearchParams({ client_id: k.id, redirect_uri: redirect, response_type: "code", scope: "email,public_profile", state });
  return `https://www.facebook.com/v21.0/dialog/oauth?${q}`;
}

interface Profile {
  id: string;
  name: string;
  email: string | null;
}

/** EN: Trades the one-time code for the person's id, name and e-mail. PT: Troca o código pelo id, nome e e-mail. */
export async function fetchProfile(provider: SocialProvider, origin: string, code: string): Promise<Profile> {
  const k = (await loadKeys())[provider];
  if (!ready(k)) throw new AppError("VALIDATION_ERROR", "SOCIAL_OFF", 400);
  const redirect = origin + callbackPath(provider);
  if (provider === "google") {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: k.id, client_secret: k.secret, redirect_uri: redirect, grant_type: "authorization_code" }),
      cache: "no-store",
    });
    const token = (await tokenRes.json()) as { access_token?: string };
    if (!tokenRes.ok || !token.access_token) throw new AppError("UNAUTHORIZED", "SOCIAL_FAILED", 401);
    const meRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${token.access_token}` }, cache: "no-store" });
    const me = (await meRes.json()) as { sub?: string; name?: string; email?: string; email_verified?: boolean };
    if (!meRes.ok || !me.sub) throw new AppError("UNAUTHORIZED", "SOCIAL_FAILED", 401);
    // EN: Only a verified Google e-mail may join an existing account. PT: Só um e-mail verificado liga a uma conta.
    return { id: me.sub, name: me.name || me.email || "Google", email: me.email && me.email_verified ? me.email.toLowerCase() : null };
  }
  const q = new URLSearchParams({ client_id: k.id, client_secret: k.secret, redirect_uri: redirect, code });
  const tokenRes = await fetch(`https://graph.facebook.com/v21.0/oauth/access_token?${q}`, { cache: "no-store" });
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!tokenRes.ok || !token.access_token) throw new AppError("UNAUTHORIZED", "SOCIAL_FAILED", 401);
  const meRes = await fetch(`https://graph.facebook.com/me?${new URLSearchParams({ fields: "id,name,email", access_token: token.access_token })}`, { cache: "no-store" });
  const me = (await meRes.json()) as { id?: string; name?: string; email?: string };
  if (!meRes.ok || !me.id) throw new AppError("UNAUTHORIZED", "SOCIAL_FAILED", 401);
  return { id: me.id, name: me.name || "Facebook", email: me.email ? me.email.toLowerCase() : null };
}

/**
 * EN: One person = one account. Order: the same Google/Facebook already linked → that account; signed in → link to
 *     the current account; same e-mail as an existing account → link to it; otherwise a new account.
 * PT: Uma pessoa = uma conta. Ordem: o mesmo Google/Facebook já ligado → essa conta; com sessão → liga à conta actual;
 *     o mesmo e-mail de uma conta existente → liga a essa; senão, conta nova.
 */
export async function signInWithProfile(provider: SocialProvider, p: Profile, locale: Locale): Promise<void> {
  const db = await getDb();
  const label = p.email ?? p.name;
  const [found] = await db
    .select({ customerId: customerIdentities.customerId })
    .from(customerIdentities)
    .where(and(eq(customerIdentities.provider, provider), eq(customerIdentities.providerUserId, p.id)))
    .limit(1);
  const current = await currentSubjectId("customer");

  let customerId = found?.customerId ?? null;
  if (current && customerId && customerId !== current) throw new AppError("CONFLICT", "SOCIAL_TAKEN", 409);
  if (!customerId && current) customerId = current;
  if (!customerId && p.email) {
    const [byEmail] = await db.select({ id: customers.id }).from(customers).where(eq(customers.email, p.email)).limit(1);
    customerId = byEmail?.id ?? null;
  }
  if (!customerId) {
    const [row] = await db
      .insert(customers)
      .values({ name: p.name.slice(0, 120), email: p.email, emailVerifiedAt: p.email ? new Date() : null, locale })
      .returning({ id: customers.id });
    customerId = row.id;
  }
  if (!found) await db.insert(customerIdentities).values({ customerId, provider, providerUserId: p.id, label }).onConflictDoNothing();
  if (!current) {
    await db.update(customers).set({ lastLoginAt: new Date() }).where(eq(customers.id, customerId));
    await createSession("customer", customerId);
  }
}
