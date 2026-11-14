import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { Copy, Save, Send } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { askConfirm, notify } from "@/lib/dialogs";
import { IS_DESKTOP, useSender } from "@/lib/sender";
import { KVEditor } from "./KVEditor";
import { ResponseView, type ResponseState } from "./ResponseView";
import { METHODS, missingVars, prepare, renderVars, toCurl, type Method, type RequestDraft } from "@shared";

type Tab = "params" | "headers" | "body" | "auth";

function toDraft(r: Doc<"requests">): RequestDraft {
  return { name: r.name, method: r.method, url: r.url, params: r.params, headers: r.headers, body: r.body, auth: r.auth };
}

/** Edits one saved request and sends it. Mounted with key={request._id}, so its draft resets per request. */
export function RequestEditor({
  request,
  vars,
  onDeleted,
}: {
  request: Doc<"requests">;
  vars: Record<string, string>;
  onDeleted: () => void;
}) {
  const update = useMutation(api.requests.update);
  const remove = useMutation(api.requests.remove);
  const { send, mode, setMode } = useSender();
  const [draft, setDraft] = useState<RequestDraft>(() => toDraft(request));
  const [saved, setSaved] = useState<RequestDraft>(() => toDraft(request));
  const [tab, setTab] = useState<Tab>("params");
  const [response, setResponse] = useState<ResponseState>({ kind: "idle" });
  const [copied, setCopied] = useState(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (p: Partial<RequestDraft>) => setDraft((d) => ({ ...d, ...p }));

  const everything = [draft.url, ...draft.headers.map((h) => h.key + h.value), ...draft.params.map((p) => p.key + p.value), draft.body.text, draft.auth.token, draft.auth.password].join(" ");
  const missing = missingVars(everything, vars);

  // Edits save themselves shortly after you stop typing, and once more when you
  // switch to another request, so nothing is lost.
  const latest = useRef({ draft, dirty });
  useEffect(() => {
    latest.current = { draft, dirty };
  });
  const savedRef = useRef(saved);
  useEffect(() => {
    savedRef.current = saved;
  });

  function save() {
    const d = latest.current.draft;
    setSaved(d);
    return update({ id: request._id, ...d });
  }

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void save(), 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, dirty]);

  useEffect(
    () => () => {
      const { draft: d } = latest.current;
      if (JSON.stringify(d) !== JSON.stringify(savedRef.current)) void update({ id: request._id, ...d });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  async function run() {
    setResponse({ kind: "sending" });
    try {
      const result = await send(request.workspaceId, prepare(draft, vars), draft.url);
      setResponse({ kind: "done", result });
    } catch (err) {
      setResponse({ kind: "error", message: err instanceof Error ? err.message : "Request failed." });
    }
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "params", label: "Params", count: draft.params.filter((p) => p.enabled && p.key).length },
    { id: "headers", label: "Headers", count: draft.headers.filter((p) => p.enabled && p.key).length },
    { id: "body", label: "Body", count: draft.body.type === "none" ? 0 : 1 },
    { id: "auth", label: "Auth", count: draft.auth.type === "none" ? 0 : 1 },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <Input value={draft.name} onChange={(e) => patch({ name: e.target.value })} aria-label="Request name" className="max-w-xs border-transparent bg-transparent font-semibold" />
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const curl = toCurl(prepare(draft, vars));
              try {
                await navigator.clipboard.writeText(curl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                await notify("Copy this cURL command", curl);
              }
            }}
          >
            <Copy /> {copied ? "Copied" : "Copy cURL"}
          </Button>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Save className="size-3.5" /> {dirty ? "Saving…" : "Saved"}
          </span>
          <Button
            variant="destructive"
            size="sm"
            onClick={async () => {
              if (await askConfirm({ title: "Delete request?", message: `“${request.name}” will be deleted.`, danger: true, submit: "Delete" })) {
                await remove({ id: request._id });
                onDeleted();
              }
            }}
          >
            Delete
          </Button>
        </div>
      </div>

      <div className="flex gap-2 p-4 pb-2">
        <select
          value={draft.method}
          onChange={(e) => patch({ method: e.target.value as Method })}
          aria-label="Method"
          className="h-9 rounded-lg border bg-input/30 px-2 font-mono text-sm font-semibold"
        >
          {METHODS.map((m) => <option key={m}>{m}</option>)}
        </select>
        <Input
          value={draft.url}
          onChange={(e) => patch({ url: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter") void run(); }}
          placeholder="https://api.example.com/{{path}}"
          aria-label="URL"
          className="h-9 font-mono"
        />
        {!IS_DESKTOP && <select
          value={mode}
          onChange={(e) => setMode(e.target.value as "cloud" | "browser")}
          aria-label="Send from"
          title="Cloud can't reach localhost; This browser can, if the server allows CORS"
          className="h-9 rounded-lg border bg-input/30 px-2 text-sm"
        >
          <option value="cloud">Send via cloud</option>
          <option value="browser">Send from this browser</option>
        </select>}
        <Button size="lg" onClick={run} disabled={response.kind === "sending" || draft.url.trim() === ""}>
          <Send /> Send
        </Button>
      </div>
      {missing.length > 0 && (
        <p className="px-4 pb-1 text-xs text-yellow-400">
          Not defined in this environment: {missing.map((m) => `{{${m}}}`).join(", ")}
        </p>
      )}
      {draft.url.includes("{{") && renderVars(draft.url, vars) !== draft.url && (
        <p className="truncate px-4 pb-1 font-mono text-xs text-muted-foreground">→ {renderVars(draft.url, vars)}</p>
      )}

      <div className="flex gap-1 px-4">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-sm ${tab === t.id ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}{t.count ? <span className="ml-1 text-primary">{t.count}</span> : null}
          </button>
        ))}
      </div>
      <div className="max-h-64 overflow-auto p-4">
        {tab === "params" && <KVEditor rows={draft.params} onChange={(params) => patch({ params })} />}
        {tab === "headers" && <KVEditor rows={draft.headers} onChange={(headers) => patch({ headers })} />}
        {tab === "body" && (
          <div className="space-y-3">
            <select
              value={draft.body.type}
              onChange={(e) => patch({ body: { ...draft.body, type: e.target.value as RequestDraft["body"]["type"] } })}
              aria-label="Body type"
              className="h-8 rounded-lg border bg-input/30 px-2 text-sm"
            >
              <option value="none">No body</option>
              <option value="json">JSON</option>
              <option value="text">Text</option>
              <option value="form">Form (urlencoded)</option>
            </select>
            {(draft.body.type === "json" || draft.body.type === "text") && (
              <Textarea
                value={draft.body.text}
                onChange={(e) => patch({ body: { ...draft.body, text: e.target.value } })}
                rows={8}
                spellCheck={false}
                className="font-mono text-xs"
              />
            )}
            {draft.body.type === "form" && (
              <KVEditor rows={draft.body.form} onChange={(form) => patch({ body: { ...draft.body, form } })} />
            )}
          </div>
        )}
        {tab === "auth" && (
          <div className="max-w-md space-y-3">
            <select
              value={draft.auth.type}
              onChange={(e) => patch({ auth: { ...draft.auth, type: e.target.value as RequestDraft["auth"]["type"] } })}
              aria-label="Auth type"
              className="h-8 rounded-lg border bg-input/30 px-2 text-sm"
            >
              <option value="none">No auth</option>
              <option value="bearer">Bearer token</option>
              <option value="basic">Basic auth</option>
            </select>
            {draft.auth.type === "bearer" && (
              <Input value={draft.auth.token} placeholder="Token, or {{token}}" onChange={(e) => patch({ auth: { ...draft.auth, token: e.target.value } })} className="font-mono" />
            )}
            {draft.auth.type === "basic" && (
              <>
                <Input value={draft.auth.username} placeholder="Username" onChange={(e) => patch({ auth: { ...draft.auth, username: e.target.value } })} />
                <Input value={draft.auth.password} placeholder="Password" type="password" onChange={(e) => patch({ auth: { ...draft.auth, password: e.target.value } })} />
              </>
            )}
            {draft.auth.type !== "none" && (
              <p className="text-xs text-muted-foreground">
                Saved with the request. For real secrets, put <code>{"{{name}}"}</code> here and make the variable “Local only”.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col border-t">
        <ResponseView state={response} />
      </div>
    </div>
  );
}
