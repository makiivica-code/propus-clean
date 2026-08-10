# mcp-paperless

A small [MCP](https://modelcontextprotocol.io) server that gives Claude read and write access to
a [Paperless-ngx](https://docs.paperless-ngx.com/) instance: search, read metadata/OCR content,
upload/update/delete documents, and manage correspondents/tags/document types. Write access is
bounded only by the permissions of the Paperless user the API token belongs to.

## 1. Get a Paperless API token

In your Paperless-ngx web UI: **Settings → API Token** (or `Django admin → Auth tokens`),
create a token for your user. Treat it like a password.

## 2. Configure

```bash
cd mcp-paperless
cp .env.example .env
# edit .env and set PAPERLESS_BASE_URL and PAPERLESS_API_TOKEN
```

## 3. Build

```bash
npm install
npm run build
```

This produces `dist/index.js`, a stdio MCP server.

## 4. Register with Claude Code

The checked-in `.mcp.json` at the repo root already points at `mcp-paperless/dist/index.js` with
`PAPERLESS_BASE_URL=https://paperless.propus.ch`. The server reads `PAPERLESS_API_TOKEN` either
from the process environment or, if unset there, from `mcp-paperless/.env` (created in step 2,
gitignored) — so exporting it into your shell isn't required as long as `.env` is set.

Alternatively export the token before starting Claude Code:

```bash
export PAPERLESS_API_TOKEN=your-token-here
claude
```

Or register it manually:

```bash
claude mcp add paperless \
  --env PAPERLESS_BASE_URL=https://paperless.propus.ch \
  --env PAPERLESS_API_TOKEN=your-token-here \
  -- node mcp-paperless/dist/index.js
```

## Using it outside Claude Code (Cowork, claude.ai)

This `.mcp.json` entry only applies to Claude Code sessions run against this repository. Cowork
and claude.ai are separate products with their own connector/MCP configuration — this repo can't
register a server into them. To use this server there, add it as a custom connector/MCP server in
that product's own settings, pointing at a deployment of this server (stdio servers like this one
generally need an http/SSE-reachable equivalent for hosted products — check that product's docs
for the supported transport) with the same `PAPERLESS_BASE_URL`/`PAPERLESS_API_TOKEN`.

## Tools exposed

Read:
- `search_documents(query, page?, page_size?, tag?, correspondent?)` — full-text search
- `get_document(id)` — full metadata + OCR content for one document
- `list_correspondents(name_contains?)`
- `list_tags()`
- `list_document_types()`

Write (require a Paperless API token whose user has the corresponding permissions —
use a superuser/full-permission account for unrestricted access):
- `update_document(id, title?, correspondent?, document_type?, tags?, archive_serial_number?, storage_path?)`
- `delete_document(id, confirm)` — destructive, requires `confirm: true`
- `upload_document(file_path, title?, correspondent?, document_type?, tags?)` — queues an async import
- `create_correspondent(name)` / `update_correspondent(id, name)` / `delete_correspondent(id, confirm)`
- `create_tag(name, color?)` / `update_tag(id, name?, color?)` / `delete_tag(id, confirm)`
- `create_document_type(name)` / `update_document_type(id, name)` / `delete_document_type(id, confirm)`

See the `paperless` skill (`.claude/skills/paperless/SKILL.md`) for how Claude uses these tools.
