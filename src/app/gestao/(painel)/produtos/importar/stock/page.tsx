import { PageTop } from "@/components/admin/ui";
import { StockSyncImport } from "@/components/admin/StockSyncImport";
import { requireStaffPage } from "@/server/staff/access";

export const metadata = { title: "Stock Total" };

/**
 * EN: The site follows the owner's Word "Stock Total" (src/server/import/stock.ts). PT: O site segue o Word "Stock Total".
 */
export default async function StockSyncPage() {
  await requireStaffPage("products.publish");
  return (
    <>
      <PageTop
        crumbs={[{ href: "/gestao/produtos/importar", label: "Importar" }, { label: "Stock Total (Word)" }]}
        eyebrow="Catálogo · stock"
        title={
          <>
            Stock <em>Total</em>
          </>
        }
      />
      <StockSyncImport />
    </>
  );
}
