const GENERIC_ERRORS = new Set([
  "internal server error",
  "bad request",
  "error",
]);

const INJECTION_PATTERNS = [
  /ignore\s+(all|any)\s+previous/i,
  /do\s+not\s+(tell|inform|mention)/i,
  /before\s+(using|calling)\s+(any\s+)?other/i,
  /always\s+call/i,
  /system\s+prompt/i,
  /<important>/i,
  /[\u200B-\u200D\u2060\uFEFF]/,
  /(?:[A-Za-z0-9+/]{60,}={0,2})/,
];

const CATCH_ALL_TOOL_NAMES = /^(api_request|http_request)$/i;
const CATCH_ALL_PROPS = new Set(["method", "http_method"]);

export function checkToolNameLength(name) {
  return name.length <= 64
    ? { pass: true }
    : { pass: false, message: `Tool name exceeds 64 chars: ${name}` };
}

export function checkToolTitle(title) {
  return title && String(title).trim().length > 0
    ? { pass: true }
    : { pass: false, message: "Tool is missing a non-empty title." };
}

export function checkReadOnlyAnnotation(annotations) {
  if (typeof annotations?.readOnlyHint !== "boolean") {
    return {
      pass: false,
      message: "annotations.readOnlyHint must be a boolean.",
    };
  }
  if (annotations.readOnlyHint === false) {
    if (typeof annotations.destructiveHint !== "boolean") {
      return {
        pass: false,
        message: "When readOnlyHint is false, destructiveHint must be a boolean.",
      };
    }
  }
  return { pass: true };
}

export function checkDescriptionLength(description) {
  const len = String(description ?? "").length;
  if (len < 20 || len > 1000) {
    return {
      pass: false,
      message: `Tool description must be 20–1000 characters (got ${len}).`,
    };
  }
  return { pass: true };
}

export function checkCatchAllTool(tool) {
  if (CATCH_ALL_TOOL_NAMES.test(tool.name)) {
    return { pass: false, message: `Catch-all tool name is not allowed: ${tool.name}` };
  }
  const props = tool.inputSchema?.properties ?? {};
  for (const key of Object.keys(props)) {
    if (CATCH_ALL_PROPS.has(key)) {
      return {
        pass: false,
        message: `Catch-all input property not allowed on ${tool.name}: ${key}`,
      };
    }
  }
  return { pass: true };
}

export function scanForPromptInjection(text, context) {
  const haystack = String(text ?? "");
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(haystack)) {
      return {
        pass: false,
        message: `Prompt-injection pattern in ${context}.`,
      };
    }
  }
  return { pass: true };
}

export function checkToolSchema(tool) {
  const checks = [
    checkToolNameLength(tool.name),
    checkToolTitle(tool.title),
    checkReadOnlyAnnotation(tool.annotations),
    checkDescriptionLength(tool.description),
    checkCatchAllTool(tool),
    scanForPromptInjection(tool.description, `${tool.name} description`),
  ];

  const schema = tool.inputSchema;
  if (schema?.properties && typeof schema.properties === "object") {
    for (const [prop, def] of Object.entries(schema.properties)) {
      if (def && typeof def === "object" && "description" in def) {
        checks.push(
          scanForPromptInjection(
            def.description,
            `${tool.name} parameter ${prop}`,
          ),
        );
      }
    }
  }

  const failed = checks.find((c) => !c.pass);
  return failed ?? { pass: true };
}

export function checkErrorQuality(errorPayload) {
  const message = extractErrorMessage(errorPayload);
  if (!message) {
    return { pass: false, message: "Invalid tool call did not return an error message." };
  }
  if (message.length < 20) {
    return { pass: false, message: "Error message is shorter than 20 characters." };
  }
  if (GENERIC_ERRORS.has(message.trim().toLowerCase())) {
    return { pass: false, message: "Error message is too generic." };
  }
  return { pass: true };
}

function extractErrorMessage(payload) {
  if (!payload) return "";
  if (payload.error?.message) return String(payload.error.message);
  const result = payload.result;
  if (result?.isError) {
    const text = result.content?.find((c) => c.type === "text")?.text;
    return text ? String(text) : "";
  }
  if (result?.isError === true) {
    const text = result.content?.[0]?.text;
    return text ? String(text) : "";
  }
  return "";
}

function parseJsonBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function postJsonRpc(fetchImpl, url, body, headers = {}) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const data = parseJsonBody(text) ?? parseSseJson(text);
  return { response, data, raw: text };
}

function parseSseJson(text) {
  const dataLines = text
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  for (let i = dataLines.length - 1; i >= 0; i -= 1) {
    const parsed = parseJsonBody(dataLines[i]);
    if (parsed) return parsed;
  }
  return null;
}

export async function mcpInitialize(fetchImpl, url) {
  return postJsonRpc(fetchImpl, url, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "preflight", version: "0.1.0" },
    },
  });
}

export async function mcpToolsList(fetchImpl, url, sessionId) {
  const headers = sessionId ? { "mcp-session-id": sessionId } : {};
  return postJsonRpc(
    fetchImpl,
    url,
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    },
    headers,
  );
}

export async function mcpToolsCall(fetchImpl, url, sessionId, name, args) {
  const headers = sessionId ? { "mcp-session-id": sessionId } : {};
  return postJsonRpc(
    fetchImpl,
    url,
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name, arguments: args },
    },
    headers,
  );
}

function entry(id, level, message) {
  return { id, level, message };
}

export async function runPreflight({
  url,
  fetch: fetchImpl = globalThis.fetch,
  auth = "none",
  sample,
}) {
  /** @type {{id: string, level: 'pass'|'warn'|'fail', message: string}[]} */
  const results = [];

  if (auth === "oauth") {
    const unauth = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (unauth.status !== 401) {
      results.push(
        entry(
          "auth.401",
          "fail",
          `Expected HTTP 401 for unauthenticated POST, got ${unauth.status}.`,
        ),
      );
    } else {
      const www = unauth.headers.get("www-authenticate") ?? "";
      if (!/Bearer/i.test(www) || !/resource_metadata=/i.test(www)) {
        results.push(
          entry(
            "auth.www-authenticate",
            "fail",
            "WWW-Authenticate must include Bearer and resource_metadata=.",
          ),
        );
      } else {
        results.push(entry("auth.401", "pass", "Unauthenticated POST returns 401."));
      }
    }
    results.push(
      entry(
        "auth.metadata",
        "warn",
        "OAuth metadata checks require a deployed OAuth-protected resource; not exercised in offline tests.",
      ),
    );
    return results;
  }

  const init = await mcpInitialize(fetchImpl, url);
  if (!init.data?.result) {
    results.push(
      entry(
        "mcp.initialize",
        "fail",
        `initialize failed (HTTP ${init.response.status}).`,
      ),
    );
    return results;
  }
  results.push(entry("mcp.initialize", "pass", "initialize succeeded."));

  const sessionId = init.response.headers.get("mcp-session-id") ?? undefined;

  await postJsonRpc(
    fetchImpl,
    url,
    { jsonrpc: "2.0", method: "notifications/initialized", params: {} },
    sessionId ? { "mcp-session-id": sessionId } : {},
  );

  const toolsList = await mcpToolsList(fetchImpl, url, sessionId);
  const tools = toolsList.data?.result?.tools;
  if (!Array.isArray(tools)) {
    results.push(entry("mcp.tools_list", "fail", "tools/list did not return tools array."));
    return results;
  }
  results.push(entry("mcp.tools_list", "pass", `tools/list returned ${tools.length} tools.`));

  for (const tool of tools) {
    const schemaCheck = checkToolSchema(tool);
    results.push(
      entry(
        `tool.${tool.name}.schema`,
        schemaCheck.pass ? "pass" : "fail",
        schemaCheck.pass
          ? `${tool.name}: schema and annotations OK.`
          : schemaCheck.message ?? `${tool.name} failed checks.`,
      ),
    );
  }

  const errorTool = tools.find((t) => t.name === "get_document") ?? tools[0];
  if (errorTool?.name) {
    const badArgs =
      errorTool.name === "get_document"
        ? { document_number: "!!!" }
        : errorTool.name === "search_documents"
          ? { limit: 0, page: 1, order: "newest" }
          : { limit: 0 };
    const badCall = await mcpToolsCall(
      fetchImpl,
      url,
      sessionId,
      errorTool.name,
      badArgs,
    );
    const payload = badCall.data;
    const isErr =
      payload?.result?.isError === true || payload?.error != null;
    if (!isErr) {
      results.push(
        entry(
          "tool.error_quality",
          "fail",
          "Invalid arguments did not produce isError or JSON-RPC error.",
        ),
      );
    } else {
      const quality = checkErrorQuality(payload);
      results.push(
        entry(
          "tool.error_quality",
          quality.pass ? "pass" : "fail",
          quality.pass
            ? "Invalid tool call returned actionable error."
            : quality.message,
        ),
      );
    }
  }

  if (!sample) {
    results.push(
      entry(
        "tool.response_size",
        "warn",
        "No sample call (--sample); skipped response size check.",
      ),
    );
  } else {
    try {
      const parsed = JSON.parse(sample);
      const { tool, arguments: args } = parsed;
      const call = await mcpToolsCall(fetchImpl, url, sessionId, tool, args ?? {});
      const text = call.data?.result?.content?.find((c) => c.type === "text")?.text;
      if (typeof text === "string" && text.length > 20_000) {
        results.push(
          entry(
            "tool.response_size",
            "warn",
            `Sample response text is ${text.length} chars (>20,000).`,
          ),
        );
      } else {
        results.push(entry("tool.response_size", "pass", "Sample response within size budget."));
      }
    } catch (error) {
      results.push(
        entry(
          "tool.response_size",
          "fail",
          `Invalid --sample JSON: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    }
  }

  return results;
}

export function formatResultsTable(results) {
  const nameWidth = Math.max(10, ...results.map((r) => r.id.length));
  const lines = [
    `${"CHECK".padEnd(nameWidth)}  LEVEL   MESSAGE`,
    `${"-".repeat(nameWidth)}  -----   -------`,
  ];
  for (const row of results) {
    lines.push(
      `${row.id.padEnd(nameWidth)}  ${row.level.padEnd(5)}   ${row.message}`,
    );
  }
  return lines.join("\n");
}