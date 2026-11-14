import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { formatDuration, formatSize, prettyBody, type SendResult } from "@shared";

export type ResponseState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string }
  | { kind: "done"; result: SendResult };

function statusColor(status: number) {
  if (status >= 200 && status < 300) return "text-green-400";
  if (status >= 300 && status < 400) return "text-yellow-400";
  return "text-red-400";
}

export function ResponseView({ state }: { state: ResponseState }) {
  const [tab, setTab] = useState<"body" | "headers">("body");
  if (state.kind === "idle") {
    return <p className="p-4 text-sm text-muted-foreground">Send a request to see the response here.</p>;
  }
  if (state.kind === "sending") {
    return <div className="p-4"><Spinner className="size-5" /></div>;
  }
  if (state.kind === "error") {
    return (
      <div className="p-4">
        <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>
      </div>
    );
  }
  const { result } = state;
  const contentType = result.headers.find((h) => h.key.toLowerCase() === "content-type")?.value ?? "";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-4 border-b px-4 py-2 text-sm">
        <span className={`font-semibold ${statusColor(result.status)}`}>{result.status} {result.statusText}</span>
        <span className="text-muted-foreground">{formatDuration(result.durationMs)}</span>
        <span className="text-muted-foreground">{formatSize(result.size)}{result.truncated ? " (cut off)" : ""}</span>
        <div className="ml-auto flex gap-1">
          {(["body", "headers"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-md px-2 py-1 text-xs capitalize ${tab === t ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {t === "headers" ? `Headers (${result.headers.length})` : "Body"}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4 font-mono text-xs">
        {tab === "body" ? (
          <pre className="whitespace-pre-wrap break-words">{prettyBody(result.body, contentType) || "(empty body)"}</pre>
        ) : (
          <table className="w-full">
            <tbody>
              {result.headers.map((h, i) => (
                <tr key={i} className="align-top">
                  <td className="whitespace-nowrap pr-4 text-muted-foreground">{h.key}</td>
                  <td className="break-all">{h.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
