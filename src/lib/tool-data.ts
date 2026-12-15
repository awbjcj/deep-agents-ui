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
}

export function toolData(value: object, compact: boolean): ToolGroup {
  let remaining = MAX_NODES;

  function group(data: object, depth: number): ToolGroup {
    const list = Array.isArray(data);
    const keys = list ? null : Object.keys(data);
    const count = Array.isArray(data) ? data.length : keys!.length;
    const fields: ToolField[] = [];
    if (depth >= MAX_DEPTH) return { list, count, fields };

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
        const identity = typeof record.path === "string" ? "path" : "name";
        const title = record[identity];
        if (typeof title === "string" && title) {
          label = title;
          const details = { ...record };
          delete details[identity];
          item = Object.keys(details).length ? details : undefined;
        }
      }
      if (
        compact &&
        Array.isArray(item) &&
        item.length &&
        item.every((entry) => typeof entry === "number")
      ) {
        item =
          item.slice(0, MAX_ENTRIES).join(", ") +
          (item.length > MAX_ENTRIES ? " … (see raw result)" : "");
      }
      fields.push({
        key,
        label: label || '""',
        value: item,
        group:
          item && typeof item === "object" ? group(item, depth + 1) : undefined,
      });
    }
    return { list, count, fields };
  }
  return group(value, 0);
}
