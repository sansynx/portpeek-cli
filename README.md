# portpeek

See which processes are listening on your local ports. Open one, copy the URL, or stop it. You do not need `lsof`, `netstat`, or `kill`.

```bash
npx portpeek-cli
```

That opens an interactive table. Move with the arrow keys, press Enter for details, `s` to stop, `o` to open, `q` to quit.

The `STOP` column tells you whether it is a good idea to kill that process:

- `ok` development processes you likely started
- `risky` system or shared services. Stopping them can break other software
- `no` critical OS processes. portpeek will refuse to stop these

Risky rows ask you to confirm with the default on No. `no` rows cannot be stopped.

Site: [sansynx.github.io/portpeek](https://sansynx.github.io/portpeek/)

The npm package is [`portpeek-cli`](https://www.npmjs.com/package/portpeek-cli) because `portpeek` was already taken. Source is at [`sansynx/portpeek-cli`](https://github.com/sansynx/portpeek-cli).

## Install

Node.js 18 or newer.

```bash
npx portpeek-cli
```

Or install it globally:

```bash
npm install -g portpeek-cli
portpeek-cli
```

## Usage

```bash
portpeek-cli                 # interactive table (needs a terminal)
portpeek-cli --json          # list listeners as JSON
portpeek-cli --stop 3000     # stop whatever is on that port
portpeek-cli --stop 3000 -y  # same, skip the confirm prompt
portpeek-cli --open 5173     # open http://localhost:5173
portpeek-cli --help
```

`--json` is automatic whenever stdout is not a terminal, so agents and scripts get JSON without extra flags.

### Keys

| Key | Action |
| --- | --- |
| `↑` `↓` or `j` `k` | Move |
| Enter | Details |
| `s` | Stop (asks first) |
| `o` | Open localhost |
| `c` | Copy URL |
| `r` | Refresh |
| `a` | Show hidden system processes |
| `q` | Quit |

### JSON

```json
{
  "ok": true,
  "listeners": [
    {
      "port": 3000,
      "addresses": ["127.0.0.1", "::1"],
      "pid": 18231,
      "process": "node",
      "command": "node server.js",
      "cwd": "/Users/you/projects/app",
      "project": "~/projects/app",
      "service": null,
      "stop": "ok",
      "stopReason": "Looks like a development process. Safe to stop if you started it."
    }
  ],
  "warnings": []
}
```

Permission problems show up in `warnings`. The command still exits successfully if it could list anything.

macOS, Windows, and Linux. portpeek picks the right port commands for each OS. Zero production dependencies.

## Development

```bash
npm install
npm run build
node dist/cli.js --json
```

## License

MIT
