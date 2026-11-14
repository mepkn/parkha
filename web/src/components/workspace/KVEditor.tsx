import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { KV } from "@shared";

export function KVEditor({
  rows,
  onChange,
  keyPlaceholder = "Name",
  valuePlaceholder = "Value",
}: {
  rows: KV[];
  onChange: (rows: KV[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
}) {
  const set = (i: number, patch: Partial<KV>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => set(i, { enabled: e.target.checked })}
            aria-label="Enabled"
            className="size-4 accent-primary"
          />
          <Input value={row.key} placeholder={keyPlaceholder} onChange={(e) => set(i, { key: e.target.value })} className="font-mono" />
          <Input value={row.value} placeholder={valuePlaceholder} onChange={(e) => set(i, { value: e.target.value })} className="font-mono" />
          <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <X />
          </Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => onChange([...rows, { key: "", value: "", enabled: true }])}>
        <Plus /> Add
      </Button>
    </div>
  );
}
