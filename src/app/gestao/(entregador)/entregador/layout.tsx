import Link from "next/link";
import type { ReactNode } from "react";
import s from "@/components/delivery/driver.module.css";
import { Icon } from "@/components/ui/Icon";
import { signOutStaff } from "@/app/gestao/actions/auth";
import { SessionWatch } from "@/components/admin/SessionWatch";
import { requireStaffPage } from "@/server/staff/access";
import { BrandLogo } from "@/components/ui/BrandLogo";

export const metadata = { title: "As minhas entregas" };

/**
 * EN: Frame of the driver app: phone-sized, profile on the left, logo in the middle, sign-out on the right (design "Entregador").
 * PT: Moldura da app do entregador: tamanho de telemóvel, perfil à esquerda, logótipo ao centro, sair à direita.
 */
export default async function DriverLayout({ children }: { children: ReactNode }) {
  // EN: The rest of the team may open it as a preview (Entregas → ver a app). PT: O resto da equipa pode abri-la para pré-visualizar.
  const me = await requireStaffPage(undefined, { allowDriver: true });
  return (
    <div className={s.page}>
      <SessionWatch id={me.id} />
      <header className={s.header}>
        <Link href="/gestao/entregador/perfil" aria-label="O meu perfil" className={s.headerBtn}>
          <Icon name="user" size={20} />
        </Link>
        <BrandLogo height={20} className={s.brand} />
        <form action={signOutStaff}>
          <button type="submit" aria-label="Sair" className={s.headerBtn}>
            <Icon name="logout" size={20} />
          </button>
        </form>
      </header>
      {children}
    </div>
  );
}
