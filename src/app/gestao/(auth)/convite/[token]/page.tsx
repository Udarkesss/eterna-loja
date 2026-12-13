import type { Metadata } from "next";
import Image from "next/image";
import { InviteFlow } from "@/components/delivery/InviteFlow";
import s from "@/components/delivery/driver.module.css";
import { focusPosition } from "@/data/authScreens";
import { invitationView } from "@/server/admin/drivers";
import { authPhotos } from "@/server/authScreens";
import { currentStaff } from "@/server/staff/access";
import { BrandLogo } from "@/components/ui/BrandLogo";

export const metadata: Metadata = { title: "Convite · equipa de entregas" };

// EN: What a member of the team sees at /gestao/convite/exemplo (preview from Gestão). PT: O que a equipa vê na pré-visualização.
const SAMPLE = { name: "Exemplo", inviter: "A gestão", phone: "+258 84 123 4567", vehicle: "Mota", store: "Loja 2 · Glória Mall", commission: 70 };

/**
 * EN: The driver's invitation of design V3-E-Convite and V3-E-Primeiro-Acesso (link sent by WhatsApp, valid 48 hours).
 *     Opened on the phone: the drivers' photo (Gestão → Conteúdo do site → Ecrãs de entrada) heads the page.
 * PT: O convite do entregador do V3 (link enviado por WhatsApp, válido 48 horas). Aberto no telemóvel: a foto dos
 *     entregadores (Gestão → Conteúdo do site → Ecrãs de entrada) abre a página.
 */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const preview = token === "exemplo" && !!(await currentStaff());
  const [view, photos] = await Promise.all([preview ? SAMPLE : invitationView(token), authPhotos()]);
  return (
    <div className={s.page}>
      <header className={s.header}>
        <span />
        <BrandLogo height={20} className={s.brand} />
        <span />
      </header>
      <div className={s.invitePhoto}>
        <Image src={photos.driver.url} alt="" fill priority sizes="560px" style={{ objectFit: "cover", objectPosition: focusPosition(photos.driver.focus) }} />
        <span className={s.invitePhotoText}>Entregas Eterna · Maputo</span>
      </div>
      {view ? (
        <InviteFlow token={token} view={view} preview={preview} />
      ) : (
        <section className={s.section}>
          <p className={s.empty}>Este convite expirou ou já foi usado. Peça um novo à gestão da Eterna.</p>
        </section>
      )}
    </div>
  );
}
