import styles from "./PaymentLogos.module.css";

/**
 * EN: Payment badge of design V3 (".pay": 42×28). The shop takes M-Pesa only (owner's decision, 15-12-2026).
 *     `small` is used next to the "Add to bag" button.
 * PT: Selo de pagamento do design V3 (42×28). A loja só aceita M-Pesa (decisão da dona, 15-12-2026).
 *     `small` é usado junto ao botão "Adicionar ao carrinho".
 */
export function PaymentLogos({ label, small }: { label: string; small?: boolean }) {
  return (
    <span role="list" aria-label={label} className={styles.list}>
      <span role="listitem" className={styles.item}>
        <span className={`${styles.logo} ${small ? styles.small : ""} ${styles.mpesa}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- EN: tiny static logo. PT: logótipo pequeno. */}
          <img src="/images/payments/mpesa-logo.png" alt="M-Pesa" className={styles.img} loading="lazy" decoding="async" />
        </span>
      </span>
    </span>
  );
}
