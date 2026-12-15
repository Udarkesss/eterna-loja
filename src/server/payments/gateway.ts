import "server-only";
import type { PaymentStatus, ShopPaymentMethod } from "@/types";

/**
 * EN: What a payment provider implements. The shop takes M-Pesa only (owner's decision, 15-12-2026).
 * PT: O que um fornecedor de pagamento implementa. A loja só aceita M-Pesa (decisão da dona, 15-12-2026).
 */

export type GatewayMethod = ShopPaymentMethod;

export interface ChargeRequest {
  orderNumber: string;
  amount: number; // MT — EN: always computed on the server. PT: sempre calculado no servidor.
  msisdn?: string;
  idempotencyKey: string; // EN: one per order, avoids double charges. PT: uma por encomenda, evita cobranças duplas.
}

export interface ChargeResult {
  reference: string;
  status: PaymentStatus;
  responseCode?: string; // e.g. "INS-0"
}

export interface StatusResult {
  status: PaymentStatus;
  responseCode?: string;
}

export interface PaymentGateway {
  readonly method: GatewayMethod;
  charge(request: ChargeRequest): Promise<ChargeResult>;
  /** EN: "Query Transaction Status". PT: Consulta do estado da transacção. */
  checkStatus(reference: string): Promise<StatusResult>;
}
