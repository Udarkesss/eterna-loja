import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { redirect } from "next/navigation";
import { AuthPanel } from "@/components/account/AuthPanel";
import { Icon } from "@/components/ui/Icon";
import { RichText } from "@/components/ui/RichText";
import { focusPosition } from "@/data/authScreens";
import { getDictionary } from "@/i18n";
import { resolveLocale } from "@/i18n/params";
import { currentCustomer } from "@/server/accounts";
import { authPhotos } from "@/server/authScreens";
import styles from "./sign-in.module.css";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string; tab?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).account.tabs.login, robots: { index: false } };
}

const PERK_ICONS = ["heart", "bag", "calendar", "gem"] as const;

/**
 * EN: "Conta · Entrar ou criar conta" for clients: the photo (Gestão → Conteúdo do site → Ecrãs de entrada) with what
 *     an account gives, and the form. On phones the photo becomes a band above the form and the perks follow it.
 * PT: «Conta · Entrar ou criar conta» para as clientes: a foto (Gestão → Conteúdo do site → Ecrãs de entrada) com o que
 *     a conta dá, e o formulário. No telemóvel a foto fica numa faixa por cima e as vantagens vêm depois do formulário.
 */
export default async function SignInPage({ params, searchParams }: Props) {
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const a = dict.account;
  const { next, tab } = await searchParams;
  // EN: Only local paths, never another site. PT: Só caminhos locais, nunca outro site.
  const target = next && /^\/(pt|en)(\/|$)/.test(next) ? next : `/${locale}/account`;
  if (await currentCustomer()) redirect(target);
  const photo = (await authPhotos()).customer;

  const perks = (
    <ul className={styles.perks}>
      {a.perks.map((p, i) => (
        <li key={p} style={{ "--i": i } as CSSProperties}>
          <Icon name={PERK_ICONS[i] ?? "check"} size={16} />
          {p}
        </li>
      ))}
    </ul>
  );

  return (
    <main id="main" className={styles.page}>
      <div className={styles.photo}>
        <Image src={photo.url} alt={a.imageAlt} fill priority sizes="(max-width: 899px) 100vw, 50vw" className={styles.img} style={{ objectPosition: focusPosition(photo.focus) }} />
        <span className={styles.scrim} aria-hidden="true" />
        <div className={styles.photoText}>
          <span className={styles.badge}>{a.imageBadge}</span>
          <span className={styles.perksTitle}>{a.perksTitle}</span>
          {perks}
        </div>
      </div>
      <div className={styles.side}>
        <Link href={`/${locale}`} className={styles.logo} aria-label={dict.nav.home}>
          <Image src="/images/brand/eterna-logo.svg" alt="Eterna" width={148} height={34} unoptimized />
        </Link>
        <div className={styles.head}>
          <span className="eyebrow">{a.eyebrow}</span>
          <h1 className={styles.title}>
            <RichText text={a.welcome} />
          </h1>
        </div>
        {/* EN: ?tab=register opens "Criar conta" (from the chat). PT: ?tab=register abre "Criar conta" (do chat). */}
        <AuthPanel next={target} initialTab={tab === "register" ? "register" : "login"} />
        <div className={styles.perksPhone}>
          <span className={styles.perksTitle}>{a.perksTitle}</span>
          {perks}
        </div>
      </div>
    </main>
  );
}
