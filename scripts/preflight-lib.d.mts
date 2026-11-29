export type PreflightLevel = "pass" | "warn" | "fail";

export type PreflightResult = {
  id: string;
  level: PreflightLevel;
  message: string;
};

export function checkToolNameLength(
  name: string,
): { pass: true } | { pass: false; message: string };

export function checkToolTitle(
  title: unknown,
): { pass: true } | { pass: false; message: string };

export function checkReadOnlyAnnotation(
  annotations: { readOnlyHint?: unknown; destructiveHint?: unknown } | undefined,
): { pass: true } | { pass: false; message: string };

export function checkDescriptionLength(
  description: unknown,
): { pass: true } | { pass: false; message: string };

export function checkCatchAllTool(tool: {
  name: string;
  inputSchema?: { properties?: Record<string, unknown> };
}): { pass: true } | { pass: false; message: string };

export function scanForPromptInjection(
  text: unknown,
  context: string,
): { pass: true } | { pass: false; message: string };

export function checkErrorQuality(payload: unknown): {
  pass: boolean;
  message?: string;
};

export function runPreflight(options: {
  url: string;
  fetch?: typeof fetch;
  auth?: "none" | "oauth";
  sample?: string;
}): Promise<PreflightResult[]>;

export function formatResultsTable(results: PreflightResult[]): string;