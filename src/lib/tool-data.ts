/** A bounded view of a tool payload. The original stays available in Raw. */
const MAX_ENTRIES = 50;
const MAX_DEPTH = 8;
const MAX_NODES = 250;

export interface ToolField {
  key: string;
  label: string;
  value: unknown;
  group?: ToolGroup;
}

export interface ToolGroup {
  list: boolean;
  count: number;
  fields: ToolField[];
  numericSummary?: string;
}

function formatCompactNumbers(value: unknown): string | undefined {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every((entry) => typeof entry === "number")
  ) {
    return undefined;
  }
  return (
    value.slice(0, MAX_ENTRIES).join(", ") +
    (value.length > MAX_ENTRIES ? " … (see raw result)" : "")
  );
}

export function toolData(value: object, compact: boolean): ToolGroup {
  let remaining = MAX_NODES;

  function group(data: object, depth: number): ToolGroup {
    const list = Array.isArray(data);
    const keys = list ? null : Object.keys(data);
    const count = Array.isArray(data) ? data.length : keys!.length;
    const fields: ToolField[] = [];
    const numericSummary =
      compact && depth === 0 ? formatCompactNumbers(data) : undefined;
    if (depth >= MAX_DEPTH) return { list, count, fields, numericSummary };

    // Reserve space for siblings before descending into large branches.
    const limit = Math.min(count, MAX_ENTRIES, remaining);
    remaining -= limit;
    for (let i = 0; i < limit; i++) {
      const key = keys?.[i] ?? String(i);
      let item: unknown = (data as Record<string, unknown>)[key];
      let label = list
        ? `Item ${i + 1}`
        : compact
          ? key.replaceAll("_", " ")
          : key;
      if (
        compact &&
        list &&
        item &&
        typeof item === "object" &&
        !Array.isArray(item)
      ) {
        const record = item as Record<string, unknown>;
        const identity =
          typeof record.path === "string" && record.path ? "path" : "name";
        const title = record[identity];
        if (typeof title === "string" && title) {
          label = title;
          const details = { ...record };
          delete details[identity];
          item = Object.keys(details).length ? details : undefined;
        }
      }
      if (compact) {
        const summary = formatCompactNumbers(item);
        if (summary !== undefined) item = summary;
      }
      fields.push({
        key,
        label: label || '""',
        value: item,
        group:
          item && typeof item === "object" ? group(item, depth + 1) : undefined,
      });
    }
    return { list, count, fields, numericSummary };
  }
  return group(value, 0);
}
