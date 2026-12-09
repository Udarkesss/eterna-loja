import { headers } from "next/headers";
import Link from "next/link";
import c from "@/components/admin/AdminV3.module.css";
import { SocialKeysEditor } from "@/components/admin/SocialKeysEditor";
import { SystemEditor } from "@/components/admin/SystemEditor";
import { PageTop } from "@/components/admin/ui";
import { loadSystemSettings } from "@/server/admin/system";
import { loadSocialAdmin } from "@/server/auth/social";
import { canEdit, requireStaffPage } from "@/server/staff/access";

export const metadata = { title: "Definições" };

/** EN: "Gestão · Definições" of design V3-G-Definicoes. PT: Definições do V3 (só o Superadministrador altera). */
export default async function SystemPage() {
  const staff = await requireStaffPage("system");
  const [settings, social] = await Promise.all([loadSystemSettings(), loadSocialAdmin()]);
  // EN: Return addresses for the Google / Facebook consoles: this address, plus the public one if different.
  // PT: Endereços de regresso para as consolas: este endereço e o público, se for outro.
  const h = await headers();
  const here = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const origins = [...new Set([here, process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "")].filter((o): o is string => !!o))];
  return (
    <>
      <PageTop
        eyebrow="Só o Superadministrador altera"
        title="Definições"
        actions={
          staff.roleKey === "super" && (
            <Link href="/gestao/definicoes/trazer" className={`${c.btn} ${c.sm}`}>
              Trazer os dados do computador
            </Link>
          )
        }
      />
      <SystemEditor settings={settings} editable={canEdit(staff, "system")} />
      <SocialKeysEditor views={social} origins={origins} editable={canEdit(staff, "system")} />
    </>
  );
}
