# mcp-paperless

A small [MCP](https://modelcontextprotocol.io) server that gives Claude read access to a
[Paperless-ngx](https://docs.paperless-ngx.com/) instance (search, read metadata/OCR content,
list correspondents/tags/document types).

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

Either use the checked-in `.mcp.json` at the repo root (already points at
`mcp-paperless/dist/index.js` with `PAPERLESS_BASE_URL=https://paperless.propus.ch`), and export
the token before starting Claude Code:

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

## Tools exposed

- `search_documents(query, page?, page_size?, tag?, correspondent?)` — full-text search
- `get_document(id)` — full metadata + OCR content for one document
- `list_correspondents(name_contains?)`
- `list_tags()`
- `list_document_types()`

See the `paperless-search` skill (`.claude/skills/paperless-search/SKILL.md`) for how Claude
uses these tools when asked to find something in Paperless.
