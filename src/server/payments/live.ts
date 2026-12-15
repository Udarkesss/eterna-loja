import "server-only";
import type { GatewayMethod, PaymentGateway } from "./gateway";
import { createMpesaGateway } from "./mpesa";

/**
 * EN: Real provider: Vodacom M-Pesa C2B (./mpesa.ts). The shop takes M-Pesa only (owner's decision, 15-12-2026).
 * PT: Fornecedor real: M-Pesa C2B da Vodacom (./mpesa.ts). A loja só aceita M-Pesa (decisão da dona, 15-12-2026).
 */
export function createLiveGateway(method: GatewayMethod): PaymentGateway {
  void method;
  return createMpesaGateway();
}
