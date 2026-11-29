export async function readMcpJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    const dataLines = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    for (let i = dataLines.length - 1; i >= 0; i -= 1) {
      const line = dataLines[i];
      if (!line) continue;
      try {
        return JSON.parse(line) as unknown;
      } catch {
        continue;
      }
    }
    throw new Error(`Unable to parse MCP response body: ${text.slice(0, 120)}`);
  }
}