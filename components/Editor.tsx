import AssigneeSelect from "./AssigneeSelect";
import { useCallback, useState } from "react";
import { Trash2 } from "lucide-react";
import type { Board, Card, List } from "../lib/board";
import CoverPicker from "./CoverPicker";
import Dialog from "./Dialog";
export type EditTarget = {
  kind: "board" | "list" | "card";
  existing?: Board | List | Card;
  listId?: string;
  fileTask?: boolean;
};
export type Fields = {
  position: number;
  destinationBoard: string;
  assignees: string[];
  cover?: Card["cover"];
  art?: Card["art"];
  name: string;
  description: string;
  priority: Card["priority"];
  due: string;
  listId: string;
  status: List["status"];
};
export default function Editor({
  target,
  children,
  orderedBoards,
  canDelete,
  saveError,
  board,
  workers,
  close,
  save,
  remove,
}: {
  target: EditTarget;
  children?: React.ReactNode;
  orderedBoards?: Board[];
  canDelete: boolean;
  saveError: string;
  board?: Board;
  workers: string[];
  close: () => void;
  save: (v: Fields) => void;
  remove: () => void;
}) {
  const { existing, kind } = target;
  const original = kind === "card" ? (existing as Card | undefined) : undefined;
  const [assignees, setAssignees] = useState(original?.assignees ?? []);
  const [cover, setCover] = useState(original?.cover);
  const [art, setArt] = useState(original?.art);
  const changeCover = useCallback((value: Card["cover"]) => {
    setCover(value);
    setArt(undefined);
  }, []);
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState<{ url: string } | null>(null);
  const [destinationBoard, setDestinationBoard] = useState(board?.id || "");
  const siblings =
    kind === "board"
      ? orderedBoards
      : orderedBoards?.find((b) => b.id === destinationBoard)?.lists;
  const [position, setPosition] = useState(
    Math.max(0, siblings?.findIndex((item) => item.id === existing?.id) ?? 0),
  );
  const [name, setName] = useState(
    existing ? ("name" in existing ? existing.name : existing.title) : "",
  );
  const [description, setDescription] = useState(
    existing && "description" in existing ? existing.description : "",
  );
  const [priority, setPriority] = useState<Card["priority"]>(
    existing && "priority" in existing ? existing.priority : "Medium",
  );
  const [due, setDue] = useState(
    existing && "due" in existing ? existing.due : "",
  );
  const [listId, setList] = useState(target.listId || "");
  const newFile = target.fileTask && !existing;
  const [status, setStatus] = useState<List["status"]>(
    existing && "status" in existing ? existing.status : "todo",
  );
  const [confirm, setConfirm] = useState(false);
  return (
    <Dialog
      title={
        newFile
          ? "Add task to " + board?.name
          : (confirm ? "Delete" : existing ? "Edit" : "Create") + " " + kind
      }
      onClose={close}
    >
      {saveError && (
        <p className="warning" role="alert">
          {saveError}
        </p>
      )}
      {confirm ? (
        <>
          <p>
            Delete <b>{name}</b>
            {kind === "board"
              ? " and all its lists and cards"
              : kind === "list"
                ? " and all its cards"
                : ""}
            ? This is permanent.
          </p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button className="btn danger" onClick={remove}>
              Delete {kind}
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !busy &&
              name.trim() &&
              (kind !== "card" || target.fileTask || listId)
            )
              save({
                position,
                destinationBoard,
                name: name.trim(),
                description: description.trim(),
                cover,
                art,
                priority,
                assignees,
                due,
                listId,
                status,
              });
          }}
        >
          <label>
            {target.fileTask ? "Task name" : kind === "card" ? "Title" : "Name"}
            <input
              autoFocus
              required
              maxLength={kind === "card" ? 120 : 80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {kind !== "list" && (
            <label>
              Description
              <textarea
                onPaste={(e) => {
                  const url = e.clipboardData.getData("text").trim();
                  if (
                    kind === "card" &&
                    !cover &&
                    /^https?:\/\/\S+$/i.test(url)
                  )
                    setPasted({ url });
                }}
                maxLength={3000}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          )}
          {kind === "card" && (
            <AssigneeSelect
              workers={workers}
              value={assignees}
              onChange={setAssignees}
              label="Task assignees"
            />
          )}
          {kind === "card" && (
            <CoverPicker
              cover={cover}
              art={art}
              pasted={pasted}
              onBusy={setBusy}
              onChange={changeCover}
            />
          )}
          {orderedBoards && existing && kind !== "card" && (
            <>
              {kind === "list" && (
                <label>
                  Board
                  <select
                    value={destinationBoard}
                    onChange={(e) => {
                      setDestinationBoard(e.target.value);
                      setPosition(0);
                    }}
                  >
                    {orderedBoards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Position
                <select
                  value={position}
                  onChange={(e) => setPosition(Number(e.target.value))}
                >
                  {Array.from(
                    {
                      length:
                        (siblings?.length || 0) +
                        (kind === "list" && destinationBoard !== board?.id
                          ? 1
                          : 0),
                    },
                    (_, i) => (
                      <option key={i} value={i}>
                        {i + 1}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </>
          )}
          {kind === "list" && (
            <label>
              Status
              <select
                aria-label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value as List["status"])}
              >
                <option value="todo">To do</option>
                <option value="active">In progress</option>
                <option value="done">Done</option>
              </select>
            </label>
          )}
          {kind === "card" && !newFile && (
            <>
              <div className="fields">
                <label>
                  Priority
                  <select
                    aria-label="Priority"
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as Card["priority"])
                    }
                  >
                    {["High", "Medium", "Low"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Due date
                  <input
                    type="date"
                    min="0001-01-01"
                    max="9999-12-31"
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                  />
                </label>
              </div>
              <label>
                List
                <select
                  aria-label="List"
                  value={listId}
                  onChange={(e) => setList(e.target.value)}
                >
                  {target.fileTask && <option value="">Unassigned</option>}
                  {board?.lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <div className="actions">
            {existing && canDelete && (
              <button
                type="button"
                className="delete"
                onClick={() => setConfirm(true)}
              >
                <Trash2 size={15} />
                Delete
              </button>
            )}
            <button type="button" className="btn" onClick={close}>
              Cancel
            </button>
            <button
              className="btn primary"
              disabled={
                busy ||
                !name.trim() ||
                (kind === "card" && !target.fileTask && !listId)
              }
            >
              {newFile
                ? "Add task"
                : existing
                  ? "Save changes"
                  : "Create " + kind}
            </button>
          </div>
        </form>
      )}
      {!confirm && children}
    </Dialog>
  );
}
