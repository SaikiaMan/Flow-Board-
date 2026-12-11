"use client";
import { useEffect, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  pointerWithin,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import {
  PanelsTopLeft,
  Folder,
  FolderOpen,
  Plus,
  PanelLeft,
  ChevronRight,
  CircleCheck,
  Sparkles,
  Ellipsis,
  Columns3,
  SlidersHorizontal,
  Search,
  Check,
  PanelsLeftBottom,
  X,
  HardDrive,
  Orbit,
  ChevronDown,
} from "lucide-react";
import BoardList from "../components/BoardList";
import Editor, { type EditTarget, type Fields } from "../components/Editor";
import TaskComments from "../components/TaskComments";
import useCommentPreviews from "../components/useCommentPreviews";
import Summary from "../components/Summary";
import {
  type Workspace,
  type Card,
  seed,
  workspaceSchema,
  newBoard,
} from "../lib/board";

const KEY = "flowboard.workspace.v1";
import BoardFolder from "../components/BoardFolder";
import Workers from "../components/Workers";
import TaskFile from "../components/TaskFile";
import CloudGate from "../components/CloudGate";
import { cloudConfigured, reason, type SharedAccess } from "../lib/cloud";
import Dialog from "../components/Dialog";

export default function Home() {
  return cloudConfigured ? (
    <CloudGate>
      {(cloud) => <WorkspaceView key={cloud.id} cloud={cloud} />}
    </CloudGate>
  ) : (
    <WorkspaceView />
  );
}

function WorkspaceView({ cloud }: { cloud?: SharedAccess }) {
  const owner = !cloud || cloud.role === "owner";
  const writable = !cloud || cloud.role !== "viewer";
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [discussion, setDiscussion] = useState<Card | null>(null);

  const [space, setSpace] = useState<Workspace | null>(cloud?.space ?? null),
    [storage, setStorage] = useState(""),
    [locked, setLocked] = useState(false);
  const [edit, setEdit] = useState<EditTarget | null>(null),
    [summary, setSummary] = useState(false),
    [drawer, setDrawer] = useState(false);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [dragTitle, setDragTitle] = useState("");
  const sidebar = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState(""),
    [filters, setFilters] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    if (cloud) return;
    function read() {
      try {
        const raw = localStorage.getItem(KEY);
        setSpace(
          raw === null ? seed() : workspaceSchema.parse(JSON.parse(raw)),
        );
        setLocked(false);
      } catch {
        setSpace(seed());
        setLocked(true);
        setStorage(
          "Saved data could not be opened. This session uses a temporary demo.",
        );
      }
    }
    read();
    function sync(e: StorageEvent) {
      if (e.key === KEY || e.key === null) {
        read();
        setEdit(null);
        setSummary(false);
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [cloud]);
  useEffect(() => {
    if (!cloud && space && !locked) {
      try {
        const raw = JSON.stringify(space);
        if (localStorage.getItem(KEY) !== raw) localStorage.setItem(KEY, raw);
        setStorage("");
      } catch {
        setStorage(
          "Browser storage is unavailable. Changes last only for this session.",
        );
      }
    }
  }, [space, locked, cloud]);
  useEffect(() => {
    if (notice) {
      const id = setTimeout(() => setNotice(""), 2600);
      return () => clearTimeout(id);
    }
  }, [notice]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const board =
    space?.boards.find((b) => b.id === space.selected) || space?.boards[0];
  const previews = useCommentPreviews(cloud?.id, board?.id);
  useEffect(() => {
    setQuery("");
  }, [board?.id]);
  const selectionKey =
    cloud && "flowboard.board." + cloud.userId + "." + cloud.id;
  useEffect(() => {
    if (selectionKey && board?.id) {
      try {
        sessionStorage.setItem(selectionKey, board.id);
      } catch {
        /* Optional navigation preference. */
      }
    }
  }, [selectionKey, board?.id]);
  async function mutate(change: (draft: Workspace) => void, msg: string) {
    if (!space || saving.current) return;
    if (!writable) {
      setSaveError("Your viewer role has read-only access.");
      return;
    }
    const draft = structuredClone(space);
    change(draft);
    if (cloud) {
      saving.current = true;
      setPending(true);
      setSaveError("");
      try {
        await cloud.save(space, draft);
      } catch (error) {
        setSaveError(
          "Changes were not saved. " +
            reason(error) +
            " Use Reload workspace to check your current access and data.",
        );
        return;
      } finally {
        saving.current = false;
        setPending(false);
      }
    }
    setSpace(draft);
    setNotice(msg);
    setEdit(null);
  }
  function save(fields: Fields) {
    if (!edit) return;
    if (edit.kind === "board" && !edit.existing) setFilter("");
    if (edit.fileTask) {
      setQuery("");
      setFilter("");
    }
    const { kind, existing, listId } = edit;
    mutate(
      (d) => {
        if (kind === "board") {
          const b = existing
            ? d.boards.find((b) => b.id === existing.id)
            : newBoard(fields.name);
          if (!b) return;
          b.name = fields.name;
          b.description = fields.description;
          if (existing && cloud && owner) {
            d.boards.splice(d.boards.indexOf(b), 1);
            d.boards.splice(fields.position, 0, b);
          }
          if (!existing) {
            d.boards.push(b);
            d.selected = b.id;
          }
          return;
        }
        const b = d.boards.find((b) => b.id === board?.id);
        if (!b) return;
        if (kind === "list") {
          if (existing) {
            const l = b.lists.find((l) => l.id === existing.id);
            if (l) {
              l.name = fields.name;
              l.status = fields.status;
              if (cloud && owner) {
                const destination = d.boards.find(
                  (item) => item.id === fields.destinationBoard,
                );
                if (destination) {
                  b.lists.splice(b.lists.indexOf(l), 1);
                  destination.lists.splice(fields.position, 0, l);
                  d.selected = destination.id;
                }
              }
            }
          } else
            b.lists.push({
              id: crypto.randomUUID(),
              name: fields.name,
              status: fields.status,
              cards: [],
            });
          return;
        }
        const destination =
          b.lists.find((l) => l.id === fields.listId)?.cards ??
          (edit.fileTask ? b.unassigned : undefined);
        if (!destination) return;
        const card: Card = {
          ...(existing as Card),
          id: existing?.id || crypto.randomUUID(),
          title: fields.name,
          description: fields.description,
          cover: fields.cover,
          art: fields.art,
          priority: fields.priority,
          assignees:
            fields.assignees.length || !cloud?.email
              ? fields.assignees
              : [cloud.email],
          due: fields.due,
        };
        const source =
          b.lists.find((l) => l.id === listId)?.cards ?? b.unassigned;
        const index = existing
          ? source.findIndex((c) => c.id === existing.id)
          : -1;
        if (index >= 0 && source === destination) source[index] = card;
        else {
          if (index >= 0) source.splice(index, 1);
          destination.push(card);
        }
      },
      kind[0].toUpperCase() +
        kind.slice(1) +
        (existing ? " updated" : " created"),
    );
    if (!edit.fileTask) setDrawer(false);
  }
  function remove() {
    if (!edit?.existing) return;
    const id = edit.existing.id;
    mutate(
      (d) => {
        if (edit.kind === "board") {
          d.boards = d.boards.filter((b) => b.id !== id);
          d.selected = d.boards[0]?.id || "";
          return;
        }
        const b = d.boards.find((b) => b.id === board?.id);
        if (!b) return;
        if (edit.kind === "list") b.lists = b.lists.filter((l) => l.id !== id);
        else if (edit.fileTask && !edit.listId)
          b.unassigned = b.unassigned.filter((c) => c.id !== id);
        else
          for (const l of b.lists) l.cards = l.cards.filter((c) => c.id !== id);
      },
      edit.kind[0].toUpperCase() + edit.kind.slice(1) + " deleted",
    );
  }
  function completeCard(listId: string, cardId: string) {
    mutate((draft) => {
      const current = draft.boards.find((b) => b.id === board?.id);
      const source = current?.lists.find((list) => list.id === listId);
      if (!current || !source || source.status === "done") return;
      const index = source.cards.findIndex((card) => card.id === cardId);
      if (index < 0) return;
      let done = current.lists.find((list) => list.status === "done");
      if (!done) {
        done = {
          id: crypto.randomUUID(),
          name: "Done",
          status: "done",
          cards: [],
        };
        current.lists.push(done);
      }
      done.cards.push(source.cards.splice(index, 1)[0]);
    }, "Task completed");
  }
  function drop({ active, over }: DragEndEvent) {
    setDragTitle("");
    const cardId = active.data.current?.cardId ?? active.id;
    if (!over || cardId === over.id || !board) return;
    const folderId = over.data.current?.boardId;
    const targetBoard = space?.boards.find((b) => b.id === folderId);
    if (targetBoard?.id === board.id) return;
    mutate(
      (d) => {
        const b = d.boards.find((b) => b.id === board.id);
        const from = b?.lists.find((l) => l.cards.some((c) => c.id === cardId));
        const to = b?.lists.find(
          (l) => l.id === over.id || l.cards.some((c) => c.id === over.id),
        );
        const source = from?.cards ?? b?.unassigned;
        if (!source) return;
        const sourceIndex = source.findIndex((c) => c.id === cardId);
        if (sourceIndex < 0) return;
        if (targetBoard) {
          const destination = d.boards.find((b) => b.id === targetBoard.id);
          if (!destination) return;
          destination.unassigned.push(source.splice(sourceIndex, 1)[0]);
          d.selected = destination.id;
          return;
        }
        if (!to) return;
        const idx = to.cards.findIndex((c) => c.id === over.id);
        const [moved] = source.splice(sourceIndex, 1);
        to.cards.splice(idx < 0 ? to.cards.length : idx, 0, moved);
      },
      targetBoard ? "Moved to " + targetBoard.name : "Card moved",
    );
    if (targetBoard) {
      setCollapsed(false);
      setFilter("");
      setQuery("");
    }
  }
  if (!space) return <main className="loading">Opening FlowBoard…</main>;
  const count =
    board?.lists.reduce(
      (n, l) => n + l.cards.length,
      board.unassigned.length,
    ) || 0;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visibleLists =
    board?.lists.map((list) => ({
      ...list,
      cards: list.cards.filter((card) => {
        if (filter && card.priority !== filter) return false;
        const content = (card.title + " " + card.description).toLowerCase();
        return terms.every((term) => content.includes(term));
      }),
    })) ?? [];
  const matchCount = visibleLists.reduce(
    (sum, list) => sum + list.cards.length,
    0,
  );
  const completed =
    board?.lists.reduce(
      (sum, list) => sum + (list.status === "done" ? list.cards.length : 0),
      0,
    ) || 0;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) => {
        const hits = pointerWithin(args);
        if (!args.pointerCoordinates) return closestCenter(args);
        const folder = hits.find(
          (hit) =>
            args.droppableContainers.find(
              (container) => container.id === hit.id,
            )?.data.current?.boardId,
        );
        if (folder) return [folder];
        if (
          drawer &&
          sidebar.current &&
          args.pointerCoordinates.x <
            sidebar.current.getBoundingClientRect().right
        )
          return [];
        const card = hits.find((h) => !board?.lists.some((l) => l.id === h.id));
        return card ? [card] : hits;
      }}
      onDragStart={({ active }) => {
        if (active.data.current?.cardId) {
          setDragTitle(active.data.current.title);
        }
      }}
      onDragMove={({ active, activatorEvent, delta }) => {
        if (
          !drawer ||
          !active.data.current?.cardId ||
          !sidebar.current ||
          !(activatorEvent instanceof PointerEvent)
        )
          return;
        if (
          activatorEvent.clientX + delta.x >=
          sidebar.current.getBoundingClientRect().right
        )
          setDrawer(false);
      }}
      onDragCancel={() => setDragTitle("")}
      onDragEnd={drop}
    >
      <div className="shell" inert={pending} aria-busy={pending}>
        {drawer && (
          <button
            className="scrim"
            aria-label="Close navigation"
            onClick={() => setDrawer(false)}
          />
        )}
        <aside ref={sidebar} className={drawer ? "side open" : "side"}>
          <div className="brand">
            <span className="brand-icon">
              <i />
              <i />
              <i />
            </span>
            FlowBoard
            <button
              className="icon mobile close-nav"
              aria-label="Close sidebar"
              onClick={() => setDrawer(false)}
            >
              <X size={18} />
            </button>
          </div>
          <div className="side-body">
            <div className="workspace">
              <span className="workspace-avatar">
                <PanelsTopLeft size={18} />
              </span>
              <div>
                <strong>{cloud?.name || "Studio workspace"}</strong>
                <small>
                  {cloud ? cloud.role + " access" : "Demo workspace"}
                </small>
              </div>
            </div>
            <Workers
              manage={owner}
              shared={!!cloud}
              emails={space.workers}
              onAdd={(email) =>
                mutate((draft) => {
                  if (!draft.workers.includes(email)) draft.workers.push(email);
                }, "Worker added")
              }
            />
            <div className="nav-label">
              Your boards
              <button
                className="icon"
                aria-label="Create board"
                disabled={!owner}
                onClick={() => setEdit({ kind: "board" })}
              >
                <Plus size={17} />
              </button>
            </div>
            <nav>
              {space.boards.map((b) => {
                const selected = b.id === board?.id;
                const expanded = selected && !collapsed;
                const Icon = expanded ? FolderOpen : Folder;
                function select() {
                  setSpace({ ...space!, selected: b.id });
                  setFilter("");
                  setFilters(false);
                }
                return (
                  <div key={b.id}>
                    <BoardFolder id={b.id} selected={selected}>
                      <button
                        type="button"
                        className="folder-name"
                        aria-expanded={expanded}
                        aria-current={selected ? "page" : undefined}
                        onClick={() => {
                          select();
                          setCollapsed(expanded);
                        }}
                      >
                        {expanded ? (
                          <ChevronDown size={14} />
                        ) : (
                          <ChevronRight size={14} />
                        )}
                        <Icon size={16} />
                        <span>{b.name}</span>
                      </button>
                      <button
                        type="button"
                        className="icon folder-add"
                        disabled={!writable}
                        aria-label={"Add task to " + b.name}
                        title={"Add task to " + b.name}
                        onClick={() => {
                          select();
                          setCollapsed(false);
                          setEdit({ kind: "card", fileTask: true });
                        }}
                      >
                        <Plus size={16} />
                      </button>
                    </BoardFolder>
                    {expanded && (
                      <div className="task-files">
                        {[
                          ...b.unassigned.map((card) => ({
                            card,
                            list: undefined,
                          })),
                          ...b.lists.flatMap((list) =>
                            list.cards.map((card) => ({ card, list })),
                          ),
                        ].map(({ card, list }) => (
                          <TaskFile
                            discuss={cloud ? () => setDiscussion(card) : undefined}
                            readOnly={!writable}
                            key={card.id}
                            card={card}
                            list={list?.name}
                            edit={() =>
                              setEdit({
                                kind: "card",
                                fileTask: true,
                                existing: card,
                                listId: list?.id,
                              })
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
            <button
              className="new-board"
              disabled={!owner}
              onClick={() => setEdit({ kind: "board" })}
            >
              <Plus size={16} />
              New board
            </button>
          </div>
          <div className="side-foot">
            <span className="local-icon">
              <HardDrive size={19} />
            </span>
            <div>
              <strong>{cloud ? "Shared workspace" : "Local workspace"}</strong>
              <small>
                {cloud ? "Saved in Supabase" : "Stored in this browser"}
              </small>
            </div>
          </div>
        </aside>
        <main className="main">
          <div className="topbar">
            <button
              className="icon mobile"
              aria-label="Open sidebar"
              onClick={() => setDrawer(true)}
            >
              <PanelLeft size={20} />
            </button>
            <PanelsTopLeft size={16} />
            <span>Workspace</span>
            <ChevronRight size={14} />
            <b>{board?.name || "Boards"}</b>
            <span className="saved">
              <CircleCheck size={17} />
              {pending
                ? "Saving?"
                : saveError
                  ? "Save failed"
                  : storage
                    ? "Session only"
                    : "All changes saved"}
            </span>
          </div>
          {saveError && (
            <p role="alert" className="warning">
              {saveError}
            </p>
          )}
          {storage && (
            <div className="warning" role="alert">
              {storage}
            </div>
          )}
          <div className="content">
            {board ? (
              <>
                <section className="hero">
                  <div className="hero-content">
                    <h1>{board.name}</h1>
                    {board.description && <p>{board.description}</p>}
                    <div className="board-progress">
                      <progress
                        value={completed}
                        max={count || 1}
                        aria-label="Board completion"
                      />
                      <span>
                        {completed} of {count} cards complete
                      </span>
                    </div>
                  </div>
                  <div className="hero-actions">
                    <button
                      className="btn primary ai"
                      onClick={() => setSummary(true)}
                    >
                      <Sparkles size={16} />
                      AI board summary
                    </button>
                    <button
                      className="hero-menu"
                      disabled={!owner}
                      aria-label="Manage board"
                      onClick={() =>
                        setEdit({ kind: "board", existing: board })
                      }
                    >
                      <Ellipsis size={19} />
                    </button>
                  </div>
                </section>
                <div className="toolbar">
                  <div className="view">
                    <Columns3 size={17} />
                    Board view
                  </div>
                  <span className="total">
                    {board.lists.length}{" "}
                    {board.lists.length === 1 ? "list" : "lists"}
                  </span>
                  <div
                    className="card-search"
                    role="search"
                    aria-label="Current board"
                  >
                    <Search size={16} aria-hidden="true" />
                    <input
                      ref={searchInput}
                      type="text"
                      aria-label="Search card titles and descriptions"
                      placeholder="Search cards"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setQuery("");
                      }}
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => {
                          setQuery("");
                          searchInput.current?.focus();
                        }}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                  <div className="tools">
                    <div
                      className="filter-wrap"
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget))
                          setFilters(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setFilters(false);
                          e.currentTarget.querySelector("button")?.focus();
                        }
                      }}
                    >
                      <button
                        aria-expanded={filters}
                        className={"btn " + (filter ? "chosen" : "")}
                        onClick={() => setFilters(!filters)}
                      >
                        <SlidersHorizontal size={15} />
                        {filter || "Filter"}
                        <ChevronDown size={13} />
                      </button>
                      {filters && (
                        <div className="filter-menu">
                          <strong>Priority</strong>
                          {["", "High", "Medium", "Low"].map((p) => (
                            <button
                              className={filter === p ? "chosen" : ""}
                              key={p}
                              onClick={() => {
                                setFilter(p);
                                setFilters(false);
                              }}
                            >
                              {p || "All priorities"}
                              {p === filter && <Check size={14} />}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      className="btn add-list"
                      disabled={!writable}
                      onClick={() => setEdit({ kind: "list" })}
                    >
                      <Plus size={15} />
                      Add list
                    </button>
                  </div>
                </div>
                <div
                  role="status"
                  className={terms.length ? "search-result" : "sr-only"}
                >
                  {terms.length > 0 &&
                    (matchCount === 0
                      ? "No matching cards. Try different words or adjust the priority filter."
                      : matchCount +
                        (matchCount === 1
                          ? " matching card"
                          : " matching cards"))}
                </div>
                {previews.error && <p className="warning" role="status">{previews.error}</p>}
                <div className="lanes">
                  {visibleLists.map((l) => (
                    <BoardList
                      latest={previews.latest}
                      onDiscuss={cloud ? setDiscussion : undefined}
                      readOnly={!writable}
                      key={l.id}
                      list={l}
                      filtering={Boolean(filter || terms.length)}
                      onEdit={() => setEdit({ kind: "list", existing: l })}
                      onAdd={() => setEdit({ kind: "card", listId: l.id })}
                      workers={
                        cloud?.email
                          ? [...new Set([...space.workers, cloud.email])]
                          : space.workers
                      }
                      onAssign={(id, emails) =>
                        mutate((draft) => {
                          const card = draft.boards
                            .find((b) => b.id === board.id)
                            ?.lists.find((list) => list.id === l.id)
                            ?.cards.find((c) => c.id === id);
                          if (card)
                            card.assignees =
                              emails.length || !cloud?.email
                                ? emails
                                : [cloud.email];
                        }, "Assignees updated")
                      }
                      onComplete={(id) => completeCard(l.id, id)}
                      onCard={(c) =>
                        setEdit({ kind: "card", listId: l.id, existing: c })
                      }
                    />
                  ))}
                </div>

                {!board.lists.length && (
                  <div className="empty">
                    <PanelsLeftBottom />
                    <h2>Add your first list</h2>
                    <button
                      disabled={!writable}
                      className="btn primary"
                      onClick={() => setEdit({ kind: "list" })}
                    >
                      Create list
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="empty">
                <Orbit />
                <h1>Your workspace is ready</h1>
                <button
                  disabled={!owner}
                  className="btn primary"
                  onClick={() => setEdit({ kind: "board" })}
                >
                  Create your first board
                </button>
              </div>
            )}
          </div>
        </main>
        {edit &&
          !writable &&
          edit.kind === "card" &&
          edit.existing &&
          "title" in edit.existing && (
            <Dialog title={edit.existing.title} onClose={() => setEdit(null)}>
              <p className="summary-copy">
                {edit.existing.description || "No description"}
              </p>
              <p>
                {edit.existing.priority} priority ?{" "}
                {edit.existing.due || "No due date"}
              </p>
              <p>Assignees: {edit.existing.assignees.join(", ") || "Me"}</p>
              {edit.existing.cover && (
                <a
                  href={edit.existing.cover.image}
                  target="_blank"
                  rel="noreferrer"
                >
                  View cover
                </a>
              )}
            </Dialog>
          )}
        {edit && writable && (
          <Editor
            orderedBoards={cloud && owner ? space.boards : undefined}
            saveError={saveError}
            canDelete={owner}
            workers={
              cloud?.email
                ? [...new Set([...space.workers, cloud.email])]
                : space.workers
            }
            target={edit}
            board={board}
            close={() => setEdit(null)}
            save={save}
            remove={remove}
          />
        )}
        {cloud && discussion && <Dialog title={discussion.title} onClose={() => setDiscussion(null)}>
          <TaskComments key={discussion.id} cloud={cloud} cardId={discussion.id} update={previews.update} />
        </Dialog>}
        {summary && board && (
          <Summary
            workspaceId={cloud?.id}
            board={board}
            close={() => setSummary(false)}
          />
        )}
        {notice && (
          <div className="toast" role="status">
            {notice}
          </div>
        )}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragTitle && <span className="file-preview">{dragTitle}</span>}
      </DragOverlay>
    </DndContext>
  );
}
