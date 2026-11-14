import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  closestCenter, closestCorners, DndContext, type CollisionDetection, DragOverlay, PointerSensor, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronRight, Folder, FolderOpen, Pencil, Plus, Trash2 } from "lucide-react";
import type { Doc, Id } from "@convex/_generated/dataModel";

const methodShort: Record<string, string> = { DELETE: "DEL", PATCH: "PTCH", OPTIONS: "OPT" };
const methodColor: Record<string, string> = {
  GET: "text-green-400", POST: "text-yellow-400", PUT: "text-blue-400", PATCH: "text-purple-400", DELETE: "text-red-400",
};

const LOOSE = "loose";

// A dragged folder only compares itself with other folders (a folder's block is tall and
// would otherwise always be closest to itself); a dragged request uses corners to find rows.
const collisionDetection: CollisionDetection = (args) =>
  String(args.active.id).startsWith("folder:")
    ? closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => String(c.id).startsWith("folder:")) })
    : closestCorners(args);
type Layout = { folders: string[]; items: Record<string, string[]> }; // items: container -> request ids

const byOrder = (a: { order?: number; _creationTime: number }, b: { order?: number; _creationTime: number }) =>
  (a.order ?? Infinity) - (b.order ?? Infinity) || a._creationTime - b._creationTime;

function buildLayout(folders: Doc<"folders">[], requests: Doc<"requests">[]): Layout {
  const items: Record<string, string[]> = { [LOOSE]: [] };
  for (const f of folders) items[f._id] = [];
  for (const r of [...requests].sort(byOrder)) (items[r.folderId ?? LOOSE] ?? items[LOOSE]).push(r._id);
  return { folders: [...folders].sort(byOrder).map((f) => f._id), items };
}

/** The container (folder id or LOOSE) an over/active id belongs to. */
function containerOf(id: string, layout: Layout): string | null {
  if (id === LOOSE) return LOOSE;
  if (id.startsWith("folder:")) return id.slice(7);
  if (id.startsWith("body:")) return id.slice(5);
  for (const [c, ids] of Object.entries(layout.items)) if (ids.includes(id)) return c;
  return null;
}

type Props = {
  folders: Doc<"folders">[];
  requests: Doc<"requests">[];
  selected: Id<"requests"> | null;
  collapsed: Set<string>;
  onToggle: (folderId: string) => void;
  onSelect: (id: Id<"requests">) => void;
  onAddRequest: (folderId: Id<"folders">) => void;
  onDeleteFolder: (folder: Doc<"folders">) => void;
  onRenameFolder: (id: Id<"folders">, name: string) => Promise<unknown>;
  onRenameRequest: (id: Id<"requests">, name: string) => Promise<unknown>;
  onMove: (id: Id<"requests">, folderId: Id<"folders"> | null, index: number) => Promise<unknown>;
  onReorderFolders: (ids: Id<"folders">[]) => Promise<unknown>;
};

/** The sidebar: folders and requests you can rename (double-click) and drag to reorder or move. */
export function RequestTree(props: Props) {
  const { folders, requests, selected, collapsed } = props;
  const base = useMemo(() => buildLayout(folders, requests), [folders, requests]);
  const [override, setOverride] = useState<Layout | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const layout = override ?? base;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const reqById = useMemo(() => new Map(requests.map((r) => [r._id as string, r])), [requests]);
  const folderById = useMemo(() => new Map(folders.map((f) => [f._id as string, f])), [folders]);

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
    setOverride(base);
  }

  // Moving a request across containers happens live, so the list opens a gap where it will land.
  function onDragOver(e: DragOverEvent) {
    const active = String(e.active.id);
    if (!reqById.has(active) || !e.over) return;
    setOverride((cur) => {
      const l = cur ?? base;
      const from = containerOf(active, l);
      const to = containerOf(String(e.over!.id), l);
      if (from === null || to === null || from === to) return cur;
      const without = l.items[from].filter((x) => x !== active);
      const target = [...l.items[to]];
      const overIndex = target.indexOf(String(e.over!.id));
      target.splice(overIndex >= 0 ? overIndex : target.length, 0, active);
      return { ...l, items: { ...l.items, [from]: without, [to]: target } };
    });
  }

  async function onDragEnd(e: DragEndEvent) {
    const active = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    let next = override ?? base;
    setActiveId(null);

    if (active.startsWith("folder:")) {
      const from = next.folders.indexOf(active.slice(7));
      // Dropping on a folder's header, body or one of its requests all mean "that folder".
      const overContainer = over ? containerOf(over, next) : null;
      const to = overContainer && overContainer !== LOOSE ? next.folders.indexOf(overContainer) : -1;
      if (from === -1 || to === -1 || from === to) return setOverride(null);
      const ids = arrayMove(next.folders, from, to);
      setOverride({ ...next, folders: ids });
      await props.onReorderFolders(ids as Id<"folders">[]);
      return setOverride(null);
    }

    const container = containerOf(active, next);
    if (container === null) return setOverride(null);
    if (over && containerOf(over, next) === container && over !== active && !over.startsWith("folder:") && !over.startsWith("body:") && over !== LOOSE) {
      const list = next.items[container];
      const from = list.indexOf(active);
      const to = list.indexOf(over);
      if (from !== -1 && to !== -1) next = { ...next, items: { ...next.items, [container]: arrayMove(list, from, to) } };
    }
    const index = next.items[container].indexOf(active);
    setOverride(next);
    const r = reqById.get(active);
    const unchanged = r && (r.folderId ?? LOOSE) === container && base.items[container].indexOf(active) === index;
    if (!unchanged) await props.onMove(active as Id<"requests">, container === LOOSE ? null : (container as Id<"folders">), index);
    setOverride(null);
  }

  const activeReq = activeId ? reqById.get(activeId) : undefined;
  const activeFolder = activeId?.startsWith("folder:") ? folderById.get(activeId.slice(7)) : undefined;

  return (
    <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setActiveId(null); setOverride(null); }}>
      <SortableContext items={layout.folders.map((id) => `folder:${id}`)} strategy={verticalListSortingStrategy}>
        {layout.folders.map((fid) => {
          const folder = folderById.get(fid);
          if (!folder) return null;
          return (
            <FolderBlock key={fid} folder={folder} count={layout.items[fid]?.length ?? 0} open={!collapsed.has(fid)} {...props}>
              <SortableContext items={layout.items[fid] ?? []} strategy={verticalListSortingStrategy}>
                {(layout.items[fid] ?? []).map((rid) => reqById.get(rid) && (
                  <RequestRow key={rid} request={reqById.get(rid)!} selected={selected === rid} indent onSelect={props.onSelect} onRename={props.onRenameRequest} />
                ))}
              </SortableContext>
            </FolderBlock>
          );
        })}
      </SortableContext>
      <LooseArea hasFolders={folders.length > 0}>
        <SortableContext items={layout.items[LOOSE]} strategy={verticalListSortingStrategy}>
          {layout.items[LOOSE].map((rid) => reqById.get(rid) && (
            <RequestRow key={rid} request={reqById.get(rid)!} selected={selected === rid} indent={false} onSelect={props.onSelect} onRename={props.onRenameRequest} />
          ))}
        </SortableContext>
      </LooseArea>
      <DragOverlay dropAnimation={null}>
        {activeReq && <div className="flex items-center gap-1 rounded-md border bg-popover px-2 py-1.5 text-sm shadow-lg"><span className={`w-6 font-mono text-[10px] font-bold ${methodColor[activeReq.method] ?? ""}`}>{methodShort[activeReq.method] ?? activeReq.method}</span>{activeReq.name}</div>}
        {activeFolder && <div className="flex items-center gap-1.5 rounded-md border bg-popover px-2 py-1.5 text-sm shadow-lg"><Folder className="size-4 text-primary" />{activeFolder.name}</div>}
      </DragOverlay>
    </DndContext>
  );
}

function LooseArea({ children, hasFolders }: { children: ReactNode; hasFolders: boolean }) {
  const { setNodeRef } = useDroppable({ id: LOOSE });
  // Min height keeps it a drop target for taking a request out of its folder.
  return <div ref={setNodeRef} className={hasFolders ? "mt-2 min-h-12" : "min-h-0"}>{children}</div>;
}

function FolderBlock({
  folder, count, open, children, onToggle, onAddRequest, onDeleteFolder, onRenameFolder,
}: Props & { folder: Doc<"folders">; count: number; open: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `folder:${folder._id}` });
  const { setNodeRef: setBodyRef } = useDroppable({ id: `body:${folder._id}` });
  const [editing, setEditing] = useState(false);

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }} className="mb-1">
      <div className="group flex items-center rounded-md hover:bg-accent/60" {...attributes} {...listeners}>
        {editing ? (
          <InlineName initial={folder.name} className="ml-6 flex-1" onDone={async (name) => { setEditing(false); if (name && name !== folder.name) await onRenameFolder(folder._id, name); }} />
        ) : (
          <button
            onClick={() => onToggle(folder._id)}
            onDoubleClick={() => setEditing(true)}
            aria-expanded={open}
            className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pl-1 pr-1 text-left text-sm font-medium"
          >
            <ChevronRight className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
            {open ? <FolderOpen className="size-4 shrink-0 text-primary" /> : <Folder className="size-4 shrink-0 text-primary" />}
            <span className="truncate">{folder.name}</span>
            <span className="ml-1 text-xs text-muted-foreground">{count}</span>
          </button>
        )}
        {!editing && (
          <span className="flex gap-0.5 pr-1 opacity-0 group-hover:opacity-100" onPointerDown={(e) => e.stopPropagation()}>
            <button aria-label="Rename folder" className="rounded p-1 hover:bg-accent" onClick={() => setEditing(true)}><Pencil className="size-3.5" /></button>
            <button aria-label="Add request to folder" className="rounded p-1 hover:bg-accent" onClick={() => onAddRequest(folder._id)}><Plus className="size-3.5" /></button>
            <button aria-label="Delete folder" className="rounded p-1 hover:bg-accent" onClick={() => onDeleteFolder(folder)}><Trash2 className="size-3.5" /></button>
          </span>
        )}
      </div>
      <div ref={setBodyRef} className={`ml-[13px] border-l pl-1 ${open ? "min-h-7" : "h-0 overflow-hidden"}`}>
        {open && children}
        {open && count === 0 && <p className="py-1 pl-3 text-xs text-muted-foreground">Empty: drop a request here</p>}
      </div>
    </div>
  );
}

function RequestRow({
  request, selected, indent, onSelect, onRename,
}: {
  request: Doc<"requests">; selected: boolean; indent: boolean;
  onSelect: (id: Id<"requests">) => void; onRename: (id: Id<"requests">, name: string) => Promise<unknown>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: request._id });
  const [editing, setEditing] = useState(false);
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className={`group flex items-center rounded-md hover:bg-accent ${selected ? "bg-accent" : ""}`}
      {...attributes}
      {...listeners}
    >
      {editing ? (
        <InlineName initial={request.name} className={`flex-1 ${indent ? "ml-9" : "ml-8"}`} onDone={async (name) => { setEditing(false); if (name && name !== request.name) await onRename(request._id, name); }} />
      ) : (
        <button
          onClick={() => onSelect(request._id)}
          onDoubleClick={() => setEditing(true)}
          className={`flex min-w-0 flex-1 items-center gap-1 py-1.5 pr-2 text-left text-sm ${indent ? "pl-3" : "pl-2"}`}
        >
          <span className={`w-6 shrink-0 font-mono text-[10px] font-bold ${methodColor[request.method] ?? "text-muted-foreground"}`}>{methodShort[request.method] ?? request.method}</span>
          <span className="truncate">{request.name}</span>
        </button>
      )}
      {!editing && (
        <button aria-label="Rename request" className="mr-1 rounded p-1 opacity-0 hover:bg-background group-hover:opacity-100" onPointerDown={(e) => e.stopPropagation()} onClick={() => setEditing(true)}>
          <Pencil className="size-3.5" />
        </button>
      )}
    </div>
  );
}

function InlineName({ initial, className, onDone }: { initial: string; className?: string; onDone: (name: string) => void }) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  // Enter, Escape and blur all end the edit; only the first counts.
  const finish = (name: string) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(value.trim());
        if (e.key === "Escape") finish("");
      }}
      onBlur={() => finish(value.trim())}
      className={`my-0.5 h-7 min-w-0 rounded-md border bg-input/30 px-2 text-sm outline-none focus-visible:border-ring ${className ?? ""}`}
    />
  );
}
