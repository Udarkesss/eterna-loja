/**
 * EN: The photos of the sign-in screens, one per audience (owner 2026-12-13), changeable in Gestão → Conteúdo do site →
 *     Ecrãs de entrada. `focus` = which part of the photo stays in view when it is cropped.
 * PT: As fotos dos ecrãs de entrada, uma por público (dona 13-12-2026), trocadas em Gestão → Conteúdo do site → Ecrãs
 *     de entrada. `focus` = a parte da foto que fica à vista quando é cortada.
 */
export type AuthAudience = "customer" | "staff" | "driver";
export type AuthFocus = "top" | "center" | "bottom";
export interface AuthPhoto {
  url: string;
  focus: AuthFocus;
}
export type AuthPhotos = Record<AuthAudience, AuthPhoto>;

export const DEFAULT_AUTH_PHOTOS: AuthPhotos = {
  customer: { url: "/images/content/white-collection.webp", focus: "top" },
  staff: { url: "/images/content/store-interior.webp", focus: "center" },
  driver: { url: "/images/content/map-delivery.jpg", focus: "center" },
};

export const AUTH_AUDIENCES: { key: AuthAudience; name: string; where: string; size: string }[] = [
  { key: "customer", name: "Clientes", where: "Entrar ou criar conta no site", size: "ao alto · mínimo 1200 × 1600 px" },
  { key: "staff", name: "Equipa", where: "Entrar na gestão (todas as funções)", size: "ao alto ou horizontal · mínimo 1600 × 1200 px" },
  { key: "driver", name: "Entregadores", where: "Convite para as entregas (no telemóvel)", size: "horizontal · mínimo 1200 × 800 px" },
];

/** EN: CSS object-position for a focus. PT: object-position para cada foco. */
export const focusPosition = (f: AuthFocus | undefined) => (f === "top" ? "center 20%" : f === "bottom" ? "center 80%" : "center 50%");
