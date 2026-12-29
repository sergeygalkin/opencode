// Плагин OpenCode: загрузка сервера Strata (server-часть).
//
// Регистрирует инструмент strata_load — агент может запросить текущую
// загрузку Strata: CPU, GPU util, VRAM, температура, tok/s.
// Если сервер недоступен — возвращает "Strata: offline".
//
// Настройки — config.json рядом с плагином:
//   url        адрес /metrics (по умолчанию http://127.0.0.1:8080/metrics)
//   apiKey     Bearer-ключ Strata
//   timeoutMs  таймаут запроса (по умолчанию 2500)

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

type Config = { url: string; apiKey: string; timeoutMs: number }

const DEFAULTS: Config = {
  url: "http://127.0.0.1:8080/metrics",
  apiKey: "",
  timeoutMs: 2500,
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

export async function fetchMetrics(cfg: Config): Promise<Record<string, unknown>> {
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

const GiB = (bytes: number): string => (bytes / 1024 ** 3).toFixed(1)

export function summarize(m: Record<string, unknown>): string {
  const hw = (m.hardware ?? {}) as Record<string, number>
  const live = (m.live ?? {}) as Record<string, unknown>
  const parts: string[] = []
  if (typeof hw.cpu === "number") parts.push(`CPU ${hw.cpu.toFixed(0)}%`)
  if (typeof hw.gpu_util === "number") parts.push(`GPU ${hw.gpu_util}%`)
  if (typeof hw.gpu_mem_used === "number" && typeof hw.gpu_mem_total === "number")
    parts.push(`VRAM ${GiB(hw.gpu_mem_used)}/${GiB(hw.gpu_mem_total)} GiB`)
  if (typeof hw.gpu_temp === "number") parts.push(`${hw.gpu_temp.toFixed(0)}°C`)
  if (typeof live.state === "string") parts.push(`state: ${live.state}`)
  const tps = typeof live.tok_s === "number" ? live.tok_s : hw.tok_s
  if (typeof tps === "number" && tps > 0) parts.push(`${tps.toFixed(1)} tok/s`)
  if (parts.length === 0) throw new Error("no hardware metrics")
  return `Strata: ${parts.join(" · ")}`
}

export default {
  id: "strata-load",
  async setup(ctx: {
    tool: {
      transform(
        callback: (editor: {
          add(definition: Record<string, unknown>): void
        }) => void | Promise<void>,
      ): Promise<unknown>
    }
  }) {
    const cfg = loadConfig()
    await ctx.tool.transform((editor) => {
      editor.add({
        name: "strata_load",
        description:
          "Текущая загрузка сервера Strata: CPU, GPU utilization, VRAM, температура, tokens/s. Возвращает 'Strata: offline', если сервер недоступен.",
        input: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
        execute: async () => {
          try {
            const metrics = await fetchMetrics(cfg)
            return { content: summarize(metrics) }
          } catch {
            return { content: "Strata: offline" }
          }
        },
      })
    })
  },
}