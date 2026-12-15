import "server-only";
import { asc, eq } from "drizzle-orm";
import { isShopMethod, type ShopPaymentMethod } from "@/types";
import { audit } from "../audit";
import { getDb } from "../db";
import { notificationRecipients, paymentMethodSettings, roles, staffUsers, stores } from "../db/schema";
import { getSetting, setSetting } from "../settings";
import type { StaffContext } from "../staff/access";

/**
 * EN: "Gestão · 10 Pagamentos e avisos": the M-Pesa switch (the only method since 15-12-2026), who is told about new purchases
 *     (panel / e-mail / WhatsApp) and on which events.
 * PT: Que métodos aparecem no checkout, quem é avisado das novas compras (painel / e-mail / WhatsApp) e quando.
 */

export const NOTIFY_EVENTS = {
  newPaidOrder: "Há uma nova compra paga",
  pendingOver10Min: "Um pagamento está pendente há mais de 10 minutos",
  customerConfirmed: "A cliente confirma a recepção",
} as const;
export type NotifyEvents = Record<keyof typeof NOTIFY_EVENTS, boolean>;

const actor = (s: StaffContext) => ({ type: "staff" as const, id: s.id, name: s.name, role: s.roleName });

export async function loadPaymentsPage() {
  const db = await getDb();
  const [methods, recipients, staff, storeRows, events] = await Promise.all([
    db.select().from(paymentMethodSettings).orderBy(asc(paymentMethodSettings.position)),
    db.select().from(notificationRecipients),
    db
      .select({ id: staffUsers.id, name: staffUsers.name, role: roles.name, roleKey: roles.key })
      .from(staffUsers)
      .innerJoin(roles, eq(staffUsers.roleId, roles.id)),
    db.select().from(stores).orderBy(asc(stores.position)),
    getSetting<NotifyEvents>("notifications.events", { newPaidOrder: true, pendingOver10Min: true, customerConfirmed: false }),
  ]);
  return {
    // EN: Only the methods the shop offers (rows of old methods are removed by the "so-mpesa" data version).
    // PT: Só os métodos que a loja oferece (as linhas antigas saem com a versão de dados "so-mpesa").
    methods: methods.flatMap((m) => { const method = m.method; return isShopMethod(method) ? [{ ...m, method }] : []; }),
    recipients: recipients.map((r) => ({ ...r, person: staff.find((st) => st.id === r.staffUserId) })),
    staff: staff.filter((st) => st.roleKey !== "entregador").map((st) => ({ id: st.id, name: st.name, role: st.role.pt })),
    stores: storeRows.map((st) => ({ id: st.id, code: st.code })),
    events,
  };
}

export interface PaymentsSave {
  methods: { method: ShopPaymentMethod; enabled: boolean }[];
  recipients: { staffUserId: string; panel: boolean; email: boolean; whatsapp: boolean; storeId: string | null }[];
  events: NotifyEvents;
}

export async function savePaymentsPage(staff: StaffContext, input: PaymentsSave) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    for (const m of input.methods) {
      await tx.update(paymentMethodSettings).set({ enabled: m.enabled, updatedAt: new Date() }).where(eq(paymentMethodSettings.method, m.method));
    }
    await tx.delete(notificationRecipients);
    if (input.recipients.length) await tx.insert(notificationRecipients).values(input.recipients);
  });
  await setSetting("notifications.events", input.events, staff.id);
  const on = input.methods.filter((m) => m.enabled).map((m) => m.method).join(", ");
  await audit({ actor: actor(staff), action: "Pagamentos e avisos alterados", detail: `Activos: ${on}` });
}
