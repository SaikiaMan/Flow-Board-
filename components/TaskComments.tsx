import { useEffect, useState } from "react";
import { reason, supabase, type SharedAccess } from "../lib/cloud";

import type { ThreadComment } from "./useCommentPreviews";
const columns = "id,author_email,created_at,body";

export default function TaskComments({ cloud, cardId, update }: {
  cloud: SharedAccess;
  cardId: string;
  update: (entries: [string, ThreadComment][]) => void;
}) {
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await supabase!.from("task_comments").select(columns)
          .eq("workspace_id", cloud.id).eq("card_id", cardId)
          .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50);
        if (error) throw error;
        if (active) {
          setComments(data);
          if (data[0]) update([[cardId, data[0]]]);
        }
      } catch (e) {
        if (active) setError("Could not load comments. " + reason(e));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [cloud.id, cardId, refresh, update]);

  async function post(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.trim() || posting || loading) return;
    setPosting(true);
    setError("");
    try {
      const { data, error } = await supabase!.from("task_comments")
        .insert({ workspace_id: cloud.id, card_id: cardId, body: draft.trim() })
        .select(columns).single();
      if (error) throw error;
      setComments(previous => [data, ...previous].slice(0, 50));
      update([[cardId, data]]);
      setDraft("");
    } catch (e) {
      setError("Could not post your comment. " + reason(e));
    } finally {
      setPosting(false);
    }
  }

  return <section className="task-comments" aria-label="Task comments">
    <div className="comments-heading">
      <h3>Comments</h3>
      <button type="button" className="btn" disabled={loading || posting} onClick={() => {
        setLoading(true);
        setError("");
        setRefresh(value => value + 1);
      }}>Refresh comments</button>
    </div>
    {error && <p className="warning" role="alert">{error}</p>}
    {cloud.role !== "viewer" && <form onSubmit={post}>
      <label>Add a comment
        <textarea rows={2} maxLength={2000} value={draft} disabled={posting}
          onChange={event => setDraft(event.target.value)} />
      </label>
      <button className="btn primary" disabled={loading || posting || !draft.trim()}>
        {posting ? "Posting…" : "Post comment"}
      </button>
    </form>}
    {loading ? <p role="status">Loading comments…</p> :
      !comments.length && !error ? <p>No comments yet.</p> : null}
    {comments.length > 0 && <ol aria-label="Latest 50 comments" aria-live="polite">
      {comments.map(comment => <li key={comment.id}>
        <strong>{comment.author_email}</strong>{" "}
        <time dateTime={comment.created_at}>{new Date(comment.created_at).toLocaleString()}</time>
        <p>{comment.body}</p>
      </li>)}
    </ol>}
  </section>;
}
