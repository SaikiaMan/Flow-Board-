# FlowBoard

A responsive project board built with Next.js App Router, TypeScript, Tailwind CSS, and dnd-kit. In browser-local mode, the first visit opens **Product Launch** with eight sample cards across To do, In progress, and Done. The sidebar also includes Design Studio and Marketing Plan. Set the two public Supabase variables to enable email/password authentication and shared workspaces at the same route.

## Run locally

Install Node.js 22 LTS or newer and run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For a production check, run `npm run lint`, `npm run build`, then `npm start`.

## Configure shared workspaces

1. Create a Supabase project. In its SQL Editor, run the entire [initial migration](supabase/migrations/001_flowboard.sql) once as the database administrator. It creates tables, constraints, narrowly scoped grants, RLS policies, and transactional save functions. Use a fresh project or schema without conflicting FlowBoard table names. The script uses a transaction and contains no table drops.
2. Enable the **Email** provider under Authentication. Set the Auth **Site URL** to the local app address you actually use, including the port. With email confirmation enabled, a new user must follow their confirmation link before signing in.
3. Get the project URL and **publishable** API key from your Supabase project's Connect dialog or API settings. In your local environment set the values below. If creating a new environment file, copy the example to a new `.env.local`. If one already exists, add only the missing variables. Keep all secret/service-role keys out of the frontend.

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_PUBLISHABLE_KEY
   ```

4. Restart `npm run dev` after changing the environment. Next.js embeds public variables at build time, so rebuild a production bundle after changes. Open the app, create an account, confirm if required, and sign in. With neither public variable set, the existing local demo runs. With partial configuration the app shows a setup message.
5. On a new account, create a workspace or give an existing owner the user UUID shown on the empty membership screen. Creating a workspace grants ownership only of that newly created workspace. The account bar shows the database role, available workspaces, reload, and sign out.

### Demonstrate owner, member, and viewer

Create three email/password users through the app, or use **Authentication ? Users ? Add user ? Create new user** in Supabase. Confirm the test users and copy their UUIDs. Use separate browser profiles for simultaneous sessions. The first user creates the demonstration workspace. Owners can create additional empty workspaces from the account bar.

As owner, open **Workspace settings**. Add each existing user by UUID, choosing **member** for the second user and **viewer** for the third. Adding membership sends no email. The separate Workers directory contains assignment contacts and does not grant access. Other accounts can click **Reload workspace** to pick up membership changes.

Alternatively, identify the workspace and assign roles using the SQL Editor as administrator. Replace the three UUID placeholders before running the insert.

```sql
select w.id, w.name, m.user_id as owner_id
from public.workspaces w join public.workspace_members m on m.workspace_id = w.id
where m.role = 'owner';

insert into public.workspace_members (workspace_id, user_id, role) values
  ('WORKSPACE_UUID', 'MEMBER_USER_UUID', 'member'),
  ('WORKSPACE_UUID', 'VIEWER_USER_UUID', 'viewer')
on conflict (workspace_id, user_id) do update set role = excluded.role;
```

| Action | Owner | Member | Viewer |
| --- | --- | --- | --- |
| View every board, list, card, and membership in this workspace | Yes | Yes | Yes |
| Create, edit, assign, complete, reorder, or move cards between lists/boards | Yes | Yes | ? |
| Create and edit lists | Yes | Yes | ? |
| Delete cards or lists, move lists between boards, manage boards and their order | Yes | ? | ? |
| Manage workspace settings, worker contacts, membership, roles, or delete workspace | Yes | ? | ? |

To try it, create two boards as owner. As member, move a task between lists, refresh, and verify its placement. As viewer, open the task details and search or filter the board. Use **Reload workspace** to see changes saved by other users. There is no live subscription. The last owner cannot leave or be demoted until another owner exists. Workspace deletion requires confirmation.

### Storage, migration, and concurrent changes

Cloud mode reads workspace memberships using the signed-in session. PostgreSQL stores one row per board, list, and card, including a numeric position. A card always has a board; a null list represents a sidebar task awaiting placement. Composite foreign keys keep workspace, board, and list relationships consistent. Email assignees and cover metadata stay with the card. Workspace worker contacts are separate from authenticated users.

Each board action sends the changed rows to one security-invoker database function. A failed write rolls back the entire action. A workspace version check detects edits from another session; reload and retry if the app reports a conflict. RLS applies to direct table access as well as the save function. The only privileged bootstrap function creates a new workspace and its caller's initial owner membership.

Enabling Supabase leaves `flowboard.workspace.v1` intact. To copy existing local data, use the same browser profile and origin (including port), create an empty shared workspace, and open **Workspace settings ? Copy local boards into this empty workspace** as owner. This publishes a copy of the local boards, files, cover pictures, and worker contacts to that workspace's members. The import is explicit and atomic. Cards previously assigned to ?Me? are assigned to the importing account?s email in the shared copy. The original local data remains available by running the app again with both public settings blank. Shared edits do not sync back into the local demo.

### Verification

Run `npm run test:rls` for an isolated PostgreSQL policy test using PGlite. It applies the actual migration and supplies a minimal Auth schema and session claims for owner, member, viewer, outsider, and anonymous sessions. This checks database behavior independently of buttons in the app. The test does not connect to your Supabase project. Also run `npm run lint` and `npm run build`. Email delivery, project API settings, and hosted sign-in require a configured Supabase project.

## Task comments in shared workspaces

After the initial workspace migration, run [the task comments migration](supabase/migrations/20261206152348_task_comments.sql) once in the Supabase SQL Editor. Existing installations only need this additional migration.

Select **Comments** on a board card or the speech bubble beside a sidebar task to open its discussion. Each board card previews the latest comment and its author. Owners and members can post a comment with **Post comment**, independently of **Save changes**. Viewers can read the discussion. Each entry shows the signed-in author's email and posting time. Open the task again or choose **Refresh comments** to see the latest 50 entries. Comments follow a task when it moves and are removed when the task is deleted. Comments require a signed-in shared workspace.

## Try the demo

1. Click a board name to show or hide its task files. Use the plus beside the board name to create an unassigned task with a name and description. Drag a task file from beneath the board onto a list or an existing card to place it. Clicking a file reopens it for editing.
2. Click the pencil on a task card to edit its title, description, priority, due date, or list.
3. Drag the dotted handle at the bottom right of a card onto another card to reorder it, or into another list to move it. On a keyboard, focus the handle, press Space, use the arrow keys, then press Space to drop. The editor’s List field also moves a card.
4. Use **Add list** or **Add card** to create work. The ellipsis beside the summary button edits the board. Each list has its own ellipsis. Delete actions ask for confirmation.
5. Refresh the page to see the selected board, edits, and card order restored.
6. Choose **AI board summary** to review progress, open overdue work, and deadlines from today through seven days ahead.

## Task pictures

When creating or editing a task, upload a cover or paste an image, YouTube, or public webpage URL. A URL pasted alone into an empty-cover task description also triggers a preview. Images are resized in the browser and saved with the workspace, including in Supabase when shared mode is enabled. Linked covers load from the image host. General webpage URLs are sent to Microlink for preview metadata, which may be unavailable for private pages or when rate limited. Cover images are omitted from AI summary requests.

## Browser-local demo storage

FlowBoard automatically saves the workspace in localStorage under `flowboard.workspace.v1`. Each browser profile and site origin has its own workspace. Localhost, preview deployments, and the production domain therefore have separate boards. Clearing site data removes the saved workspace. Private browsing can discard it when the session closes.

Sample dates are relative to the first visit. The demo is seeded only when the storage key is absent. Deleting all boards leaves an empty workspace with a create action. If storage is unavailable, the app shows a session-only notice. If existing data cannot be read, it is preserved and the app opens a temporary demo.

## Enable Gemini summaries

Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY` to a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey). Restart the dev server. The optional `GEMINI_MODEL` setting selects a model that supports Gemini’s generateContent API and is available to your key. The default is `gemini-3.5-flash-lite`.

The browser calls `POST /api/summary` with the current board and the browser’s local date. The server validates the request and sends Google the board name, task titles, list names, priorities, due dates, and calculated progress and deadline information. A list’s status determines completion, so renaming Done preserves its meaning. The server reads the key from its environment. Keep the key private and leave the `NEXT_PUBLIC_` prefix off.

Missing credentials, provider errors, timeouts, and empty responses produce a message in the panel. Board editing and persistence work independently.

## Deploy to Vercel

1. Push this repository to a Git provider connected to your Vercel account.
2. In Vercel, choose **Add New → Project** and import the repository. Use the repository root and the **Next.js** framework preset. The default install and build commands use the included lockfile and build script.
3. Set `GEMINI_API_KEY` in the Vercel project environment variables for both Preview and Production. The summary route uses this server-side key for visitors. If you previously set `GEMINI_MODEL`, update it to `gemini-3.5-flash-lite` or remove the override to use the default.
4. Deploy. After changing an environment variable, redeploy so the server function receives the new value.
5. Open the deployment, edit a card, refresh, and generate a summary. The board works without an API key.

Use a Vercel plan appropriate to your project, including Hobby for an eligible personal demo. The summary endpoint requires server execution. [Vercel’s Next.js deployment guide](https://vercel.com/docs/frameworks/full-stack/nextjs)

## Source map

| Path | Responsibility |
| --- | --- |
| `supabase/migrations/001_flowboard.sql` | Reproducible tables, grants, membership policies and transactional persistence |
| `lib/cloud.ts` | Supabase client, relational data mapping, and change detection |
| `components/CloudGate.tsx`, `components/WorkspaceSettings.tsx` | Auth, workspace selection, membership management and local import |
| `tests/workspace-rls.mjs` | Isolated PostgreSQL permission and transaction tests |
| `app/page.tsx` | Workspace state, navigation, persistence, mutations, and drag handling |
| `components/` | Board lists, task cards, editing and confirmation dialogs, and the summary panel |
| `lib/board.ts` | Shared validation schemas, TypeScript types, dates, and sample boards |
| `app/api/summary/route.ts` | Server-side Gemini integration and error handling |
| `app/globals.css`, `public/art/` | Responsive layouts, theme, and locally bundled board artwork |
