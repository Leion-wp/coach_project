# YouTube Coach Desktop

Linux-first desktop foundation for a YouTube coaching workspace with:

- `shared/` for domain types, SQLite-backed services, MCP contracts, and IPC contracts
- `server/` for the standalone MCP server and ChatGPT App compatibility
- `web/` for the existing ChatGPT widget surface
- `desktop/` for the Electron shell with a native studio pane and an embedded ChatGPT browser pane

## Requirements

- Node `22.14.0` (`.nvmrc` included)
- npm `10+`

## Root scripts

- `npm run check`
- `npm run build`
- `npm run dev:mcp`
- `npm run dev:desktop`
- `npm run dev:web`

## Environment

Copy `.env.example` to `.env` and set what you need:

- `YOUTUBE_API_KEY` for live YouTube search signals
- `WIDGET_DOMAIN` or `PUBLIC_MCP_URL` for a public ChatGPT/Cloudflare tunnel flow
- `DESKTOP_MCP_PORT` to override the Electron app's local MCP port
- `CHATGPT_DESKTOP_URL` if you want a different embedded ChatGPT URL

## Notes

- Desktop V1 keeps a local SQLite file per machine.
- The Electron app does not automate ChatGPT. It only docks a real browser session inside the shell.
- The standalone MCP server and the embedded desktop MCP server share the same service layer.
