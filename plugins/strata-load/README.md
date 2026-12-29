# strata-load

An [OpenCode](https://opencode.ai) plugin that shows the live load of a
[Strata](https://github.com/sergeygalkin/Strata) inference server in the TUI
footer, and exposes it to the agent as a tool.

- **TUI part** (`tui.tsx`) — polls `GET /metrics` every 5 s and renders
  `⚡ CPU n% · GPU n% · VRAM x/yG · t°C` in the prompt footer.
  Colour follows the compute load: blue < 30 %, yellow 30–79 %, red ≥ 80 %;
  grey `strata: offline` when the server is unreachable.
- **Server part** (`index.ts`) — registers the `strata_load` tool so the
  agent can ask for the current load at any time.

## Install

Copy this directory to your OpenCode plugins folder (auto-discovered, no
config edits needed):

```sh
cp -r strata-load ~/.config/opencode/plugins/
```

## Configure

Create `config.json` next to the plugin files (git-ignored, holds your key):

```json
{
  "url": "http://127.0.0.1:8080/metrics",
  "apiKey": "sk-strata-…",
  "intervalMs": 5000,
  "timeoutMs": 2500
}
```

See `config.example.json`. The API key is the Bearer token Strata expects on
`/metrics`. Restart OpenCode to load the plugin.

## License

MIT