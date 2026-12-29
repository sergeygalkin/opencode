/** @jsxImportSource @opentui/solid */
// Плагин OpenCode: загрузка сервера Strata (TUI-часть).
//
// Опрашивает /metrics раз в intervalMs и показывает в футере
// CPU / GPU / VRAM / температуру. Если сервер недоступен —
// «strata: offline» серым.
//
// Настройки — config.json рядом с плагином (см. index.ts).

import { Plugin } from "@opencode/plugin/tui"
import { createSignal } from "solid-js"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

type Config = { url: string; apiKey: string; intervalMs: number; timeoutMs: number }

const DEFAULTS: Config = {
  url: "http://127.0.0.1:8080/metrics",
  apiKey: "",
  intervalMs: 5000,
  timeoutMs: 2500,
}

const COLORS = {
  low: "#89b4fa",
  mid: "#f9e2af",
  high: "#f38ba8",
  off: "#7f849c",
}

function loadConfig(): Config {
  const candidates = [
    fileURLToPath(new URL("./config.json", import.meta.url)),
    `${process.env.HOME ?? ""}/.config/opencode/plugins/strata-load/config.json`,
  ]
  for (const path of candidates) {
    if (!path || path === "/") continue
    try {
      return { ...DEFAULTS, ...JSON.parse(readFileSync(path, "utf8")) }
    } catch {
      // Пробуем следующий кандидат.
    }
  }
  return DEFAULTS
}

async function fetchMetrics(cfg: Config): Promise<Record<string, unknown>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs)
  try {
    const res = await fetch(cfg.url, {
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {},
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as Record<string, unknown>
  } finally {
    clearTimeout(timer)
  }
}

function format(m: Record<string, unknown>): { text: string; fg: string } {
  const hw = (m.hardware ?? {}) as Record<string, number>
  const parts: string[] = []
  const cpu = typeof hw.cpu === "number" ? hw.cpu : null
  const gpu = typeof hw.gpu_util === "number" ? hw.gpu_util : null
  const vramUsed = typeof hw.gpu_mem_used === "number" ? hw.gpu_mem_used / 1024 ** 3 : null
  const vramTotal = typeof hw.gpu_mem_total === "number" ? hw.gpu_mem_total / 1024 ** 3 : null
  const temp = typeof hw.gpu_temp === "number" ? hw.gpu_temp : null
  if (cpu !== null) parts.push(`CPU ${cpu.toFixed(0)}%`)
  if (gpu !== null) parts.push(`GPU ${gpu.toFixed(0)}%`)
  if (vramUsed !== null && vramTotal !== null && vramTotal > 0)
    parts.push(`VRAM ${vramUsed.toFixed(1)}/${vramTotal.toFixed(1)}G`)
  if (temp !== null) parts.push(`${temp.toFixed(0)}°C`)
  if (parts.length === 0) throw new Error("no hardware metrics")
  // Цвет по вычислительной нагрузке: CPU/GPU util.
  // VRAM не участвует — это объём, а не загрузка (всегда ~90%+).
  const peak = Math.max(cpu ?? 0, gpu ?? 0)
  const fg = peak >= 80 ? COLORS.high : peak >= 30 ? COLORS.mid : COLORS.low
  return { text: `⚡ ${parts.join(" · ")}`, fg }
}

export default Plugin.define({
  id: "strata-load-tui",
  setup(context) {
    const cfg = loadConfig()
    const [line, setLine] = createSignal("strata: …")
    const [color, setColor] = createSignal(COLORS.off)

    let busy = false
    const poll = async () => {
      if (busy) return
      busy = true
      try {
        const metrics = await fetchMetrics(cfg)
        const view = format(metrics)
        setLine(view.text)
        setColor(view.fg)
      } catch {
        setLine("strata: offline")
        setColor(COLORS.off)
      } finally {
        busy = false
      }
    }

    void poll()
    const timer = setInterval(() => void poll(), cfg.intervalMs)

    for (const target of ["home.footer.status", "prompt.footer.status"]) {
      context.ui.slot({
        append: target,
        render: () => <text fg={color()}>{line()}</text>,
      })
    }

    return () => clearInterval(timer)
  },
})