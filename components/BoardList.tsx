import AssigneeSelect from "./AssigneeSelect";
import Image from "next/image";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  CalendarDays,
  Check,
  Circle,
  CircleDot,
  Ellipsis,
  GripVertical,
  MessageSquare,
  Plus,
  Pencil,
  Eye,
  SignalHigh,
  SignalMedium,
  SignalLow,
} from "lucide-react";
import type { Card, List } from "../lib/board";
import { localDate } from "../lib/board";
import type { ThreadComment } from "./useCommentPreviews";

function Task({
  latest,
  discuss,
  card,
  done,
  readOnly,
  complete,
  workers,
  assign,
  edit,
}: {
  latest?: ThreadComment;
  discuss?: () => void;
  card: Card;
  done: boolean;
  readOnly: boolean;
  complete: () => void;
  workers: string[];
  assign: (emails: string[]) => void;
  edit: () => void;
}) {
  const {
    isDragging,
    setNodeRef,
    transform,
    transition,
    setActivatorNodeRef,
    attributes,
    listeners,
  } = useSortable({ id: card.id, disabled: readOnly });
  const PriorityIcon = {
    High: SignalHigh,
    Medium: SignalMedium,
    Low: SignalLow,
  }[card.priority];
  const late = !done && card.due && card.due < localDate();
  return (
    <article
      className={"task " + (isDragging ? "dragging" : "")}
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition,
      }}
    >
      <div className="task-body">
        {card.cover ? (
          <Image
            key={card.cover.image}
            className="cover task-photo"
            src={card.cover.image}
            alt=""
            width={640}
            height={300}
            unoptimized
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.hidden = true;
            }}
          />
        ) : (
          card.art && <span aria-hidden className={"cover " + card.art} />
        )}
        <span className={"priority " + card.priority.toLowerCase()}>
          <PriorityIcon size={15} strokeWidth={2.4} />
          {card.priority} priority
        </span>
        <div className="task-title-row">
          <strong className="task-title">{card.title}</strong>
          <button
            type="button"
            className="task-pencil"
            title={readOnly ? "View task" : "Edit task"}
            aria-label={(readOnly ? "View " : "Edit ") + card.title}
            onClick={edit}
          >
            {readOnly ? <Eye size={14} /> : <Pencil size={14} />}
          </button>
          <button
            type="button"
            className="complete-task"
            disabled={done || readOnly}
            aria-label={
              done
                ? card.title + " completed"
                : "Mark " + card.title + " complete"
            }
            title={done ? "Completed" : "Mark complete"}
            onClick={complete}
          >
            <span>
              <Check size={12} strokeWidth={2.6} />
            </span>
          </button>
        </div>
        {card.description && <span className="desc">{card.description}</span>}
      </div>
      {readOnly ? (
        <small>Assignees: {card.assignees.join(", ") || "Me"}</small>
      ) : (
        <AssigneeSelect
          workers={workers}
          value={card.assignees}
          onChange={assign}
          label={"Assignees for " + card.title}
        />
      )}
      {discuss && <button type="button" className="card-discussion" onClick={discuss}
        aria-label={"Comments on " + card.title} aria-haspopup="dialog">
        <span className="discussion-label"><MessageSquare size={15} aria-hidden="true" /> Comments</span>
        {latest && <span className="comment-preview">
          <strong>{latest.author_email}</strong>
          <span>{latest.body}</span>
        </span>}
      </button>}
      <footer>
        <span className={late ? "date late" : "date"}>
          <CalendarDays size={14} />
          {card.due
            ? new Date(card.due + "T12:00:00").toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })
            : "No due date"}
          {late ? " · Overdue" : ""}
        </span>
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={readOnly}
          className="grip"
          aria-label={"Drag " + card.title}
        >
          <GripVertical size={16} />
        </button>
      </footer>
    </article>
  );
}
export default function BoardList({
  latest,
  onDiscuss,
  list,
  filtering,
  readOnly,
  workers,
  onAssign,
  onEdit,
  onAdd,
  onCard,
  onComplete,
}: {
  list: List;
  latest: Record<string, ThreadComment>;
  onDiscuss?: (card: Card) => void;
  filtering: boolean;
  readOnly: boolean;
  workers: string[];
  onAssign: (id: string, emails: string[]) => void;
  onEdit: () => void;
  onAdd: () => void;
  onCard: (c: Card) => void;
  onComplete: (id: string) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: list.id });
  const cards = list.cards;
  const Icon =
    list.status === "done"
      ? Check
      : list.status === "active"
        ? CircleDot
        : Circle;
  return (
    <section
      className={"lane " + list.status + (isOver ? " over" : "")}
      ref={setNodeRef}
    >
      <header>
        <span className="lane-icon">
          <Icon size={15} />
        </span>
        <h3>{list.name}</h3>
        <span className="count">{cards.length}</span>
        <button
          disabled={readOnly}
          className="icon lane-menu"
          onClick={onEdit}
          aria-label={"Manage list " + list.name}
        >
          <Ellipsis size={18} />
        </button>
      </header>
      <SortableContext
        items={cards.map((c) => c.id)}
        strategy={verticalListSortingStrategy}
      >
        {cards.map((c) => (
          <Task
            latest={latest[c.id]}
            discuss={onDiscuss ? () => onDiscuss(c) : undefined}
            key={c.id}
            readOnly={readOnly}
            card={c}
            workers={workers}
            assign={(emails) => onAssign(c.id, emails)}
            done={list.status === "done"}
            edit={() => onCard(c)}
            complete={() => onComplete(c.id)}
          />
        ))}
      </SortableContext>
      {!cards.length && (
        <p className="empty-lane">
          {filtering
            ? "No matching cards"
            : "Drop a card here or add one below."}
        </p>
      )}
      <button disabled={readOnly} className="add-card" onClick={onAdd}>
        <Plus size={15} /> Add card
      </button>
    </section>
  );
}
