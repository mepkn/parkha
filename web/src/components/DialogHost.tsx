import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { subscribeDialogs, type DialogRequest } from "@/lib/dialogs";

export function DialogHost() {
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [text, setText] = useState("");

  useEffect(() => subscribeDialogs((d) => { setText(d?.kind === "text" ? (d.initial ?? "") : ""); setDialog(d); }), []);
  if (!dialog) return null;

  function close(result: string | boolean | null | undefined) {
    const d = dialog!;
    setDialog(null);
    if (d.kind === "text") d.resolve(typeof result === "string" ? result : null);
    else if (d.kind === "confirm") d.resolve(result === true);
    else d.resolve();
  }

  const cancel = () => close(dialog.kind === "text" ? null : false);
  const submit = () => {
    if (dialog.kind === "text") {
      if (text.trim()) close(text);
    } else close(true);
  };

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onClick={cancel} onKeyDown={(e) => { if (e.key === "Escape") cancel(); }}>
      <form
        className="w-full max-w-md space-y-4 rounded-xl border bg-card p-5"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); submit(); }}
      >
        <h2 className="text-base font-semibold">{dialog.title}</h2>
        {dialog.kind === "text" && (dialog.multiline ? (
          <Textarea autoFocus rows={6} value={text} placeholder={dialog.placeholder} onChange={(e) => setText(e.target.value)} spellCheck={false} className="font-mono text-xs" />
        ) : (
          <Input autoFocus value={text} placeholder={dialog.placeholder} onChange={(e) => setText(e.target.value)} />
        ))}
        {dialog.kind !== "text" && <p className="text-sm text-muted-foreground">{dialog.message}</p>}
        <div className="flex justify-end gap-2">
          {dialog.kind !== "notice" && <Button type="button" variant="ghost" onClick={cancel}>Cancel</Button>}
          <Button type="submit" variant={dialog.kind === "confirm" && dialog.danger ? "destructive" : "default"} autoFocus={dialog.kind !== "text"}>
            {dialog.kind === "notice" ? "OK" : dialog.submit}
          </Button>
        </div>
      </form>
    </div>
  );
}
