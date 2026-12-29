# opencode

Public [OpenCode](https://opencode.ai) v2 plugins by Sergey Galkin.

## Plugins

| Plugin | Description |
| --- | --- |
| [strata-load](plugins/strata-load/README.md) | Live load of a Strata inference server: TUI footer (CPU, GPU, VRAM, temperature) plus an OpenCode Desktop GUI panel/status strip, and a `strata_load` agent tool |
| [capsula-mini](plugins/capsula-mini/README.md) | Announces OpenCode activity through a Capsula-mini speaker: finished/failed turns, permission requests and questions are spoken aloud and shown on the speaker's display |

## Tools

| Tool | Description |
| --- | --- |
| [say](tools/say) | Speak arbitrary text through a Capsula-mini speaker: piper synthesizes a WAV, which is played over SSH with `paplay` |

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

## 🛠️ Made with

- 🧠 qwen-35b-a3b-abliterated-ud-q4_k_xl:
  - Qwen MoE: 35B total parameters, 3B active per token
  - abliterated: refusals removed
  - Unsloth Dynamic Q4_K_XL GGUF quantization (4-bit)
- 💻 [OpenCode](https://opencode.ai)
- ⚡ [Strata](https://github.com/Niko1221/Strata)

Running on a home inference server:

- AMD Ryzen 7 3800X (8 cores / 16 threads)
- NVIDIA GeForce RTX 3070, 8 GB VRAM
- 64 GB RAM
- Root filesystem (`/`) on a Kingston 2 TB NVMe SSD (SKC3000D2048G)

## License

MIT — see [LICENSE](LICENSE).