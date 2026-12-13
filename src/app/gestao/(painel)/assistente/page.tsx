import { AssistantEditor } from "@/components/admin/AssistantEditor";
import { PageTop } from "@/components/admin/ui";
import { assistantStats, conversations, inbox } from "@/server/assistant/chat";
import { assistantSettings } from "@/server/assistant/engine";
import { whatsappConfigured } from "@/server/assistant/whatsapp";
import { storeWhatsappNumber } from "@/server/contacts";
import { deliveryEnabled } from "@/server/content";
import { clientIdsFor } from "@/server/admin/customers";
import { can, requireStaffPage } from "@/server/staff/access";

export const metadata = { title: "Assistente" };

/** EN: "Gestão · Assistente: chat e WhatsApp" of design V3-G-Assistente. PT: Assistente do V3. */
export default async function AssistantPage() {
  const staff = await requireStaffPage("content");
  const [settings, stats, items, everything, wa, delivery] = await Promise.all([assistantSettings(), assistantStats(), inbox(), conversations(false), storeWhatsappNumber(), deliveryEnabled()]);
  // EN: The name opens the customer's card (by account or WhatsApp number). PT: O nome abre a ficha (conta ou número).
  const people = [...items, ...everything];
  const cardIds = can(staff, "customers") ? await clientIdsFor(people.map((x) => ({ customerId: x.customerId, phone: x.phone }))) : [];
  const cardOf = (id: string) => cardIds[people.findIndex((x) => x.id === id)] ?? null;
  const item = (x: (typeof items)[number]) => ({
    id: x.id,
    channel: x.channel,
    who: x.who,
    clientHref: cardOf(x.id) ? `/gestao/clientes?c=${cardOf(x.id)}` : null,
    at: x.at,
    last: x.last,
    waiting: x.waiting,
    registered: x.registered,
    messages: x.messages.map((m) => ({ id: m.id, from: m.from, text: m.text, at: m.at })),
  });
  const waNumber = `+${wa.slice(0, 3)} ${wa.slice(3, 5)} ${wa.slice(5, 8)} ${wa.slice(8)}`;
  return (
    <>
      <PageTop
        eyebrow="Site"
        title={
          <>
            Assistente: <em>chat e WhatsApp</em>
          </>
        }
      />
      <AssistantEditor
        settings={settings}
        stats={stats}
        inbox={items.map(item)}
        all={everything.map(item)}
        waNumber={waNumber}
        waReady={whatsappConfigured()}
        delivery={delivery}
      />
    </>
  );
}
