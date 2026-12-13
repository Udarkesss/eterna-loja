import Link from "next/link";
import c from "./AdminV3.module.css";

/**
 * EN: A customer's name in the back office. With a card id and access to Clientes it opens the card; otherwise it is
 *     plain text (drivers and roles without Clientes never get the link).
 * PT: O nome de uma cliente na gestão. Com ficha e acesso a Clientes abre a ficha; senão é só texto (entregadores e
 *     papéis sem Clientes nunca recebem o link).
 */
export function ClientName({ id, name, open, className }: { id: string | null | undefined; name: string; open: boolean; className?: string }) {
  if (!id || !open) return <span className={className}>{name}</span>;
  return (
    <Link href={`/gestao/clientes?c=${id}`} className={[c.clientLink, className].filter(Boolean).join(" ")} title="Abrir a ficha da cliente">
      {name}
    </Link>
  );
}
