import { z } from "zod";
import { LOCALES } from "@/types";
import { MAX_QUANTITY } from "./cart";
import { validateMsisdn } from "./payments/msisdn";

/**
 * EN: Input schemas shared by the browser (instant feedback) and the API (the real check).
 *     The server ALWAYS validates again: never trust the client.
 * PT: Esquemas de entrada partilhados pelo browser (resposta imediata) e pela API (a verificação real).
 *     O servidor valida SEMPRE de novo: nunca confiar no cliente.
 */

export const MSISDN_METHOD_MISMATCH = "MSISDN_METHOD_MISMATCH";

export const cartLineSchema = z.object({
  slug: z.string().min(1).max(100),
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
});

/** EN: "1. Contacto" in the design: name and optional e-mail. PT: Nome e e-mail opcional. */
export const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.union([z.string().trim().email().max(150), z.literal("")]).optional(),
  // EN: WhatsApp number (design V3) and the receipt opt-in. PT: Número de WhatsApp (V3) e o recibo por WhatsApp.
  phone: z.string().trim().max(20).optional(),
  whatsapp: z.boolean().optional(),
});

/** EN: "2. Entrega": pick up at Glória Mall or home delivery. PT: Levantar no Glória Mall ou entrega ao domicílio. */
export const fulfillmentSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pickup"), storeCode: z.string().min(1).max(10) }),
  z.object({
    type: z.literal("delivery"),
    city: z.string().trim().min(2).max(80),
    neighbourhood: z.string().trim().min(2).max(80),
    address: z.string().trim().min(5).max(200),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }),
]);

/**
 * EN: "3. Pagamento": M-Pesa only (owner's decision, 15-12-2026). The customer confirms with the PIN on the phone.
 * PT: "3. Pagamento": só M-Pesa (decisão da dona, 15-12-2026). A cliente confirma com o PIN no telemóvel.
 */
export const paymentSchema = z.object({ method: z.literal("mpesa"), msisdn: z.string().trim().min(9).max(20) });

export const createOrderSchema = z
  .object({
    locale: z.enum(LOCALES),
    lines: z.array(cartLineSchema).min(1).max(50),
    contact: contactSchema,
    fulfillment: fulfillmentSchema,
    payment: paymentSchema,
    discountCode: z.string().trim().max(40).optional(),
    /** EN: Reserve the (single) piece with a deposit instead of buying it. PT: Reservar a peça com sinal em vez de comprar. */
    reserve: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const p = data.payment;
    if (data.reserve) {
      if (data.lines.length !== 1 || data.lines[0].quantity !== 1) ctx.addIssue({ code: "custom", path: ["lines"], message: "ONE_PIECE" });
      if (data.fulfillment.type !== "pickup") ctx.addIssue({ code: "custom", path: ["fulfillment"], message: "PICKUP_ONLY" });
    }
    if (!validateMsisdn(p.msisdn, p.method)) {
      ctx.addIssue({ code: "custom", path: ["payment", "msisdn"], message: MSISDN_METHOD_MISMATCH });
    }
  });

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const newsletterSchema = z.object({
  email: z.string().trim().email().max(150),
  locale: z.enum(LOCALES),
});
