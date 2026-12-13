import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StaffLogin } from "@/components/admin/StaffLogin";
import { Icon } from "@/components/ui/Icon";
import { focusPosition } from "@/data/authScreens";
import { getDictionary } from "@/i18n";
import { authPhotos } from "@/server/authScreens";
import { currentStaff } from "@/server/staff/access";
import { needsFirstAdmin } from "@/server/staff/auth";
import styles from "./entrar.module.css";

export const metadata: Metadata = { title: "Entrar" };

// EN: Greeting and date in Maputo time. PT: Saudação e data na hora de Maputo.
function today() {
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("pt-PT", { timeZone: "Africa/Maputo", hour: "numeric", hourCycle: "h23" }).format(now));
  const greeting = hour < 5 ? "Boa noite" : hour < 12 ? "Bom dia" : hour < 19 ? "Boa tarde" : "Boa noite";
  const date = new Intl.DateTimeFormat("pt-PT", { timeZone: "Africa/Maputo", weekday: "long", day: "numeric", month: "long" }).format(now);
  return { greeting, date };
}

/**
 * EN: "Gestão · 0 Entrar": the single sign-in for the whole team (shop, management and drivers). The team's photo
 *     (Gestão → Conteúdo do site → Ecrãs de entrada) with a greeting for the time of day in Maputo; under the form, how
 *     each role signs in. Drivers use it on the phone: there the photo is a short band. No public sign-up.
 *     ?ver=1 shows the screen to a signed-in member (preview from Gestão).
 * PT: O login único de toda a equipa (loja, gestão e entregadores). A foto da equipa (Gestão → Conteúdo do site → Ecrãs
 *     de entrada) com a saudação da hora em Maputo; por baixo do formulário, como entra cada função. Os entregadores
 *     usam-no no telemóvel: aí a foto é uma faixa curta. Sem registo público. ?ver=1 mostra o ecrã a quem já entrou.
 */
export default async function StaffSignInPage({ searchParams }: { searchParams: Promise<{ primeiro?: string; ver?: string }> }) {
  const [firstSetup, staff, photos] = await Promise.all([needsFirstAdmin(), currentStaff(), authPhotos()]);
  const { primeiro, ver } = await searchParams;
  const preview = !!ver && !!staff;
  if (staff && staff.status !== "temp_password" && !preview) redirect(staff.roleKey === "entregador" ? "/gestao/entregador" : "/gestao");
  const photo = photos.staff;
  const { greeting, date } = today();

  return (
    <main className={styles.page}>
      <div className={styles.photo}>
        <Image src={photo.url} alt="Interior da loja Eterna no Glória Mall" fill priority sizes="(max-width: 899px) 100vw, 55vw" className={styles.img} style={{ objectPosition: focusPosition(photo.focus) }} />
        <span className={styles.scrim} aria-hidden="true" />
        <div className={styles.photoText}>
          <span className={styles.greeting}>{greeting}</span>
          <span className={styles.date}>{date}</span>
          <span className={styles.place}>{getDictionary("pt").nav.storesLine}</span>
        </div>
      </div>
      <div className={styles.side}>
        <div className={styles.head}>
          <Image src="/images/brand/eterna-logo.svg" alt="Eterna" width={120} height={28} unoptimized className={styles.logo} />
          <span className="eyebrow">Equipa Eterna · acesso interno</span>
        </div>
        <h1 className={styles.title}>
          Entrar na <em>gestão</em>
        </h1>
        {preview && <div className={styles.preview}>Pré-visualização: já tem sessão iniciada, por isso o formulário não entra.</div>}
        {firstSetup && (
          <div className="notice-box" style={{ padding: "12px 14px", borderRadius: 6, background: "var(--warning-soft)", color: "var(--warning)", fontSize: 13, lineHeight: "20px" }}>
            A gestão ainda não tem Superadministrador.{" "}
            <Link href="/gestao/primeiro-acesso" style={{ textDecoration: "underline" }}>
              Criar a conta de Superadministrador
            </Link>
          </div>
        )}
        <StaffLogin firstAccess={!!staff && staff.status === "temp_password" && !!primeiro} />
        {/* EN: How each role signs in. PT: Como entra cada função. */}
        <ul className={styles.roles}>
          <li>
            <Icon name="store" size={18} />
            <span>
              <b>Loja e gestão</b>
              Nome de utilizador ou e-mail que a gestão lhe deu.
            </span>
          </li>
          <li>
            <Icon name="truck" size={18} />
            <span>
              <b>Entregadores</b>
              O seu número de WhatsApp e a palavra-passe que criou no convite.
            </span>
          </li>
        </ul>
      </div>
    </main>
  );
}
