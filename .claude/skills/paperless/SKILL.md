---
name: paperless
description: Search, read, and manage documents (invoices, medical letters, correspondence, scans, etc.) in the self-hosted Paperless-ngx instance at paperless.propus.ch — including uploading new documents, editing metadata, and managing correspondents/tags/document types. Use this whenever the user asks to find, search, upload, tag, rename, or delete something "in Paperless", mentions paperless.propus.ch, or is working with a scanned letter/invoice/medical record stored there.
---

# Paperless

Full read/write access to the user's Paperless-ngx document archive at
`https://paperless.propus.ch`, via the `paperless` MCP server (tools prefixed
`mcp__paperless__*`).

## Setup check

If the `paperless` MCP tools are not available (not listed among your tools), tell the user the
Paperless MCP server isn't connected and point them at `mcp-paperless/README.md` in this repo
(build the server, set `PAPERLESS_API_TOKEN`, register via `.mcp.json` or `claude mcp add`; for
Cowork/claude.ai it must be registered separately as a connector there — see the README's "Using
it outside Claude Code" section). Do not attempt to fetch `paperless.propus.ch` directly with
WebFetch — it requires authentication.

## Searching and reading (read-only, safe to do freely)

1. Turn the user's request into a short search query (keywords only — correspondent name,
   subject, document type). Keep proper nouns (institution/person names, specific terms) as-is
   since they're likely to appear verbatim in the OCR'd text.
2. Call `search_documents` with that query. If the user mentioned a sender/institution, also pass
   it as `correspondent`.
3. If there are zero results, retry once with a broader or alternate query (fewer keywords, or a
   likely correspondent name alone) before telling the user nothing was found.
4. Present results concisely: title, date (`created`), correspondent, tags, and the `url` field
   (a direct link into the Paperless UI) for each match. Do not dump raw JSON at the user.
5. For full detail on one hit, call `get_document` with its `id`.
6. To browse reference data, use `list_correspondents`, `list_tags`, `list_document_types`.

## Writing (uploads, edits, deletes)

These change real data in the user's archive. Follow this every time:

- **Uploads** (`upload_document`): confirm the file path and any metadata (title, correspondent,
  document type, tags) before calling. Paperless imports asynchronously — tell the user it may
  take a moment to appear, and offer to search for it shortly after to confirm.
- **Metadata edits** (`update_document`, `update_correspondent`, `update_tag`,
  `update_document_type`): state clearly what you're about to change and on which document/item
  (by title/name, not just ID) before calling, unless the user's instruction was already fully
  explicit (e.g. "rename tag X to Y").
- **Deletes** (`delete_document`, `delete_correspondent`, `delete_tag`, `delete_document_type`):
  irreversible. Always get explicit confirmation from the user for the specific item (show its
  title/name) before calling with `confirm: true`. Never chain a delete automatically off of a
  search result the user hasn't seen.
- If a write call fails because of a permissions error from the Paperless API, tell the user the
  API token's account likely lacks the required permission — this is controlled on the Paperless
  side (Settings → Users), not something fixable from the MCP server.

## Notes

- Never print or log the API token.
- Search is full-text over OCR'd content, so results may match on content the user didn't expect
  (e.g. a name mentioned inside a letter). Mention the correspondent/date to disambiguate.
