import { useState } from "react";
import { useMutation } from "convex/react";
import { Plus, Trash2, X } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askConfirm } from "@/lib/dialogs";
import { readLocal, writeLocal } from "@/lib/local-vars";

type Row = { key: string; value: string; local: boolean };

/**
 * Edits one environment. A "local" variable's value is kept in this browser
 * only; the saved copy in Convex has just its name.
 */
export function EnvironmentEditor({
  env,
  workspaceId,
  onClose,
  onSaved,
}: {
  /** The environment to edit, or null for a new one: nothing is created until Save. */
  env: Doc<"environments"> | null;
  workspaceId: Id<"workspaces">;
  onClose: () => void;
  onSaved?: (id: Id<"environments">) => void;
}) {
  const create = useMutation(api.environments.create);
  const update = useMutation(api.environments.update);
  const remove = useMutation(api.environments.remove);
  const [name, setName] = useState(env?.name ?? "New environment");
  const [rows, setRows] = useState<Row[]>(
    (env?.vars ?? []).map((v) => ({ ...v, value: v.local ? readLocal(env!._id, v.key) : v.value })),
  );
  const [busy, setBusy] = useState(false);

  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save() {
    setBusy(true);
    try {
      const vars = rows.filter((r) => r.key.trim());
      let id: Id<"environments">;
      if (env) {
        id = env._id;
        await update({ id, name, vars });
      } else {
        id = await create({ workspaceId, name, vars });
      }
      for (const r of rows) if (r.local && r.key.trim()) writeLocal(id, r.key.trim(), r.value);
      onSaved?.(id);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-xl border bg-card p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Environment name" className="font-semibold" />
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X /></Button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Use a variable as <code>{"{{name}}"}</code> in the URL, headers, body or auth. Tick <b>Local only</b> for
          secrets: their value stays in this browser and is never saved to your account.
        </p>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input value={r.key} placeholder="name" onChange={(e) => set(i, { key: e.target.value })} className="font-mono" />
              <Input
                value={r.value}
                placeholder="value"
                type={r.local ? "password" : "text"}
                onChange={(e) => set(i, { value: e.target.value })}
                className="font-mono"
              />
              <label className="flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
                <input type="checkbox" checked={r.local} onChange={(e) => set(i, { local: e.target.checked })} className="accent-primary" />
                Local only
              </label>
              <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setRows([...rows, { key: "", value: "", local: false }])}>
            <Plus /> Add variable
          </Button>
        </div>
        <div className="mt-5 flex justify-between">
          {env ? <Button
            variant="destructive"
            onClick={async () => {
              if (await askConfirm({ title: "Delete environment?", message: `“${env.name}” will be deleted.`, danger: true, submit: "Delete" })) {
                await remove({ id: env._id });
                onClose();
              }
            }}
          >
            <Trash2 /> Delete
          </Button> : <Button variant="ghost" onClick={onClose}>Cancel</Button>}
          <Button onClick={save} disabled={busy}>Save</Button>
        </div>
      </div>
    </div>
  );
}
