// Robust JSON extraction for LLM responses.
//
// This module is intentionally PURE (no "server-only", no DB/AI imports) so it
// can be unit-tested standalone via `npx tsx scripts/test-pipeline-parse.mts`,
// which runs outside Next's bundler where the server-only guard would throw.
//
// Models wrap JSON in prose, ```json fences, or trailing commentary. We locate
// the first balanced JSON value (object or array), respecting string literals
// and escapes, and return exactly that substring.

/** Finds the index of the first `{` or `[` in text, or -1. */
function firstBracketIndex(text: string): number {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{" || text[i] === "[") return i;
  }
  return -1;
}

/**
 * Extracts the first balanced JSON object/array substring from arbitrary text.
 * Prefers the contents of a fenced ```json block if one is present.
 * Throws if no balanced JSON value can be found.
 */
export function extractFirstJson(raw: string): string {
  // Prefer a fenced block, which is where CLIs most reliably place JSON.
  const fence = raw.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  const text = fence ? fence[1] : raw;

  const start = firstBracketIndex(text);
  if (start === -1) {
    throw new Error("extractFirstJson: no '{' or '[' found in text");
  }

  const open = text[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (c === "\\") {
        escaped = true;
      } else if (c === '"') {
        inString = false;
      }
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === open) {
      depth++;
    } else if (c === close) {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  throw new Error("extractFirstJson: unterminated JSON value (no matching close bracket)");
}

/** Extracts and parses the first balanced JSON value from arbitrary text. */
export function parseJson<T>(raw: string): T {
  const slice = extractFirstJson(raw);
  try {
    return JSON.parse(slice) as T;
  } catch (err) {
    // Long prose answers often arrive with real line breaks or tabs inside a string
    // ("Bad control character in string literal"). Escaping them is lossless, so
    // try that before giving up; if it changes nothing, the first error stands.
    const repaired = escapeControlCharsInStrings(slice);
    if (repaired === slice) throw err;
    return JSON.parse(repaired) as T;
  }
}

/**
 * Escapes raw control characters (line breaks, tabs, …) found INSIDE JSON string
 * literals, which strict JSON forbids. Whitespace between values is left alone.
 */
export function escapeControlCharsInStrings(json: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (!inString) {
      if (c === '"') inString = true;
      out += c;
      continue;
    }
    if (escaped) {
      escaped = false;
      // A backslash followed by a real line break: keep it as an escaped line break.
      out += c === "\n" ? "n" : c === "\r" ? "r" : c === "\t" ? "t" : c;
      continue;
    }
    if (c === "\\") {
      escaped = true;
      out += c;
      continue;
    }
    if (c === '"') {
      inString = false;
      out += c;
      continue;
    }
    const code = c.charCodeAt(0);
    if (code < 0x20) {
      out +=
        c === "\n" ? "\\n" : c === "\r" ? "\\r" : c === "\t" ? "\\t" : "\\u" + code.toString(16).padStart(4, "0");
      continue;
    }
    out += c;
  }
  return out;
}
