import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { categories } from "@/server/db/schema";
import { PREVIEW_COOKIE } from "@/server/preview";
import { requireStaffPage } from "@/server/staff/access";

/**
 * EN: Opens the site as it will be with this collection active, only for the person asking (?em=inicio | pagina), or
 *     leaves the preview (?sair=1). PT: Abre o site como ficará com esta colecção activa, só para quem pede, ou sai.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage("products.publish");
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const jar = await cookies();
  const [row] = /^[0-9a-f-]{36}$/i.test(id) ? await (await getDb()).select().from(categories).where(eq(categories.id, id)) : [];
  if (query.get("sair") || !row || row.kind !== "collection") {
    jar.delete(PREVIEW_COOKIE);
    redirect(row ? `/gestao/coleccoes/${id}${row.details?.collectionType === "sale" ? "/previa" : ""}` : "/gestao/coleccoes");
  }
  jar.set(PREVIEW_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 2 * 3600 });
  redirect(query.get("em") === "pagina" ? `/pt/category/${row.slug}` : "/pt");
}
