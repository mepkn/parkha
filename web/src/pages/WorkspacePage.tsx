import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { FileDown, FolderPlus, LogOut, Plus, Settings2, Trash2 } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { EnvironmentEditor } from "@/components/workspace/EnvironmentEditor";
import { RequestTree } from "@/components/workspace/RequestTree";
import { RequestEditor } from "@/components/workspace/RequestEditor";
import { askConfirm, askText, notify } from "@/lib/dialogs";
import { IS_DESKTOP } from "@/lib/sender";
import { readLocal } from "@/lib/local-vars";
import { emptyDraft, fromCurl, formatDuration } from "@shared";

// The hidden title bar has no native double-click-to-zoom, so do it here.
function toggleMaximise(e: React.MouseEvent) {
  if (e.target !== e.currentTarget) return;
  void import("@wailsio/runtime").then(({ Window }) => Window.ToggleMaximise());
}

export function WorkspacePage() {
  const { signOut } = useAuthActions();
  const workspaces = useQuery(api.workspaces.list);
  const createWorkspace = useMutation(api.workspaces.create);
  const [chosen, setChosen] = useState<Id<"workspaces"> | null>(null);

  if (workspaces === undefined) {
    return <div className="grid min-h-screen place-items-center"><Spinner className="size-6" /></div>;
  }
  const current = workspaces.find((w) => w._id === chosen) ?? workspaces[0];
  if (!current) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="space-y-3 text-center">
          <h1 className="text-xl font-bold">Welcome to Parkha</h1>
          <p className="text-sm text-muted-foreground">Start with a workspace for your requests.</p>
          <Button onClick={() => createWorkspace({ name: "My workspace" })}>Create workspace</Button>
          <div><Button variant="ghost" size="sm" onClick={() => void signOut()}>Sign out</Button></div>
        </div>
      </div>
    );
  }
  return (
    <WorkspaceView
      key={current._id}
      workspaces={workspaces}
      workspace={current}
      onPick={setChosen}
      onSignOut={() => void signOut()}
    />
  );
}

function WorkspaceView({
  workspaces,
  workspace,
  onPick,
  onSignOut,
}: {
  workspaces: Doc<"workspaces">[];
  workspace: Doc<"workspaces">;
  onPick: (id: Id<"workspaces">) => void;
  onSignOut: () => void;
}) {
  const data = useQuery(api.workspaces.get, { id: workspace._id });
  const history = useQuery(api.history.list, { workspaceId: workspace._id });
  const createWorkspace = useMutation(api.workspaces.create);
  const removeWorkspace = useMutation(api.workspaces.remove);
  const renameWorkspace = useMutation(api.workspaces.rename);
  const [editingWorkspace, setEditingWorkspace] = useState(false);
  const [wsName, setWsName] = useState("");
  const createRequest = useMutation(api.requests.create);
  const createFolder = useMutation(api.folders.create);
  const removeFolder = useMutation(api.folders.remove);
  const renameFolder = useMutation(api.folders.rename);
  const reorderFolders = useMutation(api.folders.reorder);
  const renameRequest = useMutation(api.requests.rename);
  const moveRequest = useMutation(api.requests.move);

  const [selected, setSelected] = useState<Id<"requests"> | null>(null);
  const [envId, setEnvId] = useState<Id<"environments"> | "">("");
  const [editingEnv, setEditingEnv] = useState<Id<"environments"> | "new" | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggleFolder = (id: string) =>
    setCollapsed((c) => {
      const next = new Set(c);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const env = data?.environments.find((e) => e._id === envId);
  const vars = useMemo(() => {
    const out: Record<string, string> = {};
    for (const v of env?.vars ?? []) out[v.key] = v.local ? readLocal(env!._id, v.key) : v.value;
    return out;
    // Re-read local values whenever the editor closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [env, editingEnv]);

  if (data === undefined || data === null) {
    return <div className="grid min-h-screen place-items-center"><Spinner className="size-6" /></div>;
  }
  const request = data.requests.find((r) => r._id === selected);
  const editingEnvDoc = data.environments.find((e) => e._id === editingEnv);

  async function newRequest(folderId?: Id<"folders">, draft = emptyDraft()) {
    const id = await createRequest({ workspaceId: workspace._id, folderId, ...draft });
    setSelected(id);
  }

  async function importCurl() {
    const text = await askText({ title: "Import cURL", placeholder: "curl https://api.example.com -H 'Accept: application/json'", multiline: true, submit: "Import" });
    if (!text) return;
    const draft = fromCurl(text);
    if (!draft) {
      await notify("Couldn't import", "That doesn't look like a cURL command with a URL.");
      return;
    }
    await newRequest(undefined, draft);
  }

  return (
    <div className="flex h-screen flex-col">
      <header onDoubleClick={IS_DESKTOP ? toggleMaximise : undefined} className={`drag select-none flex h-12 shrink-0 items-center gap-2 border-b bg-card pr-3 pt-1.5 text-sm ${IS_DESKTOP ? "pl-[92px]" : "pl-3"}`}>
        <div className="no-drag flex items-center gap-2">

          {!IS_DESKTOP && <img src="/favicon.svg?v=2" alt="" className="size-6" />}
          <select
            value={workspace._id}
            onChange={(e) => onPick(e.target.value as Id<"workspaces">)}
            aria-label="Workspace"
            className="h-7 w-48 rounded-lg border bg-input/30 px-2 text-sm font-semibold"
          >
            {workspaces.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
          </select>
          <Button variant="outline" size="icon-sm" aria-label="Edit workspace" onClick={() => { setWsName(workspace.name); setEditingWorkspace(true); }}><Settings2 /></Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const name = await askText({ title: "New workspace", placeholder: "Workspace name", submit: "Create" });
              if (name) onPick(await createWorkspace({ name }));
            }}
          >
            <Plus /> Workspace
          </Button>
        </div>
        <div className="no-drag ml-auto flex items-center gap-2">

          <select
            value={envId}
            onChange={(e) => setEnvId(e.target.value as Id<"environments"> | "")}
            aria-label="Environment"
            className="h-7 rounded-lg border bg-input/30 px-2"
          >
            <option value="">No environment</option>
            {data.environments.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
          </select>
          {env && <Button variant="outline" size="icon-sm" aria-label="Edit environment" onClick={() => setEditingEnv(env._id)}><Settings2 /></Button>}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEditingEnv("new")}
          >
            <Plus /> Environment
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
      <aside className="flex w-72 shrink-0 flex-col border-r bg-card">
        <div className="flex gap-1 p-2">
          <Button size="sm" className="flex-1" onClick={() => void newRequest()}><Plus /> Request</Button>
          <Button variant="outline" size="icon-sm" aria-label="New folder" onClick={async () => {
            const name = await askText({ title: "New folder", placeholder: "Folder name", submit: "Create" });
            if (name) await createFolder({ workspaceId: workspace._id, name });
          }}><FolderPlus /></Button>
          <Button variant="outline" size="icon-sm" aria-label="Import cURL" onClick={() => void importCurl()}><FileDown /></Button>
        </div>

        <nav className="min-h-0 flex-1 overflow-auto px-2 pb-2">
          <RequestTree
            folders={data.folders}
            requests={data.requests}
            selected={selected}
            collapsed={collapsed}
            onToggle={toggleFolder}
            onSelect={setSelected}
            onAddRequest={(folderId) => void newRequest(folderId)}
            onDeleteFolder={async (f) => {
              if (await askConfirm({ title: "Delete folder?", message: `“${f.name}” and its requests will be deleted.`, danger: true, submit: "Delete" })) void removeFolder({ id: f._id });
            }}
            onRenameFolder={(id, name) => renameFolder({ id, name })}
            onRenameRequest={(id, name) => renameRequest({ id, name })}
            onMove={(id, folderId, index) => moveRequest({ id, folderId, index })}
            onReorderFolders={(ids) => reorderFolders({ workspaceId: workspace._id, ids })}
          />
          {data.requests.length === 0 && data.folders.length === 0 && <p className="px-2 pt-1 text-sm text-muted-foreground">No requests yet.</p>}
        </nav>

        {showHistory && (
          <div className="max-h-48 overflow-auto border-t p-2 text-xs">
            {(history ?? []).length === 0 && <p className="text-muted-foreground">Nothing sent yet.</p>}
            {(history ?? []).map((h) => (
              <div key={h._id} className="flex items-center gap-2 py-0.5 font-mono">
                <span className={h.status >= 200 && h.status < 400 ? "text-green-400" : "text-red-400"}>{h.status || "ERR"}</span>
                <span className="w-10 shrink-0">{h.method}</span>
                <span className="truncate" title={h.url}>{h.url}</span>
                <span className="ml-auto shrink-0 text-muted-foreground">{formatDuration(h.durationMs)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1 border-t p-2">
          <Button variant={showHistory ? "secondary" : "ghost"} size="sm" onClick={() => setShowHistory(!showHistory)}>History</Button>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={onSignOut}><LogOut /> Sign out</Button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {request ? (
          <RequestEditor key={request._id} request={request} vars={vars} onDeleted={() => setSelected(null)} />
        ) : (
          <div className="grid flex-1 place-items-center text-sm text-muted-foreground">Pick a request, or create one.</div>
        )}
      </main>
      </div>
      {editingWorkspace && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setEditingWorkspace(false)}>
          <form
            className="w-full max-w-md space-y-4 rounded-xl border bg-card p-5"
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (wsName.trim() && wsName.trim() !== workspace.name) await renameWorkspace({ id: workspace._id, name: wsName.trim() });
              setEditingWorkspace(false);
            }}
          >
            <h2 className="text-base font-semibold">Workspace</h2>
            <Input autoFocus value={wsName} onChange={(e) => setWsName(e.target.value)} aria-label="Workspace name" />
            <div className="flex justify-between">
              <Button
                type="button"
                variant="destructive"
                onClick={async () => {
                  if (await askConfirm({ title: "Delete workspace?", message: `“${workspace.name}” and everything in it will be deleted.`, danger: true, submit: "Delete" })) {
                    setEditingWorkspace(false);
                    void removeWorkspace({ id: workspace._id });
                  }
                }}
              >
                <Trash2 /> Delete
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </div>
      )}
      {(editingEnvDoc || editingEnv === "new") && (
        <EnvironmentEditor
          key={editingEnv}
          env={editingEnvDoc ?? null}
          workspaceId={workspace._id}
          onClose={() => setEditingEnv(null)}
          onSaved={(id) => setEnvId(id)}
        />
      )}
    </div>
  );
}
