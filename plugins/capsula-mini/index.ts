// Плагин OpenCode: озвучивает события через колонку Capsula-mini.
//
// Слушает события сервера OpenCode: завершение/ошибку хода, запрос
// разрешения, вопрос ассистента (form) — и проговаривает их через
// tools/say: piper синтезирует WAV, по SSH он играется на колонке.
//
// Настройки — options в opencode.json:
//   script      путь к say.sh (по умолчанию ../../tools/say/say.sh
//               относительно плагина или $CAPSULA_SAY_SCRIPT)
//   ip          адрес колонки — передаётся say.sh как CAPSULA_IP
//   enabled     false — выключить озвучку
//   minSeconds  озвучивать, только если от начала запроса прошло
//               больше этого времени (по умолчанию 30)
//   debug       true — писать отладочный лог в /tmp/capsula-say-debug.log

import { fileURLToPath } from "node:url"

const DEFAULT_SCRIPT =
  process.env.CAPSULA_SAY_SCRIPT ??
  fileURLToPath(new URL("../../tools/say/say.sh", import.meta.url))

const DEFAULT_DEBUG_FILE = "/tmp/capsula-say-debug.log"
let debugFile = process.env.CAPSULA_SAY_DEBUG ?? ""

const MAX_LEN = 400
const DEFAULT_MIN_SECONDS = 30

// Плагин инстанцируется для каждого location в одном процессе, а события
// приходят всем экземплярам без поля location. Поэтому состояние общее —
// через globalThis: событие озвучивает только первый увидевший его экземпляр.
const shared = (globalThis.__capsulaSay ??= {
  startedAt: new Map(),
  seen: new Set(),
  seenOrder: [],
  agentSessions: new Set(),
})

// Отладочный лог: пишем, только если задан CAPSULA_SAY_DEBUG или
// опция debug: true.
import { appendFileSync } from "node:fs"

function debug(...args) {
  if (!debugFile) return
  try {
    appendFileSync(
      debugFile,
      `${new Date().toISOString()} pid=${process.pid} ${args.join(" ")}\n`,
    )
  } catch {}
}

const EVENT_TYPES = [
  "session.execution.started",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
  "permission.asked",
  "permission.replied",
  "form.created",
  "form.replied",
  "form.cancelled",
]

// ID сессии из события (у форм он лежит внутри form).
function sessionIDOf(event) {
  const data = event.data ?? {}
  if (event.type.startsWith("form.")) return data.form?.sessionID ?? data.sessionID
  return data.sessionID
}

// Запуск процесса без ожидания вывода; возвращает код выхода.
function runProcess(args, env) {
  if (typeof Bun !== "undefined") {
    return Bun.spawn(args, { stdout: "ignore", stderr: "ignore", env }).exited
  }
  return import("node:child_process").then(
    ({ spawn }) =>
      new Promise((resolve, reject) => {
        const proc = spawn(args[0], args.slice(1), { stdio: "ignore", env })
        proc.on("exit", resolve)
        proc.on("error", reject)
      }),
  )
}

// Сессии голосового агента колонки (micro_llm, title "micro_agent")
// работают через тот же сервер OpenCode — их события не должны
// переключать дисплей и озвучку.
async function isAgentSession(ctx, sessionID) {
  if (!sessionID) return false
  shared.agentSessions ??= new Set()
  if (shared.agentSessions.has(sessionID)) return true
  try {
    const result = await ctx.session.get({ sessionID })
    const info = result && result.data !== undefined ? result.data : result
    if (info && info.title === "micro_agent") {
      shared.agentSessions.add(sessionID)
      if (shared.agentSessions.size > 500) {
        shared.agentSessions.delete(shared.agentSessions.values().next().value)
      }
      return true
    }
  } catch (error) {
    console.error("capsula-say: не удалось прочитать сессию", error)
  }
  return false
}

// Готовим текст для озвучки: убираем разметку, схлопываем пробелы.
function clean(text) {
  return String(text ?? "")
    .replace(/```[\s\S]*?```/g, " [код] ")
    .replace(/[*_`#>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LEN)
}

const WAITING_PATTERNS = [
  /[?？]$/,
  /(ожидаю|жду|жди|дождись)[^.!?]{0,80}$/,
  /(подтвердите|напишит[её]|ответь|выбер[её]т?е?)[^.!?]{0,80}$/,
  /(^|\s)(да|yes)(\s*[/|-]\s*(нет|no)|(\s*,?\s*)или\s*(нет|no))[^.!?]{0,40}$/i,
]

// Ждёт ли ассистент ответа: последнее его сообщение заканчивается
// вопросом, формой выбора или просьбой подтвердить.
async function waitsForAnswer(ctx, sessionID) {
  try {
    const result = await ctx.session.context({ sessionID })
    const messages = Array.isArray(result) ? result : (result?.data ?? [])
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i]
      if (!message || message.type !== "assistant") continue
      const text = (message.content ?? [])
        .filter((part) => part && part.type === "text" && typeof part.text === "string")
        .map((part) => part.text)
        .join(" ")
      const trimmed = text.replace(/[`*_>#\s]+$/g, "").trim()
      return WAITING_PATTERNS.some((pattern) => pattern.test(trimmed))
    }
  } catch (error) {
    console.error("capsula-say: не удалось прочитать контекст", error)
  }
  return false
}

// Какое событие озвучивать и что сказать.
async function speechFor(ctx, event, asks = false) {
  const data = event.data ?? {}
  switch (event.type) {
    case "session.execution.succeeded":
      return asks ? "Ожидаю вашего ответа." : "Задача выполнена."
    case "session.execution.failed":
      return "Задача завершилась с ошибкой."
    case "session.execution.interrupted":
      return "Задача прервана."
    case "permission.asked": {
      // Полный текст запроса (action + ресурсы) не зачитываем —
      // он длинный и в голосе бесполезен, детали видны в интерфейсе.
      return "Ожидаю разрешения."
    }
    case "form.created": {
      const form = data.form ?? {}
      const fields = (form.fields ?? [])
        .map((field) => field.title || field.description || field.key)
        .filter(Boolean)
      const parts = [form.title, ...fields].filter(Boolean)
      return parts.length
        ? `Ожидаю ответа на вопрос. ${clean(parts.join(". "))}`
        : "Ожидаю ответа на вопрос."
    }
    default:
      return null
  }
}

export default {
  id: "capsula-say",
  async setup(ctx) {
    const script = (ctx.options && ctx.options.script) || DEFAULT_SCRIPT
    const enabled = !(ctx.options && ctx.options.enabled === false)
    const ip = ctx.options && typeof ctx.options.ip === "string" ? ctx.options.ip : ""
    const env = ip ? { ...process.env, CAPSULA_IP: ip } : process.env
    const hasSshpass =
      typeof Bun !== "undefined" && typeof Bun.which === "function"
        ? Boolean(Bun.which("sshpass"))
        : false
    if (ctx.options && ctx.options.debug === true) debugFile = DEFAULT_DEBUG_FILE
    debug("setup", "dir=" + ctx.location.directory, "enabled=" + enabled, "ip=" + (ip || "none"))
    const minMillis =
      (typeof (ctx.options && ctx.options.minSeconds) === "number"
        ? ctx.options.minSeconds
        : DEFAULT_MIN_SECONDS) * 1000

    // Последовательная очередь: не накладываем фразы друг на друга.
    let queue = Promise.resolve()
    const speak = (text) => {
      if (!enabled || !text) return
      queue = queue.then(async () => {
        try {
          await runProcess([script, text], env)
        } catch (error) {
          console.error("capsula-say: не удалось озвучить", error)
        }
      })
    }

    // Команда в micro_ui на колонке: UDP 127.0.0.1:8766 через SSH.
    // Адрес для sendto берём из getaddrinfo — так нужно в MicroPython.
    // which === "question" — показать вопрос вместо часов без срока
    // (lease 0) — держится, пока не придёт ответ или новый запрос;
    // which === "fin" — показать FIN после выполненной задачи на 10 минут
    // (потом сам возвращается к постоянному режиму); which === "base" —
    // вернуть постоянный режим (часы или muted), запросив его через status.
    const UI_SOCK =
      `import socket; ` +
      `s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); ` +
      `s.settimeout(2); ` +
      `a=socket.getaddrinfo("127.0.0.1", 8766, socket.AF_INET, ` +
      `socket.SOCK_DGRAM)[0][-1]; `
    const UI_RESTORE =
      UI_SOCK +
      `s.sendto(b"status", a); ` +
      `r=s.recvfrom(4096)[0].decode().split(); ` +
      `p=[t[11:] for t in r if t.startswith("persistent=")]; ` +
      `m=[t[5:] for t in r if t.startswith("mode=")]; ` +
      `s.sendto(("mode " + (p[0] if p else "base")).encode(), a) ` +
      `if m and m[0] in ("question", "fin") else None`
    const UI_QUESTION = UI_SOCK + `s.sendto(b"mode question 0", a)`
    const UI_FIN = UI_SOCK + `s.sendto(b"mode fin 600000", a)`
    let uiQueue = Promise.resolve()
    const ui = (which) => {
      if (!enabled || !ip) return
      uiQueue = uiQueue.then(async () => {
        try {
          const port = process.env.CAPSULA_PORT || "2222"
          const user = process.env.CAPSULA_USER || "capsula"
          const password = process.env.CAPSULA_SSH_PASSWORD ?? "mini"
          const py =
            which === "question"
              ? UI_QUESTION
              : which === "fin"
                ? UI_FIN
                : UI_RESTORE
          const remote = `micropython -c '${py}'`
          const ssh = [
            "-p", port,
            "-o", "StrictHostKeyChecking=accept-new",
            "-o", "ConnectTimeout=5",
            `${user}@${ip}`,
            remote,
          ]
          if (password && hasSshpass) {
            await runProcess(["sshpass", "-p", password, "ssh", ...ssh], env)
          } else {
            await runProcess(["ssh", ...ssh], env)
          }
          debug("ui", which)
        } catch (error) {
          console.error("capsula-say: не удалось переключить дисплей", error)
        }
      })
    }

    const controller = new AbortController()
    void (async () => {
      for await (const event of ctx.event.subscribe({
        types: EVENT_TYPES,
        signal: controller.signal,
      })) {
        // Один и тот же event.id видят все экземпляры плагина —
        // обрабатываем его только один раз.
        if (event.id) {
          if (shared.seen.has(event.id)) continue
          shared.seen.add(event.id)
          shared.seenOrder.push(event.id)
          if (shared.seenOrder.length > 1000) {
            shared.seen.delete(shared.seenOrder.shift())
          }
        }

        const sessionID = sessionIDOf(event)
        if (await isAgentSession(ctx, sessionID)) continue
        if (event.type === "session.execution.started") {
          if (sessionID) shared.startedAt.set(sessionID, Date.now())
          ui("base")
          continue
        }
        if (
          event.type === "form.replied" ||
          event.type === "form.cancelled" ||
          event.type === "permission.replied"
        ) {
          ui("base")
          continue
        }

        // Вопрос/разрешение: дисплей колонки сразу показывает вопрос
        // вместо часов, независимо от 30-секундного порога звука.
        if (event.type === "form.created" || event.type === "permission.asked") {
          ui("question")
        }

        // Озвучиваем, только если запрос выполнялся дольше minSeconds:
        // короткие ответы не стоит объявлять, пользователь ещё у экрана.
        const started = sessionID ? shared.startedAt.get(sessionID) : undefined
        const terminal =
          event.type === "session.execution.succeeded" ||
          event.type === "session.execution.failed" ||
          event.type === "session.execution.interrupted"
        if (terminal && sessionID) shared.startedAt.delete(sessionID)

        let asks = false
        if (event.type === "session.execution.succeeded") {
          asks = sessionID ? await waitsForAnswer(ctx, sessionID) : false
          ui(asks ? "question" : "fin")
        } else if (event.type === "session.execution.failed" ||
                   event.type === "session.execution.interrupted") {
          ui("base")
        }

        if (started === undefined || Date.now() - started <= minMillis) {
          debug("skip", event.type, "elapsed=" + (started === undefined ? "?" : Date.now() - started))
          continue
        }

        const text = await speechFor(ctx, event, asks)
        debug("speak", event.type, JSON.stringify(text), "dir=" + ctx.location.directory)
        speak(text)
      }
    })().catch((error) => {
      if (!controller.signal.aborted) {
        console.error("capsula-say: поток событий оборвался", error)
      }
    })

    return () => controller.abort()
  },
}
