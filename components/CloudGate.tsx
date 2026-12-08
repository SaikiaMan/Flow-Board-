import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  readWorkspace,
  reason,
  saveWorkspace,
  supabase,
  type RemoteWorkspace,
  type SharedAccess,
} from "../lib/cloud";
import Dialog from "./Dialog";
import WorkspaceSettings from "./WorkspaceSettings";

export default function CloudGate({
  children,
}: {
  children: (cloud: SharedAccess) => ReactNode;
}) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, s) =>
      setSession(s),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  if (!supabase)
    return (
      <main className="loading">
        Set both public Supabase variables in .env.local and restart FlowBoard.
      </main>
    );
  if (session === undefined)
    return <main className="loading">Checking your session…</main>;
  if (!session) return <AuthForm />;
  return (
    <Account key={session.user.id} session={session}>
      {children}
    </Account>
  );
}
function AuthForm() {
  const [signup, setSignup] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <main className="auth-screen">
      <form
        className="auth-card"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const credentials = {
            email: String(form.get("email")).trim(),
            password: String(form.get("password")),
          };
          setBusy(true);
          setMessage("");
          try {
            const { error, data } = signup
              ? await supabase!.auth.signUp(credentials)
              : await supabase!.auth.signInWithPassword(credentials);
            if (error) throw error;
            if (signup && !data.session)
              setMessage(
                "Check your email to confirm your account, then sign in.",
              );
          } catch (error) {
            setMessage(reason(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>FlowBoard</h1>
        <h2>{signup ? "Create an account" : "Sign in to your workspace"}</h2>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            minLength={signup ? 6 : 1}
            autoComplete={signup ? "new-password" : "current-password"}
            required
          />
        </label>
        {message && <p role="status">{message}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? "Please wait…" : signup ? "Sign up" : "Sign in"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setSignup(!signup);
            setMessage("");
          }}
        >
          {signup ? "Use an existing account" : "Create account"}
        </button>
      </form>
    </main>
  );
}
function Account({
  session,
  children,
}: {
  session: Session;
  children: (cloud: SharedAccess) => ReactNode;
}) {
  const [workspaces, setWorkspaces] = useState<{ id: string; name: string }[]>(
      [],
    ),
    [selected, setSelected] = useState(() => {
      try {
        return (
          sessionStorage.getItem("flowboard.active." + session.user.id) || ""
        );
      } catch {
        return "";
      }
    }),
    [remote, setRemote] = useState<RemoteWorkspace | null>(null);
  const [name, setName] = useState(""),
    [settings, setSettings] = useState(false),
    [creating, setCreating] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [pending, setPending] = useState(false),
    [refresh, setRefresh] = useState(0);
  const version = useRef("");
  useEffect(() => {
    let current = true;
    (async () => {
      setLoading(true);
      setError("");
      setRemote(null);
      try {
        const { data, error } = await supabase!
          .from("workspaces")
          .select("id,name")
          .order("name");
        if (error) throw error;
        if (!current) return;
        setWorkspaces(data);
        const id = data.find((w) => w.id === selected)?.id || data[0]?.id;
        if (id) {
          const result = await readWorkspace(id);
          if (!current) return;
          try {
            sessionStorage.setItem("flowboard.active." + session.user.id, id);
            const boardId = sessionStorage.getItem(
              "flowboard.board." + session.user.id + "." + id,
            );
            if (result.space.boards.some((b) => b.id === boardId))
              result.space.selected = boardId!;
          } catch {
            /* Board navigation also works with storage disabled. */
          }
          version.current = result.version;
          setRemote(result);
        }
      } catch (e) {
        if (current) setError(reason(e));
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => {
      current = false;
    };
  }, [selected, refresh, session.user.id]);
  const reload = () => setRefresh((v) => v + 1);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      const { data, error } = await supabase!.rpc("create_flow_workspace", {
        workspace_name: name.trim(),
      });
      if (error) throw error;
      setCreating(false);
      setError("");
      setSelected(data);
      setName("");
    } catch (e) {
      setError(reason(e));
    } finally {
      setPending(false);
    }
  }
  async function signout() {
    const { error } = await supabase!.auth.signOut({ scope: "local" });
    if (error) setError(error.message);
  }
  const createForm = (
    <form onSubmit={create}>
      <label>
        New workspace name
        <input
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button className="btn primary" disabled={pending || !name.trim()}>
        Create workspace
      </button>
    </form>
  );
  return (
    <>
      <div className="account-bar">
        <span>{session.user.email}</span>
        {workspaces.length > 0 && (
          <select
            aria-label="Active workspace"
            disabled={pending || loading}
            value={remote?.id || selected || workspaces[0].id}
            onChange={(e) => setSelected(e.target.value)}
          >
            {workspaces.map((w) => (
              <option value={w.id} key={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        )}
        {remote && (
          <>
            <strong>{remote.role}</strong>
            {remote.role === "owner" && (
              <button
                className="btn"
                disabled={pending}
                onClick={() => {
                  setName("");
                  setError("");
                  setCreating(true);
                }}
              >
                New workspace
              </button>
            )}
            <button
              className="btn"
              disabled={pending}
              onClick={() => setSettings(true)}
            >
              {remote.role === "owner"
                ? "Workspace settings"
                : "Workspace members"}
            </button>
          </>
        )}
        <button className="btn" disabled={pending || loading} onClick={reload}>
          Reload workspace
        </button>
        <button className="btn" disabled={pending} onClick={signout}>
          Sign out
        </button>
      </div>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <main className="loading">Loading your workspaces…</main>
      ) : remote ? (
        children({
          ...remote,
          email: session.user.email || "",
          userId: session.user.id,
          save: async (before, after) => {
            setPending(true);
            try {
              version.current = await saveWorkspace(
                remote.id,
                version.current,
                before,
                after,
              );
              setRemote({ ...remote, version: version.current, space: after });
            } finally {
              setPending(false);
            }
          },
        })
      ) : (
        !error && (
          <main className="auth-screen">
            <div className="auth-card">
              <h2>No workspace memberships yet</h2>
              <p>
                Give an owner your user ID to join their workspace, or create
                your own.
              </p>
              <code>{session.user.id}</code>
              {createForm}
            </div>
          </main>
        )
      )}
      {remote && creating && (
        <Dialog
          title="Create workspace"
          onClose={() => {
            if (!pending) setCreating(false);
          }}
        >
          {createForm}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
      {remote && settings && (
        <WorkspaceSettings
          remote={remote}
          email={session.user.email || ""}
          userId={session.user.id}
          close={() => setSettings(false)}
          changed={() => {
            setSettings(false);
            reload();
          }}
        />
      )}
    </>
  );
}
