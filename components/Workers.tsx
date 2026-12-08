import { useState } from "react";
import { UserRound, UserRoundPlus } from "lucide-react";
import { workerEmailSchema } from "../lib/board";
import Dialog from "./Dialog";

export default function Workers({
  emails,
  manage,
  shared,
  onAdd,
}: {
  emails: string[];
  manage: boolean;
  shared: boolean;
  onAdd: (email: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="workers" aria-labelledby="workers-heading">
      <div className="nav-label">
        <h2 id="workers-heading">Workers</h2>
        <button
          type="button"
          className="icon"
          disabled={!manage}
          aria-label="Add worker"
          title="Add worker"
          onClick={() => {
            setEmail("");
            setError("");
            setOpen(true);
          }}
        >
          <UserRoundPlus size={17} />
        </button>
      </div>
      {emails.length ? (
        <ul>
          {emails.map((address) => (
            <li key={address}>
              <UserRound size={15} aria-hidden="true" />
              <span title={address}>{address}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>No workers yet</p>
      )}
      {open && (
        <Dialog title="Add worker" onClose={() => setOpen(false)}>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const result = workerEmailSchema.safeParse(email);
              if (!result.success) {
                setError("Enter a valid email address.");
                return;
              }
              if (emails.includes(result.data)) {
                setError("This worker is already in your workspace.");
                return;
              }
              onAdd(result.data);
              setOpen(false);
            }}
          >
            <label>
              Email address
              <input
                autoFocus
                required
                type="email"
                autoComplete="email"
                maxLength={254}
                value={email}
                aria-invalid={!!error}
                aria-describedby={error ? "worker-error" : "worker-note"}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
              />
            </label>
            {error && (
              <p className="worker-error" id="worker-error" role="alert">
                {error}
              </p>
            )}
            <p className="worker-note" id="worker-note">
              {shared
                ? "Worker contacts do not grant workspace access."
                : "Worker emails are saved in this browser."}
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button className="btn primary">Add worker</button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
