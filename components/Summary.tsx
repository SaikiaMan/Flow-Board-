import { useEffect, useState } from "react";
import { Sparkles, RefreshCw } from "lucide-react";
import { Board, localDate } from "../lib/board";
import { supabase } from "../lib/cloud";
import Dialog from "./Dialog";
export default function Summary({
  board,
  workspaceId,
  close,
}: {
  board: Board;
  workspaceId?: string;
  close: () => void;
}) {
  const [busy, setBusy] = useState(true),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function run() {
      setBusy(true);
      setError("");
      try {
        const token = workspaceId
          ? (await supabase!.auth.getSession()).data.session?.access_token
          : undefined;
        const res = await fetch("/api/summary", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: "Bearer " + token } : {}),
          },
          body: JSON.stringify(
            workspaceId
              ? { workspaceId, boardId: board.id, today: localDate() }
              : { board, today: localDate() },
            (key, value) => (key === "cover" ? undefined : value),
          ),
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Summary unavailable.");
        setMessage(data.summary);
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Could not load summary.");
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    run();
    return () => controller.abort();
  }, [attempt, board, workspaceId]);
  return (
    <Dialog title="AI board summary" onClose={close}>
      <div className="summary-label">
        <Sparkles size={16} />
        {board.name}
      </div>
      <div aria-live="polite" className="summary-copy">
        {busy ? "Reviewing board progress and deadlines…" : error || message}
      </div>
      <div className="actions">
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => setAttempt((n) => n + 1)}
        >
          <RefreshCw size={15} />
          {busy ? "Generating…" : error ? "Retry summary" : "Refresh summary"}
        </button>
      </div>
    </Dialog>
  );
}
