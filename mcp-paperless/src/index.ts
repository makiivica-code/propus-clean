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
type Method = "GET" | "POST" | "PATCH" | "DELETE";

async function paperlessRequest(
  path: string,
  opts: { method?: Method; params?: Params; json?: unknown; form?: FormData } = {}
): Promise<any> {
  const { method = "GET", params, json, form } = opts;
  const url = new URL(`${BASE_URL}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  const headers: Record<string, string> = {
    Authorization: `Token ${API_TOKEN}`,
    Accept: "application/json",
  };
  let body: BodyInit | undefined;
  if (form) {
    body = form;
  } else if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  const res = await fetch(url, { method, headers, body });
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`Paperless API error ${res.status} ${res.statusText}: ${errBody.slice(0, 500)}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function paperlessFetch(path: string, params?: Params): Promise<any> {
  return paperlessRequest(path, { params });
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

server.tool(
  "update_document",
  "Update metadata of an existing Paperless document (title, correspondent, document type, tags, archive serial number, storage path). Only provided fields are changed.",
  {
    id: z.number().int().describe("Document ID"),
    title: z.string().optional(),
    correspondent: z.number().int().nullable().optional().describe("Correspondent ID, or null to clear"),
    document_type: z.number().int().nullable().optional().describe("Document type ID, or null to clear"),
    tags: z.array(z.number().int()).optional().describe("Full replacement list of tag IDs"),
    archive_serial_number: z.number().int().nullable().optional(),
    storage_path: z.number().int().nullable().optional().describe("Storage path ID, or null to clear"),
  },
  async ({ id, ...fields }) => {
    const doc = await paperlessRequest(`/api/documents/${id}/`, { method: "PATCH", json: fields });
    return textResult({ ...doc, url: documentUrl(id) });
  }
);

server.tool(
  "delete_document",
  "Permanently delete a Paperless document. Destructive and irreversible — requires confirm: true.",
  {
    id: z.number().int().describe("Document ID"),
    confirm: z.boolean().describe("Must be true to actually delete. Ask the user for explicit confirmation first."),
  },
  async ({ id, confirm }) => {
    if (!confirm) {
      return textResult({ deleted: false, message: "Not deleted: confirm was not true." });
    }
    await paperlessRequest(`/api/documents/${id}/`, { method: "DELETE" });
    return textResult({ deleted: true, id });
  }
);

server.tool(
  "upload_document",
  "Upload a new document into Paperless from a file on disk. Paperless processes uploads asynchronously; the returned task ID can be used to look up the resulting document later in the Paperless UI.",
  {
    file_path: z.string().describe("Absolute path to the file to upload, readable by the MCP server process"),
    title: z.string().optional(),
    correspondent: z.number().int().optional().describe("Correspondent ID"),
    document_type: z.number().int().optional().describe("Document type ID"),
    tags: z.array(z.number().int()).optional().describe("Tag IDs to apply"),
  },
  async ({ file_path, title, correspondent, document_type, tags }) => {
    if (!existsSync(file_path)) {
      throw new Error(`File not found: ${file_path}`);
    }
    const bytes = readFileSync(file_path);
    const form = new FormData();
    form.append("document", new Blob([bytes]), file_path.split("/").pop() ?? "document");
    if (title) form.append("title", title);
    if (correspondent !== undefined) form.append("correspondent", String(correspondent));
    if (document_type !== undefined) form.append("document_type", String(document_type));
    for (const tagId of tags ?? []) form.append("tags", String(tagId));

    const taskId = await paperlessRequest("/api/documents/post_document/", { method: "POST", form });
    return textResult({
      queued: true,
      task_id: taskId,
      note: "Paperless imports asynchronously; check the Paperless UI or search shortly for the new document.",
    });
  }
);

server.tool(
  "create_correspondent",
  "Create a new correspondent (sender/institution) in Paperless.",
  { name: z.string() },
  async ({ name }) => textResult(await paperlessRequest("/api/correspondents/", { method: "POST", json: { name } }))
);

server.tool(
  "update_correspondent",
  "Rename an existing correspondent.",
  { id: z.number().int(), name: z.string() },
  async ({ id, name }) =>
    textResult(await paperlessRequest(`/api/correspondents/${id}/`, { method: "PATCH", json: { name } }))
);

server.tool(
  "delete_correspondent",
  "Permanently delete a correspondent. Destructive — requires confirm: true.",
  { id: z.number().int(), confirm: z.boolean() },
  async ({ id, confirm }) => {
    if (!confirm) return textResult({ deleted: false, message: "Not deleted: confirm was not true." });
    await paperlessRequest(`/api/correspondents/${id}/`, { method: "DELETE" });
    return textResult({ deleted: true, id });
  }
);

server.tool(
  "create_tag",
  "Create a new tag in Paperless.",
  { name: z.string(), color: z.string().optional().describe("Hex color, e.g. #ff0000") },
  async ({ name, color }) =>
    textResult(await paperlessRequest("/api/tags/", { method: "POST", json: { name, color } }))
);

server.tool(
  "update_tag",
  "Rename or recolor an existing tag.",
  { id: z.number().int(), name: z.string().optional(), color: z.string().optional() },
  async ({ id, ...fields }) => textResult(await paperlessRequest(`/api/tags/${id}/`, { method: "PATCH", json: fields }))
);

server.tool(
  "delete_tag",
  "Permanently delete a tag. Destructive — requires confirm: true.",
  { id: z.number().int(), confirm: z.boolean() },
  async ({ id, confirm }) => {
    if (!confirm) return textResult({ deleted: false, message: "Not deleted: confirm was not true." });
    await paperlessRequest(`/api/tags/${id}/`, { method: "DELETE" });
    return textResult({ deleted: true, id });
  }
);

server.tool(
  "create_document_type",
  "Create a new document type in Paperless.",
  { name: z.string() },
  async ({ name }) => textResult(await paperlessRequest("/api/document_types/", { method: "POST", json: { name } }))
);

server.tool(
  "update_document_type",
  "Rename an existing document type.",
  { id: z.number().int(), name: z.string() },
  async ({ id, name }) =>
    textResult(await paperlessRequest(`/api/document_types/${id}/`, { method: "PATCH", json: { name } }))
);

server.tool(
  "delete_document_type",
  "Permanently delete a document type. Destructive — requires confirm: true.",
  { id: z.number().int(), confirm: z.boolean() },
  async ({ id, confirm }) => {
    if (!confirm) return textResult({ deleted: false, message: "Not deleted: confirm was not true." });
    await paperlessRequest(`/api/document_types/${id}/`, { method: "DELETE" });
    return textResult({ deleted: true, id });
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
