import "server-only";
import { DEFAULT_AUTH_PHOTOS, type AuthPhotos } from "@/data/authScreens";
import { getSetting } from "./settings";

/** EN: The sign-in photos (defaults for any not changed). PT: As fotos de entrada (as de origem onde não mudaram). */
export async function authPhotos(): Promise<AuthPhotos> {
  const saved = await getSetting<Partial<AuthPhotos>>("site.authPhotos", {});
  return {
    customer: saved.customer?.url ? saved.customer : DEFAULT_AUTH_PHOTOS.customer,
    staff: saved.staff?.url ? saved.staff : DEFAULT_AUTH_PHOTOS.staff,
    driver: saved.driver?.url ? saved.driver : DEFAULT_AUTH_PHOTOS.driver,
  };
}
