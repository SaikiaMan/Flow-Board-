import { useDraggable } from "@dnd-kit/core";
import { FileText, MessageSquare } from "lucide-react";
import type { Card } from "../lib/board";

export default function TaskFile({
  card,
  readOnly,
  list,
  edit,
  discuss,
}: {
  card: Card;
  readOnly: boolean;
  list?: string;
  edit: () => void;
  discuss?: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    disabled: readOnly,
    id: "file-" + card.id,
    data: { cardId: card.id, title: card.title },
  });
  return (
    <div className="task-file-row"><button
      type="button"
      className={"task-file" + (isDragging ? " moving" : "")}
      ref={setNodeRef}
      {...(readOnly ? {} : attributes)}
      {...(readOnly ? {} : listeners)}
      onClick={edit}
      title={card.title + " (" + (list || "Unassigned") + ")"}
      aria-label={"Task file " + card.title}
    >
      <FileText size={14} />
      <span>{card.title}</span>
    </button>
    {discuss && <button type="button" className="icon" onClick={discuss}
      title="Open comments" aria-label={"Open discussion for " + card.title} aria-haspopup="dialog">
      <MessageSquare size={14} />
    </button>}</div>
  );
}
