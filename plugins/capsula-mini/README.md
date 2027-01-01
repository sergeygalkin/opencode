# capsula-mini

An [OpenCode](https://opencode.ai) v2 plugin that announces agent activity
through a Capsula-mini speaker (prepared with
[Capsula-mini-Tools-Lite](https://github.com/quantum-xxxx/Capsula-mini-Tools-Lite)).
It subscribes to OpenCode server events — turn completion and
errors, permission requests, assistant questions (forms) — and speaks short
phrases through [`tools/say`](../../tools/say) (piper synthesizes a WAV,
which is played on the speaker over SSH). It also drives the speaker's
display: the question is shown instead of the clock while an answer is
expected, and a FIN indicator appears for 10 minutes after a finished task.
An answer is expected not only when the last assistant message ends with a
question mark, but also on explicit wait phrases («Ожидаю "да".»,
«Подтвердите выполнение.»). Permission requests are announced as a short
«Ожидаю разрешения.» without reading out the full command list.

Sessions of the speaker's own voice agent (`micro_agent`, MicroPython on the
device) run through the same OpenCode server; their events are ignored so
they do not trigger extra announcements.

Short turns are not announced: a terminal event is spoken only when the
request ran longer than `minSeconds` (default 30) — you are presumably still
at the screen otherwise. Display changes, in contrast, happen immediately.

## Requirements

- [`tools/say/say.sh`](../../tools/say) from this repository (the path is
  configurable — see below);
- a running piper service (`POST /synthesize`, default
  `http://127.0.0.1:8763/synthesize`);
- a Capsula-mini speaker prepared with
  [Capsula-mini-Tools-Lite](https://github.com/quantum-xxxx/Capsula-mini-Tools-Lite)
  (it enables SSH and installs the voice assistant);
- `sshpass` — optional, for password auth; without it, key-based SSH is used.

## Configuration

Everything is set through the plugin's `options` in
`~/.config/opencode/opencode.json` (or `opencode.jsonc`):

```json
{
  "plugins": {
    "capsula-mini": {
      "options": {
        "script": "/absolute/path/to/tools/say/say.sh",
        "ip": "192.168.1.50",
        "enabled": true,
        "minSeconds": 30,
        "debug": false
      }
    }
  }
}
```

| Option       | Default                              | Meaning                                            |
|--------------|--------------------------------------|----------------------------------------------------|
| `script`     | `../../tools/say/say.sh` (repo layout, or `$CAPSULA_SAY_SCRIPT`) | path to `say.sh`                  |
| `ip`         | `$CAPSULA_IP`                        | speaker's address (required for announcements)     |
| `enabled`    | `true`                               | `false` disables all announcements and display     |
| `minSeconds` | `30`                                 | announce only turns longer than this               |
| `debug`      | `false`                              | `true` logs to `/tmp/capsula-say-debug.log`        |

`say.sh` reads `CAPSULA_IP`, `CAPSULA_PORT` (default `2222`),
`CAPSULA_USER` (default `capsula`) and `CAPSULA_SSH_PASSWORD`
(default `mini`) from the environment; the plugin passes its `ip` option
through as `CAPSULA_IP`. The debug log can also be pointed elsewhere with
`CAPSULA_SAY_DEBUG`.

## Install

```sh
opencode plugin add 'github:sergeygalkin/opencode#main::path:plugins/capsula-mini'
```

Or copy this directory into `~/.config/opencode/plugins/` (auto-discovered).
When installed outside this repository, set `script` (or `CAPSULA_SAY_SCRIPT`)
to an absolute path of `say.sh`, because the default relative path assumes
the repository layout.

Restart OpenCode to load the plugin.

## License

MIT