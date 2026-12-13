import Image from "next/image";

/**
 * EN: The real Eterna logo (vector files supplied by the owner), never a typed "ETERNA".
 *     tone "dark" = black logo for light backgrounds; "light" = white logo for dark backgrounds.
 * PT: O logótipo verdadeiro da Eterna (ficheiros vectoriais da dona), nunca «ETERNA» escrito.
 *     tone "dark" = logo preto para fundos claros; "light" = logo branco para fundos escuros.
 */
const RATIO = 357 / 82;

export function BrandLogo({
  tone = "dark",
  height = 24,
  className,
  priority,
}: {
  tone?: "dark" | "light";
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src={tone === "light" ? "/images/brand/eterna-logo-white.svg" : "/images/brand/eterna-logo.svg"}
      alt="Eterna"
      width={Math.round(height * RATIO)}
      height={height}
      unoptimized
      priority={priority}
      className={className}
      // EN: Exact width, so a flex parent cannot stretch the box and push the drawing off-centre. PT: Largura exacta, para o pai flex não esticar a caixa e desalinhar o desenho.
      style={{ height, width: Math.round(height * RATIO), maxWidth: "100%", display: "block", flexShrink: 0 }}
    />
  );
}
