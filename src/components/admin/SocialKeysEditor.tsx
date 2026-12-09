"use client";

import { useState, useTransition } from "react";
import { saveSocialAction } from "@/app/gestao/actions/settings";
import { Icon } from "@/components/ui/Icon";
import type { SocialAdminView, SocialProvider } from "@/server/auth/social";
import c from "./AdminV3.module.css";
import k from "./Collections.module.css";
import d3 from "./Dashboard.module.css";

/**
 * EN: Gestão → Definições → "Entrar com Google e Facebook". The keys of the developer apps: the owner tests with her
 *     own now and puts Eterna's at hand-over (Client ID / App ID + secret). The secret is never shown back, only its
 *     last 4 characters; leaving it empty keeps the saved one.
 * PT: Gestão → Definições → "Entrar com Google e Facebook". As chaves das aplicações de programador: a dona testa já
 *     com as suas e põe as da Eterna na entrega. O segredo nunca volta a aparecer, só os últimos 4 caracteres; deixar
 *     o campo vazio mantém o guardado.
 */

const INFO: Record<SocialProvider, { name: string; idLabel: string; secretLabel: string; console: string; consoleName: string }> = {
  google: {
    name: "Google",
    idLabel: "Client ID",
    secretLabel: "Client secret",
    console: "https://console.cloud.google.com/apis/credentials",
    consoleName: "Google Cloud → APIs e serviços → Credenciais (ID do cliente OAuth · aplicação Web)",
  },
  facebook: {
    name: "Facebook",
    idLabel: "App ID",
    secretLabel: "App secret",
    console: "https://developers.facebook.com/apps",
    consoleName: "Meta for Developers → a aplicação → Facebook Login → Definições",
  },
};

function ProviderPanel({ view, origins, editable }: { view: SocialAdminView; origins: string[]; editable: boolean }) {
  const info = INFO[view.provider];
  const [on, setOn] = useState(view.on);
  const [id, setId] = useState(view.id);
  const [secret, setSecret] = useState("");
  const [secretEnd, setSecretEnd] = useState(view.secretEnd);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState<string | null>(null);

  const save = (clear = false) =>
    start(async () => {
      const out = await saveSocialAction({ provider: view.provider, on: clear ? false : on, id: clear ? "" : id, secret: clear ? "" : secret, clear });
      setMsg({ ok: out.ok, text: out.message ?? "" });
      if (out.ok) {
        if (clear) {
          setOn(false);
          setId("");
          setSecretEnd(null);
        } else if (secret.trim()) setSecretEnd(secret.trim().slice(-4));
        setSecret("");
      }
    });

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(text);
    window.setTimeout(() => setCopied(null), 1600);
  };

  const ready = on && !!id && !!secretEnd;
  return (
    <section className={d3.panel}>
      <div className={d3.panelHead}>
        <h2>Entrar com {info.name}</h2>
        <span className={c.st} data-tone={ready ? "ok" : undefined}>
          {ready ? "Ligado" : "Desligado"}
        </span>
      </div>
      <fieldset disabled={!editable || pending} className={k.body} style={{ border: 0, margin: 0, minWidth: 0 }}>
        <label className={c.toggleRow}>
          <button type="button" role="switch" aria-checked={on} aria-label={`Botão “Continuar com ${info.name}” no site`} className={c.toggle} onClick={() => setOn(!on)} />
          <span>Botão “Continuar com {info.name}” no site</span>
        </label>
        <label className={c.field}>
          <span className={c.lbl}>{info.idLabel}</span>
          <input className={c.input} value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <label className={c.field}>
          <span className={c.lbl}>{info.secretLabel}</span>
          <input
            className={c.input}
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="new-password"
            placeholder={secretEnd ? `Guardado · termina em ${secretEnd} (vazio = manter)` : "Ainda não guardado"}
          />
        </label>
        <div className={c.field}>
          <span className={c.lbl}>Endereço de regresso (colar na consola do {info.name})</span>
          {origins.map((o) => {
            const uri = `${o}/api/v1/auth/customer/oauth/${view.provider}/callback`;
            return (
              <span key={o} className={c.row} style={{ gap: 8, alignItems: "center" }}>
                <code className={c.small} style={{ wordBreak: "break-all", flex: 1 }}>
                  {uri}
                </code>
                <button type="button" className={`${c.btn} ${c.xs}`} onClick={() => copy(uri)} disabled={false}>
                  {copied === uri ? "Copiado" : "Copiar"}
                </button>
              </span>
            );
          })}
        </div>
        <div className={c.note}>
          <Icon name="info" size={16} />
          <span className={c.small}>
            Onde criar: <a href={info.console} target="_blank" rel="noreferrer">{info.consoleName}</a>. Para entregar à cliente basta trocar o {info.idLabel}{" "}
            e o segredo pelos da conta da Eterna e guardar.
          </span>
        </div>
        <span className={c.row} style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className={`${c.btnPrimary} ${c.sm}`} onClick={() => save(false)}>
            Guardar
          </button>
          {(view.id || secretEnd) && (
            <button type="button" className={`${c.btn} ${c.sm}`} onClick={() => save(true)}>
              Apagar chaves
            </button>
          )}
          {msg && (
            <span role={msg.ok ? "status" : "alert"} className={msg.ok ? c.ok : c.err}>
              {msg.text}
            </span>
          )}
        </span>
      </fieldset>
    </section>
  );
}

export function SocialKeysEditor({ views, origins, editable }: { views: SocialAdminView[]; origins: string[]; editable: boolean }) {
  return (
    <div className={k.cols} style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", alignItems: "start", marginTop: 24 }}>
      {views.map((v) => (
        <ProviderPanel key={v.provider} view={v} origins={origins} editable={editable} />
      ))}
    </div>
  );
}
