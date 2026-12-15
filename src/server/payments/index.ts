import "server-only";
import type { GatewayMethod, PaymentGateway } from "./gateway";
import { createLiveGateway } from "./live";
import { createMockGateway } from "./mock";

export type { GatewayMethod, PaymentGateway } from "./gateway";

/**
 * EN: Real provider or simulator: PAYMENTS_MODE=live or PAYMENTS_LIVE_METHODS=mpesa → real M-Pesa; otherwise the simulator.
 * PT: Fornecedor real ou simulador: PAYMENTS_MODE=live ou PAYMENTS_LIVE_METHODS=mpesa → M-Pesa real; senão o simulador.
 */
function isLive(method: GatewayMethod): boolean {
  if (process.env.PAYMENTS_MODE === "live") return true;
  const list = (process.env.PAYMENTS_LIVE_METHODS ?? "").split(",").map((m) => m.trim());
  return list.includes(method);
}

export function getPaymentGateway(method: GatewayMethod): PaymentGateway {
  return isLive(method) ? createLiveGateway(method) : createMockGateway(method);
}
