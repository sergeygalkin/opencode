# strata-load

An [OpenCode](https://opencode.ai) plugin that shows the live load of a
[Strata](https://github.com/Niko1221/Strata) inference server in the TUI
footer, and exposes it to the agent as a tool.

- **TUI part** (`tui.tsx`) — polls `GET /metrics` every 5 s and renders
  `⚡ CPU n% · GPU n% · VRAM x/yG · t°C` in the prompt footer.
  Colour follows the compute load: blue < 30 %, yellow 30–79 %, red ≥ 80 %;
  grey `strata: offline` when the server is unreachable.
- **GUI part** (`gui/`) — for OpenCode Desktop (GUI plugin SDK,
  `./gui-experimental`): a status strip in the window header, a `Strata`
  panel with CPU/GPU/VRAM progress bars, temperature and throughput, plus a
  `Strata: Toggle panel` command. Requires the `network` capability; on
  first run the desktop app asks you to enable it.
- **Server part** (`index.ts`) — registers the `strata_load` tool so the
  agent can ask for the current load at any time.

OpenCode Desktop:

![Strata panel in OpenCode Desktop](pic-1.png)

![Strata status strip and panel in OpenCode Desktop](pic-2.png)

TUI:

![Strata load in the TUI footer](pic-3.png)

## Install

### From GitHub

The plugin lives in the `plugins/strata-load` subdirectory of
[`sergeygalkin/opencode`](https://github.com/sergeygalkin/opencode), so use
the `::path:` selector:

```sh
opencode plugin add 'github:sergeygalkin/opencode#main::path:plugins/strata-load'
```

Or add it to the `plugins` array of `~/.config/opencode/opencode.json`:

```json
{
  "plugins": [
    "github:sergeygalkin/opencode#main::path:plugins/strata-load"
  ]
}
```

Follows `main` (auto-updated); pin a tag or commit hash to freeze the version.

### Manual

Copy this directory to your OpenCode plugins folder (auto-discovered, no
config edits needed):

```sh
cp -r strata-load ~/.config/opencode/plugins/
```

## Configure

The repo's `config.json` is git-ignored (it holds your key), so after a
GitHub install create the config yourself — either next to the installed
plugin files or at `~/.config/opencode/plugins/strata-load/config.json`,
whichever you prefer:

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

The GUI part reads the same `config.json` (next to the plugin, i.e. one
level above `gui/`); settings in the plugin's `opencode.json(c)` entry
(`options`) take precedence over the file.

## License

MIT