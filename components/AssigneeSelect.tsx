import { ChevronDown, UsersRound } from "lucide-react";

export default function AssigneeSelect({
  workers,
  value,
  onChange,
  label,
}: {
  workers: string[];
  value: string[];
  onChange: (emails: string[]) => void;
  label: string;
}) {
  const summary = value.length ? value.join(", ") : "Me";
  return (
    <details
      className="assignee-picker"
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label={label + ": " + summary} title={summary}>
        <UsersRound size={14} aria-hidden="true" /> Assignees
        <span>{summary}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </summary>
      <fieldset>
        <legend className="sr-only">{label}</legend>
        {workers.length || value.length ? (
          [...new Set([...workers, ...value])].map((email) => (
            <label key={email}>
              <input
                type="checkbox"
                checked={value.includes(email)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...value, email]
                      : value.filter((v) => v !== email),
                  )
                }
              />
              {email}
            </label>
          ))
        ) : (
          <p>Add worker emails in the sidebar to assign this task.</p>
        )}
        {value.length > 0 && (
          <button type="button" className="btn" onClick={() => onChange([])}>
            Assign to me
          </button>
        )}
      </fieldset>
    </details>
  );
}
