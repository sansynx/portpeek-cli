# portpeek

See which processes are listening on your local ports. Open one, copy the URL, or stop it. You do not need `lsof`, `netstat`, or `kill`.

```bash
npx portpeek-cli@latest
```

That opens an interactive table. A short snake animation runs while ports are scanned, then the portpeek banner and the table show up: PORT, PROCESS, PID, and STOP.

Move with the arrow keys, press Enter for details, `s` to stop, `o` to open, `q` to quit.

## STOP column

- `ok` development processes you likely started
- `risky` system or shared services. Stopping them can break other software
- `no` critical OS processes. portpeek will refuse to stop these

Risky rows ask you to confirm, with the default on No. `no` rows cannot be stopped.

Windows services (like Cloudflared) need an elevated terminal. Linux systemd services may need `sudo`.

## Install

Node.js 18 or newer. Windows, macOS, and Linux. portpeek picks the right port commands for your OS.

```bash
npx portpeek-cli@latest
```

Or install it globally:

```bash
npm install -g portpeek-cli@latest
portpeek-cli
```

Latest on npm is [`portpeek-cli@0.1.3`](https://www.npmjs.com/package/portpeek-cli). The npm name is `portpeek-cli` because `portpeek` was already taken.

Site: [sansynx.github.io/portpeek](https://sansynx.github.io/portpeek/)
Source: [sansynx/portpeek-cli](https://github.com/sansynx/portpeek-cli)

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

Zero production dependencies.

## Development

```bash
npm install
npm run build
node dist/cli.js --json
```

## License

MIT
