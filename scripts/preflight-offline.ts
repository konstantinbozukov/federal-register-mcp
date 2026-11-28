import { createFetchHandler } from "../src/index";
import { runPreflight, formatResultsTable } from "./preflight-lib.mjs";
import {
  createMockFederalRegisterFetch,
  installWorkerGlobals,
  testExecutionContext,
} from "../test/helpers";

installWorkerGlobals();
globalThis.fetch = createMockFederalRegisterFetch();

const handler = createFetchHandler();
const localFetch: typeof fetch = async (input, init) =>
  handler(
    new Request(typeof input === "string" ? input : input instanceof Request ? input.url : input.toString(), init),
    { RATE_LIMIT_PER_MINUTE: "1000" },
    testExecutionContext,
  );

const results = await runPreflight({
  url: "https://worker.test/mcp",
  fetch: localFetch,
  auth: "none",
  sample: JSON.stringify({
    tool: "search_documents",
    arguments: { term: "water", limit: 1, page: 1, order: "newest" },
  }),
});

console.log(formatResultsTable(results));