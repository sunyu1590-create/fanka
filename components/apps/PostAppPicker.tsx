"use client";

import { useState } from "react";
import { Plus, Search, X } from "lucide-react";

export type LinkedAppSummary = {
  id: string;
  slug: string;
  name: string;
  subtitle: string | null;
  status: string;
};

/**
 * 帖子发布器中的关联应用选择器：
 * 以 app_id 为唯一真源搜索已上架应用并插入关联，不复制易过期字段。
 */
export function PostAppPicker({
  selected,
  onChange,
}: {
  selected: LinkedAppSummary[];
  onChange: (next: LinkedAppSummary[]) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<LinkedAppSummary[]>([]);
  const [searching, setSearching] = useState(false);

  async function runSearch() {
    setSearching(true);
    try {
      const res = await fetch(`/api/v1/apps/discover?q=${encodeURIComponent(q.trim())}&pageSize=8`, { cache: "no-store" });
      const json = await res.json();
      setResults(json.data?.items || []);
    } finally {
      setSearching(false);
    }
  }

  return (
    <div style={{ padding: 12, borderRadius: 10, border: "1px solid var(--line, #ddd)" }}>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索已上架 HEIKA APPS 应用…"
          style={{ flex: 1, padding: "6px 10px", fontSize: 13 }}
        />
        <button type="button" onClick={() => void runSearch()} disabled={searching} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 10px" }}>
          <Search size={14} /> 搜索
        </button>
      </div>

      {results.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
          {results.map((item) => {
            const exists = selected.some((s) => s.id === item.id);
            return (
              <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                <span>{item.name}</span>
                <button
                  type="button"
                  disabled={exists}
                  onClick={() => onChange([...selected, item])}
                  style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  <Plus size={13} /> {exists ? "已关联" : "关联"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {selected.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {selected.map((app) => (
            <span key={app.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 8px", borderRadius: 999, border: "1px solid var(--line, #ccc)", fontSize: 12 }}>
              {app.name}
              <button type="button" aria-label={`移除关联 ${app.name}`} onClick={() => onChange(selected.filter((x) => x.id !== app.id))}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
