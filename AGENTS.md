# AGENTS.md

This repository hosts OpenCode v2 plugins intended for public use.
Repository: https://github.com/sergeygalkin/opencode

## Repository layout

- `plugins/<name>/` — one self-contained OpenCode v2 plugin package per
  directory:
  - `package.json` — `name`, `type: "module"`, `exports` with `.` (server
    part), `./tui` (TUI part) and `./gui-experimental` (GUI part, pointing
    at `gui/plugin.toml`);
  - `index.ts` — server part (tools, events);
  - `tui.tsx` — TUI part (footer/sidebar slots, `/** @jsxImportSource
    @opentui/solid */`);
  - `gui/` — GUI part for OpenCode Desktop: `plugin.toml` manifest plus the
    window half (`init.ts`, `plugin.defineWindow`, see
    <https://opencode.ai/docs/build/plugins/gui/>);
  - `config.example.json` — public template; the real `config.json` is
    git-ignored (it holds secrets such as API keys);
  - `README.md` — user-facing install and configuration instructions.
- `tools/<name>/` — standalone shell scripts used by the plugins (and by
  hand); each has its own `README.md` (e.g. `tools/say` — text-to-speech
  through a Capsula-mini speaker).

## Plugins

### `plugins/strata-load`

Shows the live load of a Strata inference server in the OpenCode TUI footer
(CPU, GPU, VRAM, temperature; colour-coded by load, grey when offline), a
matching GUI panel/status strip for OpenCode Desktop, and registers the
`strata_load` tool for the agent. Polls `GET /metrics` with a Bearer token;
see the plugin README.

### `plugins/capsula-mini`

Announces OpenCode activity through a Capsula-mini speaker: subscribes to
server events (turn results, permission requests, questions) and speaks
phrases via `tools/say/say.sh` (piper → WAV → SSH → `paplay`); also drives
the speaker's display (question instead of the clock, FIN after a finished
task). Configured entirely through the plugin's `options`
(`script`, `ip`, `enabled`, `minSeconds`, `debug`); see the plugin README.

## Conventions

- Never commit `config.json`; publish `config.example.json` instead.
- Install from this repository uses npm's subdirectory selector because
  `package.json` is not at the repo root:

  ```sh
  opencode plugin add 'github:sergeygalkin/opencode#main::path:plugins/<name>'
  ```

- Local development/testing: symlink the plugin directory into
  `~/.config/opencode/plugins/` (auto-discovered, no config edits needed).

## Verifying changes

- `opencode plugin list` — the plugin must appear with `SOURCE=local` (or as
  an installed package);
- `~/.local/share/opencode/log/opencode.log` — look for `plugin
  reconciliation completed` and any `plugin operation failed` entries;
- TUI plugins load when the TUI starts; restart the TUI after editing
  `tui.tsx`.