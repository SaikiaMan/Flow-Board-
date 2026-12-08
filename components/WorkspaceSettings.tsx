import { useEffect, useState } from "react";
import {
  reason,
  supabase,
  saveWorkspace,
  type RemoteWorkspace,
  type Role,
} from "../lib/cloud";
import { workspaceSchema } from "../lib/board";
import Dialog from "./Dialog";

export default function WorkspaceSettings({
  remote,
  userId,
  email,
  close,
  changed,
}: {
  remote: RemoteWorkspace;
  userId: string;
  email: string;
  close: () => void;
  changed: () => void;
}) {
  const owner = remote.role === "owner";
  const [rows, setRows] = useState<{ user_id: string; role: Role }[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [name, setName] = useState(remote.name),
    [uid, setUid] = useState(""),
    [role, setRole] = useState<Role>("member"),
    [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase!
      .from("workspace_members")
      .select("user_id,role")
      .eq("workspace_id", remote.id)
      .then(({ data, error }) => {
        if (alive) {
          if (error) setMessage(error.message);
          else setRows(data);
        }
      });
    return () => {
      alive = false;
    };
  }, [remote.id]);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await work();
      changed();
    } catch (e) {
      setMessage(reason(e));
    } finally {
      setBusy(false);
    }
  }
  const roles = ["owner", "member", "viewer"] as const;
  return (
    <Dialog
      title={owner ? "Workspace settings" : "Workspace members"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <p>Your user ID</p>
      <code>{userId}</code>
      <fieldset disabled={busy} className="workspace-settings">
        {owner && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              action(async () => {
                await supabase!
                  .from("workspaces")
                  .update({ name: name.trim() })
                  .eq("id", remote.id)
                  .select("id")
                  .single()
                  .throwOnError();
              });
            }}
          >
            <label>
              Workspace name
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button className="btn" disabled={!name.trim()}>
              Save name
            </button>
          </form>
        )}
        <h3>Members</h3>
        {rows.map((r) => (
          <div className="member-row" key={r.user_id}>
            <code>
              {r.user_id}
              {r.user_id === userId ? " (you)" : ""}
            </code>
            {owner ? (
              <>
                <select
                  aria-label={"Role for " + r.user_id}
                  value={r.role}
                  onChange={(e) => {
                    const role = e.target.value;
                    action(async () => {
                      await supabase!
                        .from("workspace_members")
                        .update({ role })
                        .eq("workspace_id", remote.id)
                        .eq("user_id", r.user_id)
                        .select("user_id")
                        .single()
                        .throwOnError();
                    });
                  }}
                >
                  {roles.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <button
                  className="btn"
                  onClick={() => {
                    if (
                      window.confirm("Remove this member’s workspace access?")
                    )
                      action(async () => {
                        await supabase!
                          .from("workspace_members")
                          .delete()
                          .eq("workspace_id", remote.id)
                          .eq("user_id", r.user_id)
                          .select("user_id")
                          .single()
                          .throwOnError();
                      });
                  }}
                >
                  Remove
                </button>
              </>
            ) : (
              <span>{r.role}</span>
            )}
          </div>
        ))}
        {owner && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(async () => {
                  await supabase!
                    .from("workspace_members")
                    .insert({
                      workspace_id: remote.id,
                      user_id: uid.trim(),
                      role,
                    })
                    .throwOnError();
                });
              }}
            >
              <label>
                Existing user ID
                <input
                  required
                  value={uid}
                  onChange={(e) => setUid(e.target.value)}
                />
              </label>
              <label>
                Access
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                >
                  {roles.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <button className="btn primary">Add member</button>
            </form>
            {!remote.space.boards.length && (
              <button
                className="btn"
                onClick={() =>
                  action(async () => {
                    const raw = localStorage.getItem("flowboard.workspace.v1");
                    if (!raw)
                      throw new Error(
                        "No saved local workspace at this browser address.",
                      );
                    const local = workspaceSchema.parse(JSON.parse(raw));
                    if (email)
                      for (const board of local.boards) {
                        for (const card of [
                          ...board.unassigned,
                          ...board.lists.flatMap((l) => l.cards),
                        ])
                          if (!card.assignees.length) card.assignees = [email];
                      }
                    await saveWorkspace(
                      remote.id,
                      remote.version,
                      remote.space,
                      {
                        ...local,
                        workers: [
                          ...new Set([
                            ...remote.space.workers,
                            ...local.workers,
                          ]),
                        ],
                      },
                    );
                  })
                }
              >
                Copy local boards into this empty workspace
              </button>
            )}
            <button className="btn danger" onClick={() => setConfirm(true)}>
              Delete workspace
            </button>
            {confirm && (
              <div>
                <p>Permanently delete this workspace and all its boards?</p>
                <button className="btn" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button
                  className="btn danger"
                  onClick={() =>
                    action(async () => {
                      await supabase!
                        .from("workspaces")
                        .delete()
                        .eq("id", remote.id)
                        .select("id")
                        .single()
                        .throwOnError();
                    })
                  }
                >
                  Confirm deletion
                </button>
              </div>
            )}
          </>
        )}
      </fieldset>
      {message && (
        <p role="alert" className="warning">
          {message}
        </p>
      )}
    </Dialog>
  );
}
