#!/usr/bin/env node
import process from "node:process";
import { formatResultsTable, runPreflight } from "./preflight-lib.mjs";

function parseArgs(argv) {
  const args = {
    url: undefined,
    auth: "none",
    sample: undefined,
  };
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--auth" && argv[i + 1]) {
      args.auth = argv[++i];
      continue;
    }
    if (token === "--sample" && argv[i + 1]) {
      args.sample = argv[++i];
      continue;
    }
    positionals.push(token);
  }
  args.url = positionals[0];
  return args;
}

const cli = parseArgs(process.argv.slice(2));
if (!cli.url) {
  console.error(
    "Usage: node scripts/preflight.mjs <mcp-url> [--auth none|oauth] [--sample '<json>']",
  );
  process.exit(2);
}

const results = await runPreflight({
  url: cli.url,
  auth: cli.auth,
  sample: cli.sample,
});

console.log(formatResultsTable(results));

const failed = results.some((r) => r.level === "fail");
process.exit(failed ? 1 : 0);