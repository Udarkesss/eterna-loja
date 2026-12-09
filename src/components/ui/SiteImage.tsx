import Image, { type ImageProps } from "next/image";

/**
 * EN: Image of the site content with an optional different file for phones (Gestão → "Outra foto no telemóvel").
 *     Both are real <img> elements, so each keeps its own framing from "Enquadrar"; the hidden one is lazy and is not
 *     downloaded (unless the image is a priority one). Products do not use this: they keep one photo everywhere.
 * PT: Imagem do conteúdo do site com um ficheiro diferente opcional para o telemóvel (gestão → "Outra foto no
 *     telemóvel"). As duas são <img> verdadeiras, por isso cada uma mantém o seu enquadramento; a escondida é
 *     preguiçosa e não é descarregada (salvo se for prioritária). Os produtos não usam isto: têm uma só foto.
 */
export function SiteImage({ phone, className, alt, ...props }: ImageProps & { phone?: string | null }) {
  if (!phone || phone === props.src) return <Image {...props} alt={alt} className={className} />;
  const cls = (extra: string) => [className, extra].filter(Boolean).join(" ");
  return (
    <>
      <Image {...props} alt={alt} className={cls("only-desktop")} />
      <Image {...props} alt={alt} src={phone} className={cls("only-phone")} />
    </>
  );
}
