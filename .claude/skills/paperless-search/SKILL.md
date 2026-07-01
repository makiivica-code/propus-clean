---
name: paperless-search
description: Search and retrieve documents (invoices, medical letters, correspondence, scans, etc.) from the self-hosted Paperless-ngx instance at paperless.propus.ch. Use this whenever the user asks to find, search, or look up a document "in Paperless", mentions paperless.propus.ch, or is looking for a scanned letter/invoice/medical record they store there.
---

# Paperless search

This skill searches the user's Paperless-ngx document archive at `https://paperless.propus.ch`
via the `paperless` MCP server (tools prefixed `mcp__paperless__*`, e.g.
`mcp__paperless__search_documents`).

## Workflow

1. If the `paperless` MCP tools are not available (not listed among your tools), tell the user
   the Paperless MCP server isn't connected yet and point them at `mcp-paperless/README.md` in
   this repo for setup (build the server, set `PAPERLESS_API_TOKEN`, register via `.mcp.json` or
   `claude mcp add`). Do not attempt to fetch `paperless.propus.ch` directly with WebFetch — it
   requires authentication.
2. Turn the user's request into a short search query (keywords only — correspondent name,
   subject, document type). This works for any kind of document (invoices, medical letters,
   contracts, official mail, receipts, etc.), not just a specific case. Keep proper nouns
   (institution/person names, specific terms) as-is since they're likely to appear verbatim in
   the OCR'd text.
3. Call `search_documents` with that query. If the user mentioned a sender/institution, also pass
   it as `correspondent`.
4. If there are zero results, retry once with a broader or alternate query (fewer keywords, or a
   likely correspondent name alone) before telling the user nothing was found.
5. Present results concisely: title, date (`created`), correspondent, tags, and the `url` field
   (a direct link into the Paperless UI) for each match. Do not dump raw JSON at the user.
6. If the user wants to see the details of one hit, call `get_document` with its `id` for the
   full OCR content.

## Notes

- Never print or log the API token.
- Search is full-text over OCR'd content, so results may match on content the user didn't expect
  (e.g. a name mentioned inside a letter). Mention the correspondent/date to disambiguate.
