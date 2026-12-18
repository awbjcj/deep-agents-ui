"use client";

import { useCallback, useMemo, useState } from "react";
import type { JsonLine } from "@/lib/json-file-preview";

/** Manage snapshot-bound fold state, branch indices, and stable toggles for JsonFileView. */
export function useJsonFolds(rows: JsonLine[] | null) {
  const [folds, setFolds] = useState({ rows, collapsed: new Set<number>() });
  let collapsed = folds.collapsed;
  if (folds.rows !== rows) {
    collapsed = new Set<number>();
    setFolds({ rows, collapsed });
  }
  const branches = useMemo(
    () =>
      rows?.flatMap((row, i) => (i > 0 && row.end !== undefined ? [i] : [])) ??
      [],
    [rows]
  );
  const toggle = useCallback(
    (index: number) => {
      setFolds((current) => {
        const next = new Set(current.rows === rows ? current.collapsed : []);
        if (!next.delete(index)) next.add(index);
        return { rows, collapsed: next };
      });
    },
    [rows]
  );
  const toggleAll = useCallback(() => {
    setFolds((current) => {
      const active = current.rows === rows ? current.collapsed : new Set();
      return {
        rows,
        collapsed: active.size ? new Set() : new Set(branches),
      };
    });
  }, [rows, branches]);
  return { collapsed, branches, toggle, toggleAll };
}
