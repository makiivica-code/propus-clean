#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Load mcp-paperless/.env (gitignored) so PAPERLESS_BASE_URL/PAPERLESS_API_TOKEN
// don't have to be exported into the parent process's environment.
const envPath = join(dirname(fileURLToPath(import.meta.url)), "..", ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!(key in process.env)) process.env[key] = trimmed.slice(eq + 1).trim();
  }
}

const BASE_URL = process.env.PAPERLESS_BASE_URL?.replace(/\/+$/, "");
const API_TOKEN = process.env.PAPERLESS_API_TOKEN;

if (!BASE_URL || !API_TOKEN) {
  console.error(
    "[mcp-paperless] Missing configuration: set PAPERLESS_BASE_URL and PAPERLESS_API_TOKEN environment variables."
  );
  process.exit(1);
}

type Params = Record<string, string | number | boolean | undefined>;

async function paperlessFetch(path: string, params?: Params): Promise<any> {
  const url = new URL(`${BASE_URL}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  const res = await fetch(url, {
    headers: {
      Authorization: `Token ${API_TOKEN}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Paperless API error ${res.status} ${res.statusText}: ${body.slice(0, 500)}`);
  }
  return res.json();
}

function documentUrl(id: number): string {
  return `${BASE_URL}/documents/${id}/details`;
}

function textResult(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}

const server = new McpServer({
  name: "paperless",
  version: "1.0.0",
});

server.tool(
  "search_documents",
  "Full-text search over documents stored in Paperless-ngx. Matches title, content (OCR text), correspondent and tags.",
  {
    query: z.string().describe("Search text, e.g. keywords from the document content, title or correspondent"),
    page: z.number().int().min(1).optional().describe("Page number, default 1"),
    page_size: z.number().int().min(1).max(100).optional().describe("Results per page, default 10"),
    tag: z.string().optional().describe("Exact tag name to filter by"),
    correspondent: z.string().optional().describe("Substring of the correspondent name to filter by"),
  },
  async ({ query, page, page_size, tag, correspondent }) => {
    const data = await paperlessFetch("/api/documents/", {
      query,
      page: page ?? 1,
      page_size: page_size ?? 10,
      tags__name__iexact: tag,
      correspondent__name__icontains: correspondent,
    });

    const results = (data.results ?? []).map((doc: any) => ({
      id: doc.id,
      title: doc.title,
      created: doc.created,
      added: doc.added,
      correspondent: doc.correspondent,
      document_type: doc.document_type,
      tags: doc.tags,
      original_file_name: doc.original_file_name,
      content_snippet: typeof doc.content === "string" ? doc.content.slice(0, 300) : undefined,
      url: documentUrl(doc.id),
    }));

    return textResult({ count: data.count, results });
  }
);

server.tool(
  "get_document",
  "Fetch full metadata and OCR content for a single Paperless document by ID.",
  {
    id: z.number().int().describe("Document ID"),
  },
  async ({ id }) => {
    const doc = await paperlessFetch(`/api/documents/${id}/`);
    return textResult({ ...doc, url: documentUrl(id) });
  }
);

server.tool(
  "list_correspondents",
  "List correspondents (senders / institutions, e.g. hospitals, insurers) known to Paperless.",
  {
    name_contains: z.string().optional().describe("Filter by substring of the correspondent name"),
  },
  async ({ name_contains }) => {
    const data = await paperlessFetch("/api/correspondents/", {
      name__icontains: name_contains,
      page_size: 100,
    });
    return textResult(data.results ?? data);
  }
);

server.tool(
  "list_tags",
  "List all tags known to Paperless.",
  {},
  async () => {
    const data = await paperlessFetch("/api/tags/", { page_size: 100 });
    return textResult(data.results ?? data);
  }
);

server.tool(
  "list_document_types",
  "List all document types known to Paperless.",
  {},
  async () => {
    const data = await paperlessFetch("/api/document_types/", { page_size: 100 });
    return textResult(data.results ?? data);
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
