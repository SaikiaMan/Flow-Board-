import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { workspaceSchema, type Workspace } from "./board";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const cloudConfigured = Boolean(url || key);
export const supabase =
  url && key && /^https?:\/\//.test(url) ? createClient(url, key) : null;
export type Role = "owner" | "member" | "viewer";
const roleSchema = z.enum(["owner", "member", "viewer"]);
const rowSchema = z.object({
  id: z.string(),
  position: z.number(),
  data: z.record(z.string(), z.unknown()),
  board_id: z.string().optional(),
  list_id: z.string().nullable().optional(),
});
type Row = z.infer<typeof rowSchema>;
const snapshotSchema = z.object({
  workspace: z.object({
    id: z.string(),
    name: z.string(),
    workers: z.array(z.string()),
  }),
  role: roleSchema,
  version: z.string(),
  boards: z.array(rowSchema),
  lists: z.array(rowSchema),
  cards: z.array(rowSchema),
});
export async function readWorkspace(id: string, client = supabase!) {
  const { data, error } = await client.rpc("read_flow_workspace", { w: id });
  if (error) throw error;
  const snap = snapshotSchema.parse(data);
  const cards = (rows: Row[]) =>
    rows.map((row) => ({ ...row.data, id: row.id }));
  const space = workspaceSchema.parse({
    selected: snap.boards[0]?.id || "",
    workers: snap.workspace.workers,
    boards: snap.boards.map((b) => ({
      ...b.data,
      id: b.id,
      unassigned: cards(
        snap.cards.filter((c) => c.board_id === b.id && !c.list_id),
      ),
      lists: snap.lists
        .filter((l) => l.board_id === b.id)
        .map((l) => ({
          ...l.data,
          id: l.id,
          cards: cards(snap.cards.filter((c) => c.list_id === l.id)),
        })),
    })),
  });
  return {
    id,
    name: snap.workspace.name,
    role: snap.role,
    version: snap.version,
    space,
  };
}
export type RemoteWorkspace = Awaited<ReturnType<typeof readWorkspace>>;
export type SharedAccess = RemoteWorkspace & {
  userId: string;
  email: string;
  save: (before: Workspace, after: Workspace) => Promise<void>;
};
function flatten(space: Workspace) {
  const rows: { boards: Row[]; lists: Row[]; cards: Row[] } = {
    boards: [],
    lists: [],
    cards: [],
  };
  for (const [position, board] of space.boards.entries()) {
    rows.boards.push({
      id: board.id,
      position,
      data: { name: board.name, description: board.description },
    });
    for (const [position, list] of board.lists.entries()) {
      rows.lists.push({
        id: list.id,
        position,
        board_id: board.id,
        data: { name: list.name, status: list.status },
      });
    }
    for (const list of [
      { id: null, cards: board.unassigned },
      ...board.lists,
    ]) {
      for (const [position, { id, ...data }] of list.cards.entries())
        rows.cards.push({
          id,
          position,
          board_id: board.id,
          list_id: list.id,
          data,
        });
    }
  }
  return rows;
}
export async function saveWorkspace(
  id: string,
  version: string,
  before: Workspace,
  after: Workspace,
) {
  const previous = flatten(before),
    next = flatten(after);
  type Change = { table: string; action: string; row: Row | string[] };
  const writes: Change[] = [],
    deletes: Change[] = [];
  for (const table of ["boards", "lists", "cards"] as const) {
    const old = new Map(previous[table].map((r) => [r.id, r]));
    for (const row of next[table]) {
      const original = old.get(row.id);
      old.delete(row.id);
      if (JSON.stringify(original) !== JSON.stringify(row))
        writes.push({ table, action: original ? "update" : "insert", row });
    }
    for (const row of old.values())
      deletes.push({ table, action: "delete", row });
  }
  if (JSON.stringify(before.workers) !== JSON.stringify(after.workers))
    writes.push({ table: "workers", action: "update", row: after.workers });
  const { data, error } = await supabase!.rpc("save_flow_changes", {
    w: id,
    expected: version,
    changes: [...writes, ...deletes.reverse()],
  });
  if (error) throw error;
  return String(data);
}
export function reason(error: unknown) {
  return error && typeof error === "object" && "message" in error
    ? String(error.message)
    : "The request failed. Please retry.";
}
