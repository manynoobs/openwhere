import { useMemo, useState } from "react";
import { buildIndex } from "../brands/model";
import { BrandSearch } from "../brands/Picker";
import type { Brand } from "./metrics";

// The brand field in Site check: the same search as the Brands tool, a step smaller.

export function BrandPicker({ brands, onPick, autoFocus }: { brands: Brand[]; onPick: (key: string) => void; autoFocus?: boolean }) {
  const ix = useMemo(() => buildIndex(brands), [brands]);
  const [q, setQ] = useState("");
  return (
    <BrandSearch
      ix={ix}
      query={q}
      onQuery={setQ}
      onPick={(b) => {
        onPick(b.k);
        setQ("");
      }}
      placeholder="Your brand, English or Chinese"
      label="Your brand"
      limit={6}
      compact
      autoFocus={autoFocus}
    />
  );
}
