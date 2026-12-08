import { useDroppable } from "@dnd-kit/core";
import type { ReactNode } from "react";

export default function BoardFolder({
  id,
  selected,
  children,
}: {
  id: string;
  selected: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: "folder-" + id,
    data: { boardId: id },
    disabled: selected,
  });
  return (
    <div
      ref={setNodeRef}
      className={
        "board-folder" +
        (selected ? " current" : "") +
        (isOver ? " folder-over" : "")
      }
    >
      {children}
    </div>
  );
}
