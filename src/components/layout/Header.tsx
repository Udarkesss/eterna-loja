import { activeCollection, activeCollections } from "@/server/catalog";
import { getPageSections } from "@/server/content";
import Image from "next/image";
import { getDictionary } from "@/i18n";
import type { Locale } from "@/types";
import { HeaderActions } from "./HeaderActions";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { MobileMenu } from "./MobileMenu";
import { HomeLogoLink, NavLinks } from "./NavLinks";
import styles from "./Header.module.css";
import { contactsView } from "@/server/contacts";

/**
 * EN: Store header of design V3. Computer: two rows — PT/EN · logo · icons (search, account, favourites, bag), then the
 *     menu. Phone (< 768 px): menu button · logo · search and bag; the menu opens as a drawer (MobileMenu).
 * PT: Cabeçalho da loja do design V3. Computador: duas linhas — PT/EN · logótipo · ícones, e depois o menu.
 *     Telemóvel (< 768 px): botão do menu · logótipo · pesquisa e saco; o menu abre em gaveta.
 */
export async function Header({ locale }: { locale: Locale }) {
  // EN: The first menu item is the active collection (Gestão → Colecções). PT: O primeiro item é a colecção activa.
  const [active, all, sections, contacts] = await Promise.all([activeCollection(locale), activeCollections(locale), getPageSections("home", locale), contactsView("contacts")]);
  const isMain = (t?: string) => !t || t === "seasonal";
  const collection = active && isMain(active.details?.collectionType) ? active.name : undefined;
  // EN: Active Natal & Réveillon and Saldos, in the home page's order. PT: Natal & Réveillon e Saldos activos, pela ordem do Início.
  const extras = all
    .filter((c) => c.details?.collectionType === "festive" || c.details?.collectionType === "sale")
    .map((c) => ({ href: c.details?.collectionType === "sale" ? "#saldos" : "#natal-reveillon", label: c.name }));
  // EN: No seasonal one active: the home page falls back to the content's collection. PT: Sem sazonal activa, o Início usa a do conteúdo.
  const hasCollection = !active || isMain(active.details?.collectionType);
  const order = sections.map((x) => x.key);
  const dict = getDictionary(locale);

  return (
    <header className={styles.header}>
      <div className={`page-x ${styles.top}`}>
        <div className={styles.start}>
          <span className={styles.desktop}>
            <LanguageSwitcher />
          </span>
          <span className={styles.phone}>
            <MobileMenu collection={collection} order={order} extras={extras} hasCollection={hasCollection} email={contacts.emails[0]?.value} phone={contacts.phones[0]?.value} />
          </span>
        </div>
        <HomeLogoLink className={styles.brand} label={dict.nav.home}>
          <Image src="/images/brand/eterna-logo.svg" alt="Eterna" width={148} height={34} priority unoptimized className={styles.logo} />
        </HomeLogoLink>
        <HeaderActions />
      </div>
      <nav aria-label={dict.nav.main} className={styles.nav}>
        <ul className={`page-x ${styles.navList}`}>
          <NavLinks linkClassName={styles.navLink} collectionClassName={styles.collection} collection={collection} order={order} extras={extras} hasCollection={hasCollection} />
        </ul>
      </nav>
    </header>
  );
}
