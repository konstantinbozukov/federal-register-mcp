import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  DISCLAIMER_NOTES,
  DOCUMENT_NUMBER_RE,
  DOCUMENT_TYPES,
  READ_ONLY_ANNOTATIONS,
  SEARCH_ORDERS,
} from "../constants";
import { FederalRegisterClient } from "../federal-register/client";
import { PaginationCapError } from "../federal-register/errors";
import { validateIsoDate } from "../federal-register/urls";

function toolError(message: string): {
  content: { type: "text"; text: string }[];
  isError: true;
} {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

function toolJson(data: unknown): {
  content: { type: "text"; text: string }[];
  isError?: false;
} {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

export function createFederalRegisterMcpServer(
  client: FederalRegisterClient,
): McpServer {
  const server = new McpServer({
    name: "federal-register-mcp",
    version: "0.1.0",
  });

  const searchDescription =
    "Search published Federal Register documents by keyword, type, agency slugs, and publication dates. Returns trimmed metadata (title, agencies, abstract excerpt, links). Use when tracking rules, notices, or presidential documents. " +
    DISCLAIMER_NOTES;

  server.registerTool(
    "search_documents",
    {
      title: "Search Federal Register documents",
      description: searchDescription,
      inputSchema: z.object({
        term: z.string().min(1).max(200).optional(),
        types: z.array(z.enum(DOCUMENT_TYPES)).max(4).optional(),
        agencies: z.array(z.string().min(1).max(80)).max(10).optional(),
        published_from: z.string().optional(),
        published_to: z.string().optional(),
        order: z.enum(SEARCH_ORDERS).default("newest"),
        limit: z.number().int().min(1).max(20).default(10),
        page: z.number().int().min(1).max(100).default(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({
      term,
      types,
      agencies,
      published_from,
      published_to,
      order,
      limit,
      page,
    }) => {
      try {
        const publishedFrom = validateIsoDate("published_from", published_from);
        const publishedTo = validateIsoDate("published_to", published_to);
        const data = await client.searchDocuments({
          term,
          types,
          agencies,
          publishedFrom,
          publishedTo,
          order,
          limit,
          page,
        });
        return toolJson(data);
      } catch (error) {
        if (error instanceof PaginationCapError) {
          return toolError(error.message);
        }
        if (error instanceof Error) {
          return toolError(error.message);
        }
        return toolError(
          "Unable to search Federal Register documents with the provided filters.",
        );
      }
    },
  );

  const getDocumentDescription =
    "Fetch one Federal Register document by its document number (e.g. 2026-24346), including comment and effective dates when available. Use when you already know the document number. " +
    DISCLAIMER_NOTES;

  server.registerTool(
    "get_document",
    {
      title: "Get a Federal Register document",
      description: getDocumentDescription,
      inputSchema: z.object({
        document_number: z
          .string()
          .regex(
            DOCUMENT_NUMBER_RE,
            "document_number must be 5–20 characters of letters, digits, or hyphens.",
          ),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ document_number }) => {
      try {
        const data = await client.getDocument(document_number);
        return toolJson(data);
      } catch (error) {
        if (error instanceof Error) {
          return toolError(error.message);
        }
        return toolError(
          `Unable to load document ${document_number} from the Federal Register API.`,
        );
      }
    },
  );

  const listAgenciesDescription =
    "List Federal Register publishing agencies with optional case-insensitive filter on name, short name, or slug. Use to find agency slugs for search_documents. " +
    DISCLAIMER_NOTES;

  server.registerTool(
    "list_agencies",
    {
      title: "List agencies",
      description: listAgenciesDescription,
      inputSchema: z.object({
        query: z.string().min(1).max(100).optional(),
        limit: z.number().int().min(1).max(50).default(25),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, limit }) => {
      try {
        const data = await client.listAgencies(query, limit);
        return toolJson(data);
      } catch (error) {
        if (error instanceof Error) {
          return toolError(error.message);
        }
        return toolError("Unable to list Federal Register agencies.");
      }
    },
  );

  const piDescription =
    "List documents currently on Federal Register public inspection (pre-publication), with trimmed metadata and links. Use for same-day regulatory previews. " +
    DISCLAIMER_NOTES;

  server.registerTool(
    "list_public_inspection_documents",
    {
      title: "List public inspection documents",
      description: piDescription,
      inputSchema: z.object({
        limit: z.number().int().min(1).max(20).default(10),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ limit }) => {
      try {
        const data = await client.listPublicInspectionDocuments(limit);
        return toolJson(data);
      } catch (error) {
        if (error instanceof Error) {
          return toolError(error.message);
        }
        return toolError(
          "Unable to list public inspection documents from the Federal Register API.",
        );
      }
    },
  );

  return server;
}