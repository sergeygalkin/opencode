// OpenCode plugin: Strata server load (server part).
//
// Registers the strata_load tool — the agent can ask for the current
// Strata load: CPU, GPU util, VRAM, temperature, tok/s.
// If the server is unreachable, returns "Strata: offline".
//
// Settings live in config.json next to the plugin:
//   url         the /metrics address (default http://127.0.0.1:8080/metrics)
//   apiKey      Strata Bearer key
//   intervalMs  polling interval for the GUI part (default 5000)
//   timeoutMs   request timeout (default 2500)
//
// The GUI part (gui/init.ts) receives data via the strata-load.get_status
// RPC method: the server polls /metrics with its own config.json and
// returns normalized metrics plus the address it polls, so the GUI part
// does not depend on reading files on the Desktop machine.

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

type Config = { url: string; apiKey: string; intervalMs: number; timeoutMs: number }

const DEFAULTS: Config = {
  url: "http://127.0.0.1:8080/metrics",
  apiKey: "",
  intervalMs: 5000,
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
      // Try the next candidate.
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

const num = (v: unknown): number | null => (typeof v === "number" ? v : null)

// Normalized metrics for the GUI part (its Metrics type matches this).
export function pick(m: Record<string, unknown>) {
  const hw = (m.hardware ?? {}) as Record<string, unknown>
  const live = (m.live ?? {}) as Record<string, unknown>
  const tps = num(live.tok_s) ?? num(hw.tok_s)
  return {
    cpu: num(hw.cpu),
    gpu: num(hw.gpu_util),
    vramUsed: num(hw.gpu_mem_used),
    vramTotal: num(hw.gpu_mem_total),
    temp: num(hw.gpu_temp),
    tokS: tps !== null && tps > 0 ? tps : null,
    state: typeof live.state === "string" ? live.state : null,
  }
}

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
    rpc?: {
      register(
        definition: {
          id: string
          methods: Record<
            string,
            { input: Record<string, unknown>; output: Record<string, unknown> }
          >
          events: Record<string, unknown>
        },
        handlers: Record<string, (input: unknown, context: unknown) => Promise<unknown>>,
      ): Promise<unknown>
    }
  }) {
    const cfg = loadConfig()
    await ctx.tool.transform((editor) => {
      editor.add({
        name: "strata_load",
        description:
          "Current load of the Strata server: CPU, GPU utilization, VRAM, temperature, tokens/s. Returns 'Strata: offline' when the server is unreachable.",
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
    // RPC for the GUI part (OpenCode Desktop): Server.RpcAsync("strata-load", "get_status").
    if (ctx.rpc) {
      await ctx.rpc.register(
        {
          id: "strata-load",
          methods: {
            get_status: { input: {}, output: {} },
          },
          events: {},
        },
        {
          get_status: async () => {
            try {
              const metrics = await fetchMetrics(cfg)
              return {
                url: cfg.url,
                intervalMs: cfg.intervalMs,
                online: true,
                error: "",
                metrics: pick(metrics),
              }
            } catch (e) {
              return {
                url: cfg.url,
                intervalMs: cfg.intervalMs,
                online: false,
                error: e instanceof Error ? e.message : String(e),
                metrics: null,
              }
            }
          },
        },
      )
    }
  },
}