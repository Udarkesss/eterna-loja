import { AssistantEditor } from "@/components/admin/AssistantEditor";
import { PageTop } from "@/components/admin/ui";
import { assistantStats, conversations, inbox } from "@/server/assistant/chat";
import { assistantSettings } from "@/server/assistant/engine";
import { whatsappConfigured } from "@/server/assistant/whatsapp";
import { storeWhatsappNumber } from "@/server/contacts";
import { deliveryEnabled } from "@/server/content";
import { requireStaffPage } from "@/server/staff/access";

export const metadata = { title: "Assistente" };

/** EN: "Gestão · Assistente: chat e WhatsApp" of design V3-G-Assistente. PT: Assistente do V3. */
export default async function AssistantPage() {
  await requireStaffPage("content");
  const [settings, stats, items, everything, wa, delivery] = await Promise.all([assistantSettings(), assistantStats(), inbox(), conversations(false), storeWhatsappNumber(), deliveryEnabled()]);
  const item = (x: (typeof items)[number]) => ({ id: x.id, channel: x.channel, who: x.who, at: x.at, last: x.last, waiting: x.waiting, registered: x.registered, messages: x.messages.map((m) => ({ id: m.id, from: m.from, text: m.text, at: m.at })) });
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
