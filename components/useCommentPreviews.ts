import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/cloud";

export type ThreadComment = {
  id: string;
  author_email: string;
  created_at: string;
  body: string;
};

export default function useCommentPreviews(workspaceId?: string, boardId?: string) {
  const [latest, setLatest] = useState<Record<string, ThreadComment>>({});
  const [error, setError] = useState("");
  const update = useCallback((entries: [string, ThreadComment][]) => {
    setLatest(previous => {
      const next = { ...previous };
      for (const [cardId, comment] of entries) {
        const old = next[cardId];
        if (!old || comment.created_at > old.created_at ||
          (comment.created_at === old.created_at && comment.id >= old.id)) next[cardId] = comment;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!workspaceId || !boardId) return;
    const controller = new AbortController();
    async function load() {
      setError("");
      for (let offset = 0; ; offset += 100) {
        const child = { referencedTable: "task_comments" };
        const { data, error } = await supabase!.from("cards")
          .select("id,task_comments(id,author_email,created_at,body)")
          .eq("workspace_id", workspaceId!).eq("board_id", boardId!)
          .order("id").range(offset, offset + 99)
          .order("created_at", { ...child, ascending: false })
          .order("id", { ...child, ascending: false }).limit(1, child)
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw error;
        update(data.flatMap(row => row.task_comments.map(comment => [row.id, comment] as [string, ThreadComment])));
        if (data.length < 100) return;
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError("Comment previews could not load. Open Comments on a card to read its discussion.");
    });
    return () => controller.abort();
  }, [workspaceId, boardId, update]);
  return { latest, update, error };
}
