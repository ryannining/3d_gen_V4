export interface JsonItemLineRange {
  index: number;
  id?: string;
  startLine: number;
  endLine: number;
  startChar: number;
  endChar: number;
}

/**
 * Computes the 1-based line number for a 0-based character offset in text.
 */
export function getLineNumberFromCharOffset(text: string, offset: number): number {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  for (let i = 0; i < clamped; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

/**
 * Extracts a 1-based line number from a JSON.parse SyntaxError message if available.
 */
export function extractJsonErrorLine(jsonText: string, errMessage: string): number | null {
  const lineMatch = /line\s+(\d+)/i.exec(errMessage);
  if (lineMatch) {
    const parsed = Number(lineMatch[1]);
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
  }
  const posMatch = /position\s+(\d+)/i.exec(errMessage);
  if (posMatch) {
    const pos = Number(posMatch[1]);
    if (Number.isFinite(pos) && pos >= 0) {
      return getLineNumberFromCharOffset(jsonText, pos);
    }
  }
  return null;
}

/**
 * Lightweight, zero-dependency structural scanner that locates exact 1-based line ranges
 * and character offsets for every element of a top-level JSON array (e.g. "primitives" or "sketches").
 * Resilient to custom formatting, extra blank lines, or in-progress edits.
 */
export function locateTopLevelArrayItemRanges(
  jsonText: string,
  arrayKey: string,
): JsonItemLineRange[] {
  const len = jsonText.length;
  let i = 0;
  let line = 1;

  const advance = () => {
    if (jsonText.charCodeAt(i) === 10) line++;
    i++;
  };

  const skipWhitespace = () => {
    while (i < len) {
      const ch = jsonText.charCodeAt(i);
      if (ch === 32 || ch === 9 || ch === 13 || ch === 10) {
        advance();
      } else {
        break;
      }
    }
  };

  const readString = (): { value: string; start: number; end: number } | null => {
    if (i >= len || jsonText.charCodeAt(i) !== 34) return null;
    const start = i;
    advance(); // skip opening "
    let out = '';
    while (i < len) {
      const ch = jsonText.charCodeAt(i);
      if (ch === 92) {
        // backslash escape
        advance();
        if (i < len) {
          out += jsonText[i];
          advance();
        }
      } else if (ch === 34) {
        advance(); // closing "
        return { value: out, start, end: i };
      } else {
        out += jsonText[i];
        advance();
      }
    }
    return { value: out, start, end: i };
  };

  const skipValue = () => {
    skipWhitespace();
    if (i >= len) return;
    const ch = jsonText.charCodeAt(i);
    if (ch === 34) {
      readString();
      return;
    }
    if (ch === 123 || ch === 91) {
      let depth = 0;
      while (i < len) {
        const c = jsonText.charCodeAt(i);
        if (c === 34) {
          readString();
          continue;
        }
        if (c === 123 || c === 91) {
          depth++;
          advance();
        } else if (c === 125 || c === 93) {
          depth--;
          advance();
          if (depth <= 0) return;
        } else {
          advance();
        }
      }
      return;
    }
    // primitive literal (number, true, false, null)
    while (i < len) {
      const c = jsonText.charCodeAt(i);
      if (c === 44 || c === 125 || c === 93 || c === 32 || c === 9 || c === 10 || c === 13) {
        break;
      }
      advance();
    }
  };

  skipWhitespace();
  if (i >= len || jsonText.charCodeAt(i) !== 123) return [];
  advance(); // enter root '{'

  while (i < len) {
    skipWhitespace();
    if (i >= len || jsonText.charCodeAt(i) === 125) break;
    if (jsonText.charCodeAt(i) === 44) {
      advance();
      continue;
    }

    const key = readString();
    if (!key) break;

    skipWhitespace();
    if (i >= len || jsonText.charCodeAt(i) !== 58) break;
    advance(); // ':'
    skipWhitespace();

    if (key.value === arrayKey && i < len && jsonText.charCodeAt(i) === 91) {
      // Found target top-level array '['
      advance(); // '['
      const items: JsonItemLineRange[] = [];
      let itemIndex = 0;

      while (i < len) {
        skipWhitespace();
        if (i >= len || jsonText.charCodeAt(i) === 93) break;
        if (jsonText.charCodeAt(i) === 44) {
          advance();
          continue;
        }

        const startChar = i;
        const startLine = line;
        skipValue();
        const endChar = i;
        const endLine = line;

        const slice = jsonText.slice(startChar, endChar);
        const idMatch = /"id"\s*:\s*"([^"]+)"/.exec(slice);

        items.push({
          index: itemIndex,
          id: idMatch?.[1],
          startLine,
          endLine,
          startChar,
          endChar,
        });
        itemIndex++;
      }

      return items;
    }

    skipValue();
  }

  return [];
}

/**
 * Finds the array item whose line span contains the given 1-based line number.
 */
export function findItemRangeAtLine(
  ranges: JsonItemLineRange[],
  lineNumber: number,
): JsonItemLineRange | null {
  for (const r of ranges) {
    if (lineNumber >= r.startLine && lineNumber <= r.endLine) {
      return r;
    }
  }
  return null;
}
