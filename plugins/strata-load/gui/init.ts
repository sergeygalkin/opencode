// OpenCode plugin: Strata server load (GUI part, OpenCode Desktop).
//
// Data comes from the server part via RPC (strata-load.get_status):
// the server part polls GET /metrics with its own config.json and returns
// normalized metrics plus the address it polls. The GUI part only renders
// and re-polls every intervalMs (from the response; set in the server
// part's config.json or in the plugin entry's options in opencode.json(c)).
//
// Shows:
//  - a titlebar item: "⚡ CPU n% · GPU n%" or "strata: offline";
//  - a "Strata" panel with CPU/GPU/VRAM progress bars, temperature and tok/s;
//  - a palette command "Strata: Toggle panel".
//
// Contract: https://opencode.ai/docs/build/plugins/gui/ (contract 1.22).

import plugin from "@opencode/plugin"
import ui from "@opencode/ui"

type Metrics = {
  cpu: number | null
  gpu: number | null
  vramUsed: number | null
  vramTotal: number | null
  temp: number | null
  tokS: number | null
  state: string | null
}

// The server part's answer (RPC strata-load.get_status).
type Status = {
  url?: string
  intervalMs?: number
  online?: boolean
  error?: string
  metrics?: Metrics | null
}

const DEFAULT_INTERVAL_MS = 5000

const GiB = (bytes: number): string => (bytes / 1024 ** 3).toFixed(1)

// Same steps as in the TUI: <30 — blue (accent), 30–79 — yellow, ≥80 — red.
// The colour follows the peak compute load (max CPU/GPU); VRAM does not count.
const tone = (v: number | null): "accent" | "warning" | "danger" => {
  if (v === null) return "accent"
  if (v >= 80) return "danger"
  if (v >= 30) return "warning"
  return "accent"
}

export default plugin.defineWindow((ctx) => {
  const Layout = ctx.GetService("Layout")
  const Server = ctx.GetService("Server")
  const changed = ctx.CreateSignal()

  let pollUrl = "" // the address the server part polls (from the response)
  let intervalMs = DEFAULT_INTERVAL_MS
  // options of the plugin entry in opencode.json(c) — override the interval.
  const options = (ctx.options ?? {}) as { intervalMs?: number }
  if (typeof options.intervalMs === "number" && options.intervalMs > 0)
    intervalMs = options.intervalMs

  let metrics: Metrics | null = null
  let online = false
  let lastError = ""

  const peak = (): number | null =>
    metrics && (metrics.cpu !== null || metrics.gpu !== null)
      ? Math.max(metrics.cpu ?? 0, metrics.gpu ?? 0)
      : null

  const summary = (): string => {
    if (!metrics) return "strata: offline"
    const parts: string[] = []
    if (metrics.cpu !== null) parts.push(`CPU ${metrics.cpu.toFixed(0)}%`)
    if (metrics.gpu !== null) parts.push(`GPU ${metrics.gpu.toFixed(0)}%`)
    if (metrics.vramUsed !== null && metrics.vramTotal !== null)
      parts.push(`VRAM ${GiB(metrics.vramUsed)}/${GiB(metrics.vramTotal)}G`)
    if (metrics.temp !== null) parts.push(`${metrics.temp.toFixed(0)}°C`)
    return parts.length > 0 ? parts.join(" · ") : "strata: offline"
  }

  const refresh = async (): Promise<void> => {
    try {
      const res = await Server.RpcAsync<Status>("strata-load", "get_status", {})
      if (!res.ok) throw new Error(res.error ?? `HTTP ${res.status}`)
      const body = res.json
      if (!body || typeof body !== "object") throw new Error("empty response")
      // The server RPC endpoint (POST /api/rpc/<id>/<method>) wraps the
      // result in {output: ...}; also accept the unwrapped form.
      const s = ((body as { output?: Status }).output ?? body) as Status
      if (!s || typeof s !== "object") throw new Error("empty response")
      if (typeof s.url === "string") pollUrl = s.url
      if (typeof s.intervalMs === "number" && s.intervalMs > 0) intervalMs = s.intervalMs
      if (s.online && s.metrics) {
        metrics = s.metrics
        online = true
        lastError = ""
      } else {
        metrics = null
        online = false
        lastError = s.error ?? "strata: offline"
      }
    } catch (e) {
      online = false
      metrics = null
      lastError = e instanceof Error ? e.message : String(e)
    }
    changed.Fire()
  }

  // Palette command: open/close the panel.
  ctx.AddCommand({
    id: "toggle",
    title: "Strata: Toggle panel",
    description: "Show or hide the Strata server load panel",
    keywords: "strata load gpu cpu server",
    run: () => Layout.TogglePanel("strata"),
  })

  // Titlebar indicator; click — open the panel.
  ctx.AddTitlebarItem({
    id: "status",
    alwaysInTitlebar: true,
    show: () => ({
      label: `⚡ ${online ? summary() : "strata: offline"}`,
      title: "Strata server status",
    }),
    run: () => Layout.OpenPanel("strata"),
  })

  // Panel with the details.
  ctx.AddPanel({
    id: "strata",
    title: "Strata",
    description: "Strata server load: CPU, GPU, VRAM, temperature",
    render: (view, _props) => {
      const version = `${online}:${changed.Version()}`
      return view.Memo("strata-panel", version, () => {
        const rows: ReturnType<typeof ui.text>[] = []
        const label = (text: string) =>
          ui.text(text, Object.freeze({ size: 12, color: "text-weak" as const }))
        if (!online) {
          rows.push(label("Strata: offline"))
          if (lastError) rows.push(label(lastError))
          rows.push(label(`Polling: ${pollUrl || "(no answer from the server part)"}`))
          return ui.col({ w: "full", pad: 16, gap: 12, fill: "bg-base" }, rows)
        }
        const m = metrics!
        const bar = (name: string, value: number | null, t: "accent" | "warning" | "danger") => {
          if (value === null) {
            rows.push(label(`${name}: n/a`))
            return
          }
          rows.push(label(`${name}: ${value.toFixed(0)}%`))
          rows.push(
            ui.progressBar({ value, max: 100, tone: t, height: 6 }),
          )
        }
        const p = peak()
        const t = tone(p)
        bar("CPU", m.cpu, t)
        bar("GPU", m.gpu, t)
        if (m.vramUsed !== null && m.vramTotal !== null) {
          const pct = (m.vramUsed / m.vramTotal) * 100
          rows.push(
            label(`VRAM: ${GiB(m.vramUsed)} / ${GiB(m.vramTotal)} GiB`),
            ui.progressBar({ value: pct, max: 100, tone: t, height: 6 }),
          )
        }
        if (m.temp !== null) rows.push(label(`GPU temperature: ${m.temp.toFixed(0)} °C`))
        if (m.tokS !== null) rows.push(label(`Throughput: ${m.tokS.toFixed(1)} tok/s`))
        if (m.state) rows.push(label(`State: ${m.state}`))
        rows.push(label(`Polling: ${pollUrl}`))
        if (p !== null) rows.push(label(`Peak load: ${p.toFixed(0)}%`))
        return ui.col({ w: "full", pad: 16, gap: 8, fill: "bg-base" }, rows)
      })
    },
  })

  // Poll the server part via RPC.
  const start = async (): Promise<void> => {
    await refresh()
    while (!task.signal.aborted) {
      await task.wait(intervalMs / 1000)
      if (task.signal.aborted) break
      await refresh()
    }
  }
  task.spawn(start)
})