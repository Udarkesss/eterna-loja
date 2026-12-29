import { notFound } from "next/navigation";
import { SaleReview } from "@/components/admin/SaleReview";
import { PageTop } from "@/components/admin/ui";
import { saleReview } from "@/server/admin/collections";
import { requireStaffPage } from "@/server/staff/access";

export const metadata = { title: "Ver e confirmar os saldos" };

/**
 * EN: Before activating Saldos (owner 2026-12-29): see the site as it will be and confirm every piece, its discount and
 *     final price. PT: Antes de activar os Saldos (dona 29-12-2026): ver o site como vai ficar e confirmar cada peça.
 */
export default async function SaleReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage("products.publish");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await saleReview(id).catch(() => notFound());
  return (
    <>
      <PageTop
        crumbs={[{ href: "/gestao/coleccoes", label: "Colecções" }, { href: `/gestao/coleccoes/${id}`, label: data.name }, { label: "Ver e confirmar" }]}
        title={
          <>
            Ver e <em>confirmar</em>
          </>
        }
      />
      <SaleReview data={data} />
    </>
  );
}
