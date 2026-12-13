"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { closeChatAction, previewPiecesAction, replyChatAction, saveAssistantAction } from "@/app/gestao/actions/assistant";
import { suggestKeywords, TOPIC_SOURCES, type AssistantSettings, type ChatCard, type Topic, type TopicKind } from "@/data/assistant";
import { Icon } from "@/components/ui/Icon";
import c from "./AdminV3.module.css";
import k from "./Collections.module.css";
import d3 from "./Dashboard.module.css";
import mob from "./Mobile.module.css";

/**
 * EN: "Gestão · Assistente: chat e WhatsApp" of design V3-G-Assistente. PT: Assistente do V3.
 */

type Msg = { id: string; from: "customer" | "bot" | "team"; text: string; at: string };
export interface InboxItem {
  id: string;
  channel: "site" | "whatsapp";
  who: string;
  clientHref?: string | null; // EN: customer card. PT: ficha da cliente.
  at: string;
  last: string;
  waiting?: boolean;
  registered?: boolean;
  messages: Msg[];
}
type Browse = { text: string; cards: ChatCard[]; chips: string[]; total: number };
type Filter = "all" | "waiting" | "whatsapp";
const FILTERS: [Filter, string][] = [
  ["all", "Todas"],
  ["waiting", "À espera da equipa"],
  ["whatsapp", "WhatsApp"],
];
interface Stats {
  total: number;
  site: number;
  whatsapp: number;
  handed: number;
  pending: number;
  resolvedPct: number;
  waSent: number;
}

const KIND_LABEL: Record<TopicKind, string> = {
  price: "Preço da peça (automático)",
  stock: "Tamanhos e stock (automático)",
  reservations: "Reservas (automático)",
  payments: "Pagamentos (automático)",
  fittings: "Provas · Bridal (automático)",
  hours: "Horário e morada (automático)",
  order: "Estado da encomenda (automático)",
  exchanges: "Texto fixo",
  deliveries: "Entregas (automático)",
  custom: "Texto fixo",
};
/** EN: "12/12 21:04". PT: Dia e hora. */
const stamp = (at: string) => new Date(at).toLocaleString("pt-PT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={c.toggle} onClick={() => onChange(!on)} />;
}

export function AssistantEditor(props: { settings: AssistantSettings; stats: Stats; inbox: InboxItem[]; all: InboxItem[]; waNumber: string; waReady: boolean; delivery: boolean }) {
  const [s, setS] = useState(props.settings);
  const [inbox, setInbox] = useState(props.inbox);
  const [dirty, setDirty] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; message?: string } | null>(null);
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState<number | null>(null);
  const [reply, setReply] = useState<InboxItem | null>(null);
  const [text, setText] = useState("");
  // EN: Pieces suggested with the reply and teaching the assistant (owner 2026-12-12). PT: Peças e ensinar o assistente.
  // EN: Browsing from collections / occasions / departments to the pieces, a click at a time; ticked pieces are sent.
  // PT: Navegar das colecções / ocasiões / departamentos até às peças, um clique de cada vez; as marcadas vão.
  const [search, setSearch] = useState("");
  const [path, setPath] = useState<string[]>([]);
  const [found, setFound] = useState<Browse | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [teach, setTeach] = useState(true);
  const [words, setWords] = useState("");
  // EN: "Todas as conversas" (owner 2026-12-12). PT: Todas as conversas.
  const [all, setAll] = useState(props.all);
  const [filter, setFilter] = useState<Filter>("all");
  const [look, setLook] = useState("");
  const browseTo = (q: string, nextPath: string[]) => {
    setSearch(q);
    setPath(nextPath);
    setPicked([]);
    start(async () => setFound(await previewPiecesAction(q)));
  };
  const openReply = (x: InboxItem) => {
    const asked = [...x.messages].reverse().find((m) => m.from === "customer")?.text ?? "";
    setReply(x);
    setText("");
    setTeach(!!x.waiting && !/pessoa|humano|alguém|alguem|person|human/i.test(asked));
    setWords(suggestKeywords(asked).join(" · "));
    browseTo("", []);
  };
  const shownAll = all.filter(
    (x) =>
      (filter === "all" || (filter === "waiting" ? x.waiting : x.channel === filter)) &&
      (!look.trim() ||
        `${x.who} ${x.messages.map((m) => m.text).join(" ")}`.toLowerCase().includes(look.trim().toLowerCase())),
  );

  const patch = (p: Partial<AssistantSettings>) => {
    setS((x) => ({ ...x, ...p }));
    setDirty(true);
    setRes(null);
  };
  const setTopic = (i: number, p: Partial<Topic>) => patch({ topics: s.topics.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const save = (next = s) =>
    start(async () => {
      const r = await saveAssistantAction(next);
      setRes(r);
      if (r.ok) setDirty(false);
    });
  // EN: The two main switches change the site at once ("Muda logo no site"). PT: Os dois interruptores mudam logo.
  const flip = (key: "site" | "whatsapp") => {
    const next = { ...s, [key]: !s[key] };
    setS(next);
    save(next);
  };
  const t = edit !== null ? s.topics[edit] : null;
  const month = MONTHS[new Date().getMonth()];
  const freePct = Math.min(100, Math.round((props.stats.waSent / 1000) * 100));

  return (
    <>
      <div className={k.bar}>
        <span>
          {dirty && (
            <span className={c.st} data-tone="warn">
              Alterações por guardar
            </span>
          )}
          {res && (
            <span role={res.ok ? "status" : "alert"} className={res.ok ? c.ok : c.err}>
              {res.message}
            </span>
          )}
        </span>
        <span className={c.row}>
          <a href="/pt" target="_blank" rel="noopener noreferrer" className={`${c.btn} ${c.sm}`}>
            <Icon name="eye" size={15} />
            Experimentar
          </a>
          <span className={mob.mfix}>
            <button type="button" className={`${c.btnPrimary} ${c.sm}`} disabled={pending || !dirty} onClick={() => save()}>
              Guardar alterações
            </button>
          </span>
        </span>
      </div>

      <section className={d3.panel}>
        <div className={d3.panelHead}>
          <h2>Ligar e desligar o assistente</h2>
          <span className={c.xsMuted}>Só o Administrador e o Superadministrador</span>
        </div>
        <div className={k.body}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
            {(
              [
                ["site", "Chat no site", s.site ? "O botão do chat aparece em todas as páginas e responde sozinho." : "O botão do chat desaparece do site. As clientes continuam a ter o WhatsApp e o telefone em Contacte-nos.", "Todas as páginas da loja, no computador e no telemóvel."],
                ["whatsapp", "Assistente no WhatsApp", s.whatsapp ? "Responde no número da loja e passa à equipa quando é preciso." : "As mensagens chegam directamente à equipa, na app WhatsApp Business, como hoje.", `Número da loja · ${props.waNumber}.`],
              ] as const
            ).map(([key, name, sub, foot]) => (
              <div key={key} className={k.box} style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
                <Toggle on={s[key]} onChange={() => flip(key)} label={name} />
                <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className={c.small}>
                    <b style={{ fontWeight: 500 }}>{name}</b> · <span style={{ color: s[key] ? "var(--success)" : "var(--muted)" }}>{s[key] ? "Ligado" : "Desligado"}</span>
                  </span>
                  <span className={c.small}>{sub}</span>
                  <span className={c.xsMuted}>{foot}</span>
                </span>
              </div>
            ))}
          </div>
          <span className={c.xsMuted}>Muda logo no site, sem programador, e fica no registo de auditoria. As perguntas e respostas ficam guardadas: ao voltar a ligar, o assistente responde como antes.</span>
        </div>
      </section>

      <div className={d3.kpis} style={{ margin: "24px 0" }}>
        <div className={d3.kpi}>
          <span className={c.lbl}>Conversas · {month}</span>
          <b>{props.stats.total}</b>
          <span className={c.xsMuted}>
            Site {props.stats.site} · WhatsApp {props.stats.whatsapp}
          </span>
        </div>
        <div className={d3.kpi}>
          <span className={c.lbl}>Resolvidas pelo assistente</span>
          <b>{props.stats.resolvedPct}%</b>
          <span className={c.xsMuted}>Sem precisar da equipa</span>
        </div>
        <div className={d3.kpi}>
          <span className={c.lbl}>Passadas à equipa</span>
          <b>{props.stats.handed}</b>
          <span className={c.xsMuted}>{inbox.length} por responder</span>
        </div>
        <div className={d3.kpi}>
          <span className={c.lbl}>WhatsApp · mensagens grátis</span>
          <b>{props.stats.waSent} / 1 000</b>
          <span className={c.xsMuted}>Este mês, regra da Meta</span>
        </div>
      </div>

      <div className={k.cols} style={{ gridTemplateColumns: "minmax(0, 1fr) 380px", alignItems: "start" }}>
        <div className={k.stack}>
          <section className={d3.panel}>
            <div className={d3.panelHead}>
              <h2>Todas as conversas</h2>
              <span className={d3.count}>{all.length}</span>
            </div>
            <div className={k.body} style={{ gap: 10 }}>
              <span className={c.row} style={{ gap: 6, flexWrap: "wrap" }}>
                {FILTERS.map(([v, l]) => (
                  <button key={v} type="button" className={`${filter === v ? c.btnPrimary : c.btn} ${c.xs}`} onClick={() => setFilter(v)}>
                    {l}
                  </button>
                ))}
                <input className={c.input} style={{ flex: 1, minWidth: 160 }} value={look} placeholder="Procurar nas mensagens" onChange={(e) => setLook(e.target.value)} />
              </span>
              <div style={{ maxHeight: 420, overflowY: "auto" }}>
                {shownAll.length === 0 && <span className={c.small} style={{ color: "var(--muted)" }}>Nenhuma conversa.</span>}
                {shownAll.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => openReply(x)}
                    className={c.row}
                    style={{ gap: 12, padding: "10px 0", borderBottom: "1px solid var(--line)", width: "100%", textAlign: "left", background: "none", cursor: "pointer" }}
                  >
                    <span style={{ width: 32, height: 32, borderRadius: 999, background: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon name={x.channel === "whatsapp" ? "whatsapp" : "monitor"} size={15} />
                    </span>
                    <span className={c.small} style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontWeight: 500 }}>{x.who}</b>{" "}
                      {x.registered && <span className={c.tag}>Cliente registada</span>}{" "}
                      <span className={c.xsMuted}>
                        · {stamp(x.at)} · {x.messages.length} mensagens
                      </span>
                      <br />
                      <span className={c.xsMuted} style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {x.messages.filter((m) => m.from === "customer").slice(-1)[0]?.text ?? x.last}
                      </span>
                    </span>
                    {x.waiting && (
                      <span className={c.st} data-tone="warn">
                        À espera
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </section>
        <section className={d3.panel}>
          <div className={d3.panelHead}>
            <h2>Perguntas e respostas</h2>
          </div>
          <div className={k.body}>
            <table className={d3.table}>
              <thead>
                <tr>
                  <th>Tema</th>
                  <th>Palavras que o activam</th>
                  <th>Resposta</th>
                  <th>Canais</th>
                  <th>Ligado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {s.topics.map((x, i) => {
                  const off = x.kind === "deliveries" && !props.delivery;
                  return (
                    <tr key={x.id}>
                      <td>
                        <b style={{ fontWeight: 500 }}>{x.name}</b>
                        {x.learned && (
                          <span className={c.tag} style={{ marginLeft: 6 }}>
                            Aprendida
                          </span>
                        )}
                      </td>
                      <td className={c.small}>{x.keywords.join(" · ")}</td>
                      <td className={c.xsMuted}>{x.kind === "custom" || x.kind === "exchanges" ? x.text.slice(0, 60) + (x.text.length > 60 ? "…" : "") : off ? TOPIC_SOURCES.deliveries : TOPIC_SOURCES[x.kind]}</td>
                      <td>
                        <span className={c.row} style={{ gap: 4 }}>
                          {x.site && !off && <span className={c.tag}>Site</span>}
                          {x.whatsapp && !off && <span className={c.tag}>WhatsApp</span>}
                        </span>
                      </td>
                      <td>
                        <Toggle on={x.on && !off} onChange={(v) => setTopic(i, { on: v })} label={`Ligar ${x.name}`} />
                      </td>
                      <td>
                        <button type="button" className={c.textBtn} onClick={() => setEdit(i)}>
                          Editar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button
              type="button"
              className={`${c.btn} ${c.sm}`}
              style={{ alignSelf: "flex-start" }}
              onClick={() => {
                patch({ topics: [...s.topics, { id: `p-${Date.now().toString(36)}`, name: "Nova pergunta", keywords: [], kind: "custom", text: "", site: true, whatsapp: true, on: true }] });
                setEdit(s.topics.length);
              }}
            >
              <Icon name="plus" size={14} />
              Nova pergunta
            </button>
            <div className={c.note}>
              <Icon name="info" size={16} />
              <span className={c.small}>
                As respostas usam os dados do site: quando muda um preço, um pacote ou um horário na gestão, o assistente já responde com o novo. Não usa inteligência artificial paga: não há custo por resposta.
              </span>
            </div>
          </div>
        </section>
        </div>

        <div className={k.stack}>
          <section className={d3.panel}>
            <div className={d3.panelHead}>
              <h2>Para a equipa</h2>
              {inbox.length > 0 && <span className={d3.count}>{inbox.length}</span>}
            </div>
            <div className={k.body} style={{ gap: 0 }}>
              {inbox.length === 0 && <span className={c.small} style={{ color: "var(--muted)" }}>Nenhuma conversa à espera.</span>}
              {inbox.map((x) => (
                <div key={x.id} className={c.row} style={{ gap: 12, padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
                  <span style={{ width: 36, height: 36, borderRadius: 999, background: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon name={x.channel === "whatsapp" ? "whatsapp" : "monitor"} size={16} />
                  </span>
                  <span className={c.small} style={{ flex: 1 }}>
                    <b style={{ fontWeight: 500 }}>
                      {x.who} · {ago(x.at)}
                    </b>
                    <br />
                    <span className={c.xsMuted}>{x.last}</span>
                  </span>
                  <button
                    type="button"
                    className={`${c.btn} ${c.xs}`}
                    onClick={() => openReply(x)}
                  >
                    {x.channel === "whatsapp" && <Icon name="whatsapp" size={13} />}
                    Responder
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className={d3.panel}>
            <div className={d3.panelHead}>
              <h2>Passar a uma pessoa</h2>
            </div>
            <div className={k.body}>
              <label className={c.toggleRow}>
                <Toggle on={s.alwaysHuman} onChange={(v) => patch({ alwaysHuman: v })} label="Mostrar sempre Falar com uma pessoa" />
                <span>Mostrar sempre “Falar com uma pessoa”</span>
              </label>
              <label className={c.field}>
                <span className={c.lbl}>Oferecer a equipa (WhatsApp ou mensagem) depois de</span>
                <select className={c.select} style={{ maxWidth: 240 }} value={s.handoffAfter} onChange={(e) => patch({ handoffAfter: Number(e.target.value) })}>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "resposta" : "respostas"} sem resolver
                    </option>
                  ))}
                </select>
              </label>
              <div className={c.half}>
                <label className={c.field}>
                  <span className={c.lbl}>Equipa · seg–sex</span>
                  <input className={c.input} value={s.teamWeek} onChange={(e) => patch({ teamWeek: e.target.value })} />
                </label>
                <label className={c.field}>
                  <span className={c.lbl}>Equipa · sábado</span>
                  <input className={c.input} value={s.teamSat} onChange={(e) => patch({ teamSat: e.target.value })} />
                </label>
              </div>
              <label className={c.field}>
                <span className={c.lbl}>Fora de horas</span>
                <textarea className={c.input} rows={3} value={s.offHours} onChange={(e) => patch({ offHours: e.target.value })} />
              </label>
              <label className={c.toggleRow}>
                <Toggle on={s.waSilence} onChange={(v) => patch({ waSilence: v })} label="Calar o assistente 24 horas" />
                <span>No WhatsApp, quando a equipa responde, o assistente fica calado 24 horas</span>
              </label>
              <label className={c.toggleRow}>
                <Toggle on={!!s.forget} onChange={(v) => patch({ forget: v, forgetDays: s.forgetDays ?? 30 })} label="Apagar mensagens antigas" />
                <span>Apagar as mensagens das conversas depois de um prazo</span>
              </label>
              {s.forget && (
                <label className={c.field}>
                  <span className={c.lbl}>Cada mensagem desaparece</span>
                  <select className={c.select} value={s.forgetDays ?? 30} onChange={(e) => patch({ forgetDays: Number(e.target.value) })}>
                    {[1, 7, 15, 30, 60, 90, 180, 365].map((d) => (
                      <option key={d} value={d}>
                        {d === 1 ? "1 dia" : `${d} dias`} depois da sua hora
                      </option>
                    ))}
                  </select>
                  <span className={c.help}>
                    Conta a partir da hora de cada mensagem; a conversa sai quando fica sem mensagens. O que a equipa ensinou ao assistente fica: só a pergunta e a resposta, em Perguntas e respostas.
                  </span>
                </label>
              )}
            </div>
          </section>

          <section className={d3.panel}>
            <div className={d3.panelHead}>
              <h2>Canais</h2>
            </div>
            <div className={k.body}>
              <span className={c.small}>
                <b style={{ fontWeight: 500 }}>WhatsApp Business</b> · {props.waNumber}{" "}
                <span className={c.st} data-tone={props.waReady ? "ok" : "warn"}>
                  {props.waReady ? "Ligado" : "Por ligar"}
                </span>
              </span>
              <span className={c.xsMuted}>Coexistência: o número continua na app WhatsApp Business do telemóvel da loja; o assistente responde pelo mesmo número.</span>
              {!props.waReady && <span className={c.xsMuted}>Para ligar, o programador põe as chaves da Meta (WhatsApp Cloud API) nas definições do servidor. Até lá, as respostas da equipa abrem a app WhatsApp.</span>}
              <span className={c.lbl}>Mensagens grátis da Meta este mês</span>
              <span className={c.miniBar}>
                <span style={{ width: `${freePct}%` }} />
              </span>
              <span className={c.xsMuted}>{props.stats.waSent} de 1 000. Depois, a Meta cobra cada resposta (cêntimos de dólar).</span>
            </div>
          </section>
        </div>
      </div>

      {t && edit !== null && (
        <div className={c.modalBack} onClick={(e) => e.target === e.currentTarget && setEdit(null)}>
          <div className={c.modal} role="dialog" aria-modal="true" aria-label={t.name} style={{ width: 640 }}>
            <div className={c.panelH}>
              <h3>{t.name}</h3>
              <button type="button" className={c.icoBtn} onClick={() => setEdit(null)} aria-label="Fechar">
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className={c.panelB}>
              <label className={c.field}>
                <span className={c.lbl}>Tema</span>
                <input className={c.input} value={t.name} onChange={(e) => setTopic(edit, { name: e.target.value })} />
              </label>
              <label className={c.field}>
                <span className={c.lbl}>Palavras que o activam</span>
                <input
                  className={c.input}
                  value={t.keywords.join(" · ")}
                  placeholder="ajuste · bainha · à medida"
                  onChange={(e) =>
                    setTopic(edit, {
                      keywords: e.target.value
                        .split(/[·,;]/)
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                />
                <span className={c.help}>Separe com “·” ou vírgulas. Palavras curtas (“M”, “38”) contam só como palavra inteira.</span>
              </label>
              <label className={c.field}>
                <span className={c.lbl}>Resposta</span>
                <select className={c.select} value={t.kind} onChange={(e) => setTopic(edit, { kind: e.target.value as TopicKind })}>
                  {Object.entries(KIND_LABEL)
                    .filter(([v]) => v !== "exchanges" || t.kind === "exchanges")
                    .map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                </select>
                {t.kind !== "custom" && t.kind !== "exchanges" && <span className={c.help}>{TOPIC_SOURCES[t.kind]}.</span>}
              </label>
              {(t.kind === "custom" || t.kind === "exchanges") && (
                <label className={c.field}>
                  <span className={c.lbl}>Texto da resposta</span>
                  <textarea className={c.input} rows={4} value={t.text} onChange={(e) => setTopic(edit, { text: e.target.value })} />
                </label>
              )}
              {t.kind === "custom" && (
                <>
                  <label className={c.field}>
                    <span className={c.lbl}>Peças a sugerir (opcional)</span>
                    <input
                      className={c.input}
                      value={t.search ?? ""}
                      placeholder="fato executivo com saia · vestido longo convidada"
                      onChange={(e) => setTopic(edit, { search: e.target.value || undefined })}
                    />
                    <span className={c.help}>Escreva como uma cliente escreveria: tipo, ocasião, cor. O assistente mostra as peças do site que servem, com foto e preço.</span>
                  </label>
                  <label className={c.field}>
                    <span className={c.lbl}>Pergunta para perceber o que a cliente quer (opcional)</span>
                    <input
                      className={c.input}
                      value={t.ask?.question ?? ""}
                      placeholder="O que prefere?"
                      onChange={(e) => setTopic(edit, { ask: e.target.value ? { question: e.target.value, options: t.ask?.options ?? [] } : undefined })}
                    />
                  </label>
                  {t.ask && (
                    <label className={c.field}>
                      <span className={c.lbl}>Botões de resposta (um por linha: Texto do botão = peças)</span>
                      <textarea
                        className={c.input}
                        rows={4}
                        value={t.ask.options.map((o) => (o.search ? `${o.label} = ${o.search}` : o.label)).join("\n")}
                        placeholder={"Fato com saia = fato executivo com saia\nVestido = vestido executivo"}
                        onChange={(e) =>
                          setTopic(edit, {
                            ask: {
                              question: t.ask!.question,
                              options: e.target.value
                                .split("\n")
                                .map((l) => l.split("="))
                                .filter(([label]) => label.trim())
                                .slice(0, 8)
                                .map(([label, search]) => (search?.trim() ? { label: label.trim(), search: search.trim() } : { label: label.trim() })),
                            },
                          })
                        }
                      />
                      <span className={c.help}>Sem “= peças”, o botão envia o texto como se a cliente o escrevesse.</span>
                    </label>
                  )}
                  {t.learned && <span className={c.help}>Aprendida com uma resposta da equipa em {t.learned.split("-").reverse().join("-")}. Responde quando a pergunta tem todas as palavras.</span>}
                </>
              )}
              <div className={c.row} style={{ gap: 18 }}>
                <label className={c.check}>
                  <input type="checkbox" checked={t.site} onChange={() => setTopic(edit, { site: !t.site })} />
                  Site
                </label>
                <label className={c.check}>
                  <input type="checkbox" checked={t.whatsapp} onChange={() => setTopic(edit, { whatsapp: !t.whatsapp })} />
                  WhatsApp
                </label>
              </div>
              <div className={c.end} style={{ justifyContent: "space-between" }}>
                <button
                  type="button"
                  className={c.textBtn}
                  data-tone="bad"
                  onClick={() => {
                    if (!window.confirm(`Apagar a pergunta ${t.name}?`)) return;
                    patch({ topics: s.topics.filter((_, j) => j !== edit) });
                    setEdit(null);
                  }}
                >
                  Apagar pergunta
                </button>
                <button type="button" className={`${c.btnPrimary} ${c.sm}`} onClick={() => setEdit(null)}>
                  Feito
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {reply && (
        <div className={c.modalBack} onClick={(e) => e.target === e.currentTarget && setReply(null)}>
          <div className={c.modal} role="dialog" aria-modal="true" aria-label={`Responder · ${reply.who}`} style={{ width: 760 }}>
            <div className={c.panelH}>
              <h3>
                {reply.clientHref ? (
                  <Link href={reply.clientHref} className={c.clientLink} title="Abrir a ficha da cliente">
                    {reply.who}
                  </Link>
                ) : (
                  reply.who
                )}
              </h3>
              <button type="button" className={c.icoBtn} onClick={() => setReply(null)} aria-label="Fechar">
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className={c.panelB}>
              <div style={{ maxHeight: 320, overflowY: "auto", display: "flex", flexDirection: "column-reverse", gap: 8, background: "var(--surface)", padding: 12 }}>
                {[...reply.messages].reverse().map((m) => (
                  <div
                    key={m.id}
                    className={c.small}
                    style={{
                      alignSelf: m.from === "customer" ? "flex-start" : "flex-end",
                      maxWidth: "85%",
                      padding: "8px 11px",
                      borderRadius: 12,
                      background: m.from === "customer" ? "var(--raised, #fff)" : m.from === "team" ? "var(--contrast)" : "transparent",
                      color: m.from === "team" ? "var(--on-contrast)" : undefined,
                      border: m.from === "bot" ? "1px dashed var(--line)" : "1px solid var(--line)",
                      whiteSpace: "pre-line",
                    }}
                  >
                    {m.from === "bot" && <span className={c.xsMuted}>Assistente · </span>}
                    {m.text}
                    <br />
                    <span className={c.xsMuted} style={{ color: m.from === "team" ? "inherit" : undefined, opacity: m.from === "team" ? 0.7 : undefined }}>
                      {stamp(m.at)}
                    </span>
                  </div>
                ))}
              </div>
              <label className={c.field}>
                <span className={c.lbl}>Resposta</span>
                <textarea className={c.input} rows={6} style={{ minHeight: 140, resize: "vertical" }} value={text} onChange={(e) => setText(e.target.value)} />
                <span className={c.help}>{reply.channel === "whatsapp" ? (props.waReady ? "Vai pelo WhatsApp da loja." : "Abre a app WhatsApp com o texto, para enviar.") : "Aparece na janela do chat da cliente."}</span>
              </label>
              <div className={c.field}>
                <span className={c.lbl}>Sugerir peças (opcional)</span>
                <span className={c.row} style={{ gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="button" className={c.textBtn} onClick={() => browseTo("", [])}>
                    Início
                  </button>
                  {path.map((p, i) => (
                    <button key={`${p}-${i}`} type="button" className={c.textBtn} onClick={() => browseTo(path.slice(0, i + 1).join(" "), path.slice(0, i + 1))}>
                      › {p}
                    </button>
                  ))}
                </span>
                {!!found?.chips.length && (
                  <span className={c.row} style={{ gap: 6, flexWrap: "wrap" }}>
                    {found.chips.map((ch) => (
                      <button key={ch} type="button" className={`${c.btn} ${c.xs}`} disabled={pending} onClick={() => browseTo([...path, ch].join(" "), [...path, ch])}>
                        {ch}
                      </button>
                    ))}
                  </span>
                )}
                <span className={c.row} style={{ gap: 8 }}>
                  <input className={c.input} style={{ flex: 1 }} value={search} placeholder="ou escreva: fato executivo com saia preto M" onChange={(e) => setSearch(e.target.value)} />
                  <button type="button" className={`${c.btn} ${c.sm}`} disabled={!search.trim() || pending} onClick={() => browseTo(search, [search])}>
                    Ver peças
                  </button>
                </span>
                {found?.text && <span className={c.help}>{found.text}</span>}
                {!!found?.cards.length && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, maxHeight: 320, overflowY: "auto" }}>
                    {found.cards.map((p) => {
                      const on = picked.includes(p.slug);
                      return (
                        <label
                          key={p.slug}
                          className={c.xsMuted}
                          style={{ width: 112, display: "flex", flexDirection: "column", gap: 4, padding: 6, border: `1px solid ${on ? "var(--contrast)" : "var(--line)"}`, borderRadius: 8, cursor: "pointer", color: "var(--ink)" }}
                        >
                          <span style={{ position: "relative", display: "block" }}>
                            {p.image ? (
                              <Image src={p.image} alt="" width={98} height={124} sizes="98px" style={{ width: 98, height: 124, objectFit: "cover", borderRadius: 4, display: "block" }} />
                            ) : (
                              <span style={{ display: "block", width: 98, height: 124, background: "var(--surface)" }} />
                            )}
                            <input
                              type="checkbox"
                              checked={on}
                              aria-label={`Enviar ${p.title}`}
                              style={{ position: "absolute", top: 6, left: 6 }}
                              onChange={() => setPicked(on ? picked.filter((x) => x !== p.slug) : picked.length < 8 ? [...picked, p.slug] : picked)}
                            />
                          </span>
                          {p.title}
                          <b style={{ fontWeight: 500 }}>{p.price}</b>
                        </label>
                      );
                    })}
                  </div>
                )}
                <span className={c.help}>
                  {picked.length
                    ? `${picked.length} marcada${picked.length > 1 ? "s" : ""} (até 8): vão com a resposta, com foto e preço.`
                    : "Clique para descer até à peça, cor ou tamanho. Marque as que quer enviar; sem marcar, vão as 4 primeiras."}
                </span>
              </div>
              <label className={c.check}>
                <input type="checkbox" checked={teach} onChange={() => setTeach(!teach)} />
                Ensinar ao assistente: da próxima vez responde sozinho a esta pergunta
              </label>
              {teach && (
                <label className={c.field}>
                  <span className={c.lbl}>Palavras da pergunta (todas têm de aparecer)</span>
                  <input className={c.input} value={words} onChange={(e) => setWords(e.target.value)} placeholder="arranjos · flores" />
                  <span className={c.help}>Fica em Perguntas e respostas, marcada “Aprendida”, onde se pode corrigir ou desligar.</span>
                </label>
              )}
              <div className={c.end} style={{ justifyContent: "space-between" }}>
                <button
                  type="button"
                  className={c.textBtn}
                  onClick={() =>
                    start(async () => {
                      if (!reply.waiting) return setReply(null);
                      const r = await closeChatAction(reply.id);
                      setRes(r);
                      if (r.ok) {
                        setInbox(inbox.filter((x) => x.id !== reply.id));
                        setAll(all.map((x) => (x.id === reply.id ? { ...x, waiting: false } : x)));
                        setReply(null);
                      }
                    })
                  }
                >
                  {reply.waiting ? "Fechar sem responder" : "Fechar"}
                </button>
                <button
                  type="button"
                  className={`${c.btnPrimary} ${c.sm}`}
                  disabled={pending || !text.trim()}
                  onClick={() =>
                    start(async () => {
                      const keywords = words
                        .split(/[·,;]/)
                        .map((w) => w.trim())
                        .filter(Boolean);
                      const asked = [...reply.messages].reverse().find((m) => m.from === "customer")?.text ?? "";
                      const r = await replyChatAction(reply.id, text, {
                        search: search.trim() || undefined,
                        slugs: picked.length ? picked : undefined,
                        learn: teach && keywords.length ? { name: asked.slice(0, 80) || keywords.join(" · "), keywords } : undefined,
                      });
                      setRes(r);
                      if (r.ok) {
                        if ("whatsappUrl" in r && r.whatsappUrl) window.open(r.whatsappUrl, "_blank", "noopener");
                        // EN: The learned question joins the list (already saved). PT: A pergunta aprendida entra na lista.
                        const learned = "learned" in r ? r.learned : null;
                        if (learned) setS((x) => ({ ...x, topics: [...x.topics, learned] }));
                        setInbox(inbox.filter((x) => x.id !== reply.id));
                        const now = new Date().toISOString();
                        setAll(all.map((x) => (x.id === reply.id ? { ...x, waiting: false, at: now, messages: [...x.messages, { id: `t-${now}`, from: "team" as const, text, at: now }] } : x)));
                        setReply(null);
                      }
                    })
                  }
                >
                  Responder
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
