"use client"

// Ajustes · Conectar IA (flag `mcp`): URL del conector MCP, apps conectadas y tokens personales.
// Las instrucciones por cliente siguen en /settings/conectar-ia y en docs/mcp.md.

import { Pill } from "@/components/coach-ui"
import { scopesSummary } from "@/lib/mcp-scopes"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import "./mcp.css"

function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—"
  return new Date(value).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" })
}

function CopyPill({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Pill
      variant={copied ? "active" : "neutral"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        } catch { /* se puede seleccionar a mano */ }
      }}
    >
      {copied ? "Copiado" : label}
    </Pill>
  )
}

function UrlBox() {
  const { data: info, isError } = trpc.mcp.connectionInfo.useQuery(undefined, { staleTime: Infinity })
  return (
    <div className="cu-mcp-box">
      <h3 className="cu-mcp-h3">URL del conector</h3>
      <p className="cu-ajustes-p">Pégala en tu asistente de IA (Claude, ChatGPT…) para que use tus datos de Atleta.</p>
      {isError ? (
        <p className="cu-mcp-err" role="alert">No se pudo leer la URL.</p>
      ) : (
        <div className="cu-mcp-url">
          <pre className="cu-mcp-code">{info?.mcpUrl ?? "Cargando…"}</pre>
          {info && <CopyPill value={info.mcpUrl} label="Copiar URL" />}
        </div>
      )}
      <div>
        <Pill href="/settings/conectar-ia">Ver instrucciones por cliente</Pill>
      </div>
    </div>
  )
}

function ConnectedApps() {
  const utils = trpc.useUtils()
  const { data: apps, isLoading, isError } = trpc.mcp.listConnectedApps.useQuery()
  const revoke = trpc.mcp.revokeApp.useMutation({ onSuccess: () => utils.mcp.listConnectedApps.invalidate() })
  return (
    <div className="cu-mcp-box">
      <h3 className="cu-mcp-h3">Apps conectadas</h3>
      {isLoading && <p className="cu-mcp-hint">Cargando…</p>}
      {isError && <p className="cu-mcp-err" role="alert">No se pudieron leer las apps conectadas.</p>}
      {apps && apps.length === 0 && <p className="cu-mcp-hint">Ninguna app conectada todavía.</p>}
      {apps && apps.length > 0 && (
        <ul className="cu-mcp-list" data-stagger>
          {apps.map((app) => {
            const name = app.name?.trim() || "App sin nombre"
            return (
              <li key={app.clientId} className="cu-mcp-item">
                <div>
                  <div className="cu-mcp-name">{name}</div>
                  <div className="cu-mcp-meta">{scopesSummary(app.scopes)} · Conectada el {formatDate(app.connectedAt)}</div>
                </div>
                <Pill
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (window.confirm(`¿Desconectar ${name}? Dejará de tener acceso a tu cuenta.`)) revoke.mutate({ clientId: app.clientId })
                  }}
                >
                  Desconectar
                </Pill>
              </li>
            )
          })}
        </ul>
      )}
      {revoke.isError && <p className="cu-mcp-err" role="alert">{revoke.error.message}</p>}
    </div>
  )
}

const EXPIRY = [
  { value: "30", label: "30 días" },
  { value: "90", label: "90 días" },
  { value: "365", label: "1 año" },
  { value: "never", label: "Nunca" },
] as const
type Expiry = (typeof EXPIRY)[number]["value"]

function CreateTokenForm({ onCreated, onCancel }: { onCreated: (token: string) => void; onCancel: () => void }) {
  const utils = trpc.useUtils()
  const [name, setName] = useState("")
  const [write, setWrite] = useState(true)
  const [expiry, setExpiry] = useState<Expiry>("90")
  const create = trpc.mcp.createToken.useMutation({
    onSuccess: (res) => {
      void utils.mcp.listTokens.invalidate()
      onCreated(res.token)
    },
  })
  return (
    <form
      className="cu-mcp-form"
      onSubmit={(e) => {
        e.preventDefault()
        create.mutate({
          name: name.trim(),
          scopes: write ? ["atleta:read", "atleta:write"] : ["atleta:read"],
          expiresInDays: expiry === "never" ? null : (Number(expiry) as 30 | 90 | 365),
        })
      }}
    >
      <input
        required
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Nombre, p. ej. Claude Code en mi laptop"
        aria-label="Nombre del token"
        className="cu-mcp-input"
      />
      <div className="cu-zonas-row" role="group" aria-label="Permisos">
        <span className="cu-zonas-label">Permisos</span>
        <Pill variant={write ? "active" : "neutral"} onClick={() => setWrite(true)}>Lectura y escritura</Pill>
        <Pill variant={!write ? "active" : "neutral"} onClick={() => setWrite(false)}>Solo lectura</Pill>
      </div>
      <div className="cu-zonas-row" role="group" aria-label="Vencimiento">
        <span className="cu-zonas-label">Vence en</span>
        {EXPIRY.map((o) => (
          <Pill key={o.value} variant={expiry === o.value ? "active" : "neutral"} onClick={() => setExpiry(o.value)}>{o.label}</Pill>
        ))}
      </div>
      {create.isError && <p className="cu-mcp-err" role="alert">{create.error.message}</p>}
      <div className="cu-zonas-row">
        <button type="submit" className="cu-pill cu-pill-cta" disabled={create.isPending || !name.trim()}>
          {create.isPending ? "Creando…" : "Crear token"}
        </button>
        <Pill onClick={onCancel}>Cancelar</Pill>
      </div>
    </form>
  )
}

function PersonalTokens() {
  const utils = trpc.useUtils()
  const { data: tokens, isLoading, isError } = trpc.mcp.listTokens.useQuery()
  const revoke = trpc.mcp.revokeToken.useMutation({ onSuccess: () => utils.mcp.listTokens.invalidate() })
  const [creating, setCreating] = useState(false)
  const [newToken, setNewToken] = useState<string | null>(null)
  const now = Date.now()
  return (
    <div className="cu-mcp-box">
      <h3 className="cu-mcp-h3">Tokens personales</h3>
      <p className="cu-ajustes-p">Para clientes que no inician sesión por su cuenta (Claude Code con --header, mcp-remote o scripts).</p>

      {newToken && (
        <div className="cu-mcp-form">
          <strong>Copia tu token ahora: no lo volverás a ver.</strong>
          <div className="cu-mcp-url">
            <pre className="cu-mcp-code">{newToken}</pre>
            <CopyPill value={newToken} label="Copiar token" />
          </div>
          <p className="cu-mcp-hint">Trátalo como una contraseña. Si se filtra, revócalo aquí.</p>
          <div><Pill onClick={() => setNewToken(null)}>Listo, ya lo copié</Pill></div>
        </div>
      )}

      {isLoading && <p className="cu-mcp-hint">Cargando…</p>}
      {isError && <p className="cu-mcp-err" role="alert">No se pudieron leer los tokens.</p>}
      {tokens && tokens.length === 0 && !creating && <p className="cu-mcp-hint">Aún no tienes tokens personales.</p>}
      {tokens && tokens.length > 0 && (
        <ul className="cu-mcp-list" data-stagger>
          {tokens.map((t) => {
            const expired = !!t.expiresAt && new Date(t.expiresAt).getTime() <= now
            return (
              <li key={t.id} className="cu-mcp-item">
                <div>
                  <div className="cu-mcp-name">{t.name}{expired && " · Vencido"}</div>
                  <div className="cu-mcp-meta">
                    {t.prefix}… · {scopesSummary(t.scopes)} · Último uso: {formatDate(t.lastUsedAt)} ·{" "}
                    {t.expiresAt ? `${expired ? "Venció" : "Vence"} ${formatDate(t.expiresAt)}` : "No vence"}
                  </div>
                </div>
                <Pill
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (window.confirm(`¿Revocar el token «${t.name}»? Las apps que lo usen dejarán de funcionar.`)) revoke.mutate({ id: t.id })
                  }}
                >
                  Revocar
                </Pill>
              </li>
            )
          })}
        </ul>
      )}

      {creating ? (
        <CreateTokenForm onCreated={(token) => { setNewToken(token); setCreating(false) }} onCancel={() => setCreating(false)} />
      ) : (
        <div><Pill onClick={() => setCreating(true)}>Crear token</Pill></div>
      )}
    </div>
  )
}

export function McpSection() {
  return (
    <>
      <h2 className="cu-ajustes-h">Conectar IA</h2>
      <p className="cu-ajustes-p">
        Conecta Atleta con Claude, ChatGPT u otro asistente compatible con MCP. El asistente usa tus mismos permisos.
      </p>
      <UrlBox />
      <ConnectedApps />
      <PersonalTokens />
    </>
  )
}
