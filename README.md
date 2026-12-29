# opencode

Public [OpenCode](https://opencode.ai) v2 plugins by Sergey Galkin.

## Plugins

| Plugin | Description |
| --- | --- |
| [strata-load](plugins/strata-load/README.md) | Live load of a Strata inference server in the TUI footer (CPU, GPU, VRAM, temperature) plus a `strata_load` agent tool |

## Install a plugin

From GitHub (plugins live in subdirectories, so use the `::path:` selector):

```sh
opencode plugin add 'github:sergeygalkin/opencode#main::path:plugins/strata-load'
```

Or clone this repository and copy the plugin directory into
`~/.config/opencode/plugins/` — it is auto-discovered, no config edits
needed. Each plugin's README describes its configuration.

## Development

See [AGENTS.md](AGENTS.md) for the repository layout, plugin conventions
(`package.json` exports, git-ignored `config.json` with secrets) and the
steps used to verify plugin changes.

## License

MIT — see [LICENSE](LICENSE).