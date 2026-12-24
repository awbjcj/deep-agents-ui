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

function pendingGroup(data: object) {
  const list = Array.isArray(data);
  const keys = list ? [] : Object.keys(data);
  const group: ToolGroup = {
    list,
    count: list ? data.length : keys.length,
    fields: [],
  };
  return { data: data as Record<string, unknown>, keys, group };
}

function displayField(
  parent: ReturnType<typeof pendingGroup>,
  index: number,
  compact: boolean
): ToolField {
  const key = parent.keys[index] ?? String(index);
  let value = parent.data[key];
  let label = parent.group.list
    ? `Item ${index + 1}`
    : compact
      ? key.replaceAll("_", " ")
      : key;
  if (
    compact &&
    parent.group.list &&
    value &&
    typeof value === "object" &&
    !Array.isArray(value)
  ) {
    const record = value as Record<string, unknown>;
    const identity =
      typeof record.path === "string" && record.path ? "path" : "name";
    const title = record[identity];
    if (typeof title === "string" && title) {
      label = title;
      const details = { ...record };
      delete details[identity];
      value = Object.keys(details).length ? details : undefined;
    }
  }
  if (compact) value = formatCompactNumbers(value) ?? value;
  return { key, label: label || '""', value };
}

export function toolData(value: object, compact: boolean): ToolGroup {
  const root = pendingGroup(value);
  if (compact) root.group.numericSummary = formatCompactNumbers(value);
  let level = [root];
  let remaining = MAX_NODES;
  // Share each level's budget across siblings before descending into details.
  // A long run history must not crowd out another recording's status or error.
  for (let depth = 0; depth < MAX_DEPTH && level.length; depth++) {
    const next: typeof level = [];
    const width = Math.min(
      MAX_ENTRIES,
      Math.max(...level.map(({ group }) => group.count))
    );
    for (let i = 0; i < width; i++) {
      for (const parent of level) {
        if (i >= parent.group.count) continue;
        const field = displayField(parent, i, compact);
        if (field.value && typeof field.value === "object") {
          const child = pendingGroup(field.value);
          field.group = child.group;
          next.push(child);
        }
        parent.group.fields.push(field);
        if (--remaining === 0) return root.group;
      }
    }
    level = next;
  }
  return root.group;
}
