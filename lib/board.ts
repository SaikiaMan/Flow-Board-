import { z } from "zod";
export const priority = z.enum(["High", "Medium", "Low"]);
export const coverSchema = z.object({
  image: z
    .string()
    .max(260000)
    .regex(/^(https?:\/\/|data:image\/(?:webp|jpeg|png);base64,)/i),
  source: z.httpUrl().optional(),
});
export const workerEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));
export const cardSchema = z
  .object({
    id: z.string(),
    title: z.string().trim().min(1).max(120),
    description: z.string().max(3000),
    priority,
    due: z.union([z.literal(""), z.iso.date()]),
    assignee: workerEmailSchema.optional(),
    assignees: z.array(workerEmailSchema).optional(),
    cover: coverSchema.optional(),
    art: z.enum(["identity", "landscape"]).optional(),
  })
  .transform(({ assignee, assignees, ...card }) => ({
    ...card,
    assignees: [...new Set(assignees ?? (assignee ? [assignee] : []))],
  }));
export const listSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(80),
  status: z.enum(["todo", "active", "done"]),
  cards: z.array(cardSchema),
});
export const boardSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(80),
  description: z.string(),
  unassigned: z.array(cardSchema).default([]),
  lists: z.array(listSchema),
});
export const workspaceSchema = z.object({
  selected: z.string(),
  workers: z.array(workerEmailSchema).default([]),
  boards: z.array(boardSchema),
});
export type Card = z.infer<typeof cardSchema>;
export type List = z.infer<typeof listSchema>;
export type Board = z.infer<typeof boardSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export function localDate(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function newBoard(name: string): Board {
  return {
    id: crypto.randomUUID(),
    name,
    description: "",
    unassigned: [],
    lists: (["todo", "active", "done"] as const).map((status, i) => ({
      id: crypto.randomUUID(),
      status,
      name: ["To do", "In progress", "Done"][i],
      cards: [],
    })),
  };
}
export function seed(): Workspace {
  const boards = ["Product Launch", "Design Studio", "Marketing Plan"].map(
    newBoard,
  );
  boards[0].description = "Plan, track, and ship the next big release.";
  boards[1].description = "Keep design explorations and reviews in one place.";
  boards[2].description = "Coordinate campaigns, content, and delivery.";
  function add(
    board: number,
    list: number,
    title: string,
    description: string,
    priority: Card["priority"],
    days: number,
    art?: Card["art"],
  ) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    boards[board].lists[list].cards.push({
      id: crypto.randomUUID(),
      title,
      description,
      assignees: [],
      priority,
      due: localDate(date),
      art,
    });
  }
  add(
    0,
    0,
    "Finalize brand guidelines",
    "Pull the typography, color palette, and logo usage into one brand kit.",
    "High",
    2,
    "identity",
  );
  add(
    0,
    0,
    "Write launch email copy",
    "Draft the announcement for our early access subscribers.",
    "Medium",
    4,
  );
  add(
    0,
    0,
    "Prepare press kit",
    "Collect product screenshots, logos, and the founder bio.",
    "Low",
    6,
  );
  add(
    0,
    1,
    "Design landing page",
    "Refine the hero section and mobile layouts for launch day.",
    "High",
    1,
    "landscape",
  );
  add(
    0,
    1,
    "QA the onboarding flow",
    "Test the first-run experience across desktop and mobile.",
    "Medium",
    -1,
  );
  add(
    0,
    2,
    "Define launch goals",
    "Align on success metrics and the audience for our release.",
    "Low",
    -3,
  );
  add(
    0,
    2,
    "Research competitors",
    "Review positioning and pricing across five competing products.",
    "Medium",
    -2,
  );
  add(
    0,
    2,
    "Kickoff meeting",
    "Share the timeline and confirm owners for each milestone.",
    "Low",
    -4,
  );
  add(
    1,
    0,
    "Explore navigation patterns",
    "Sketch three approaches to the mobile navigation.",
    "Medium",
    3,
  );
  add(
    1,
    1,
    "Review icon family",
    "Check visual weight across the core interface icons.",
    "Low",
    2,
  );
  add(
    2,
    0,
    "Plan launch week content",
    "Outline social posts and newsletter topics.",
    "High",
    4,
  );
  return { boards, selected: boards[0].id, workers: [] };
}
