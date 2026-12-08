import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";

// Stand in for the Supabase Auth schema and JWT claim injection in isolated PostgreSQL.
(async () => {
  const db = new PGlite();
  const q = async (s, p = []) => db.query(s, p),
    one = async (s, p) => (await q(s, p)).rows[0];
  await db.exec(
    "create schema auth; create table auth.users(id uuid primary key); create role authenticated; create role anon; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated,anon;",
  );
  await db.exec(
    fs
      .readFileSync("supabase/migrations/001_flowboard.sql", "utf8")
      .replace(/^\uFEFF/, ""),
  );
  await db.exec("create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('email',auth.uid()::text || '@example.test')$$");
  await db.exec(fs.readFileSync("supabase/migrations/20261206152348_task_comments.sql", "utf8"));
  const owner = id(),
    member = id(),
    viewer = id(),
    outsider = id();
  for (const u of [owner, member, viewer, outsider])
    await q("insert into auth.users values($1)", [u]);
  async function login(uid) {
    await db.exec("reset role; set role authenticated");
    await q("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
  }
  await login(owner);
  const w = (await one("select create_flow_workspace('Test') w")).w;
  const other = (await one("select create_flow_workspace('Other') w")).w;
  await q(
    "insert into workspace_members values($1,$2,'member'),($1,$3,'viewer'),($4,$2,'member')",
    [w, member, viewer, other],
  );
  const snap = async (work = w) =>
    (await one("select read_flow_workspace($1) s", [work])).s;
  const save = async (changes, version, work = w) =>
    (
      await one("select save_flow_changes($1,$2,$3) v", [
        work,
        version ?? (await snap(work)).version,
        JSON.stringify(changes),
      ])
    ).v;
  const ins = (table, row) => ({ table, action: "insert", row }),
    upd = (table, row) => ({ table, action: "update", row }),
    del = (table, row) => ({ table, action: "delete", row });
  const board = {
      id: id(),
      position: 0,
      data: { name: "Demo", description: "" },
    },
    board2 = { ...board, id: id(), position: 1 },
    foreign = { ...board, id: id() };
  const list = {
      id: id(),
      board_id: board.id,
      position: 0,
      data: { name: "To do", status: "todo" },
    },
    dest = { ...list, id: id(), board_id: board2.id },
    card = {
      id: id(),
      board_id: board.id,
      list_id: null,
      position: 0,
      data: {
        title: "Task",
        description: "",
        due: "",
        priority: "Low",
        assignees: [],
      },
    };
  await save([
    ins("boards", board),
    ins("boards", board2),
    ins("lists", list),
    ins("lists", dest),
  ]);
  await save([ins("boards", foreign)], null, other);
  assert.equal((await snap()).boards.length, 2);
  await login(member);
  const first = (await snap()).version;
  const v = await save([ins("cards", card)], first);
  assert.notEqual(v, first);
  const post = (body, workspace = w) => one(
    "insert into task_comments(workspace_id,card_id,body) values($1,$2,$3) returning *",
    [workspace, card.id, body]);
  const thread = async () => (await q("select * from task_comments where workspace_id=$1 and card_id=$2", [w, card.id])).rows;
  const comment = await post("Member update");
  assert.equal(comment.author_id, member);
  assert.equal(comment.author_email, member + "@example.test");
  await assert.rejects(post("  "), /check constraint/);
  await assert.rejects(post("Wrong workspace", other), /foreign key/);
  await assert.rejects(q("insert into task_comments(workspace_id,card_id,author_id,body) values($1,$2,$3,'Forged')", [w,card.id,owner]), /permission denied/);
  assert.equal(v, (await snap()).version);
  await assert.rejects(
    save([upd("cards", { ...card, position: 1 })], first),
    /changed/,
  );
  await save([
    upd("cards", {
      ...card,
      board_id: board2.id,
      list_id: dest.id,
      position: 1,
    }),
  ]);
  assert.equal((await snap()).cards[0].list_id, dest.id);
  await assert.rejects(
    save([upd("cards", { ...card, list_id: dest.id })]),
    /foreign key/,
  );
  await assert.rejects(
    save([upd("cards", { ...card, board_id: foreign.id })]),
    /foreign key/,
  );
  await assert.rejects(
    q("update cards set workspace_id=$1 where id=$2", [other, card.id]),
    /permission denied/,
  );
  await assert.rejects(
    save([ins("cards", { ...card, id: id() }), del("boards", board)]),
    /denied/,
  );
  assert.equal((await snap()).cards.length, 1);
  await assert.rejects(save([del("cards", card)]), /denied/);
  await assert.rejects(
    save([ins("boards", { ...board, id: id() })]),
    /row-level security/,
  );
  assert.equal(
    (
      await q(
        "update workspace_members set role='owner' where user_id=$1 returning *",
        [member],
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (await q("delete from workspaces where id=$1 returning id", [w])).rows
      .length,
    0,
  );
  const extraList = { ...list, id: id() };
  await save([
    ins("lists", extraList),
    upd("lists", { ...extraList, data: { name: "Review", status: "active" } }),
  ]);
  await assert.rejects(
    save([upd("lists", { ...extraList, board_id: board2.id })]),
    /Only owners/,
  );
  await assert.rejects(save([del("lists", extraList)]), /denied/);
  await assert.rejects(
    save([upd("boards", { ...board, position: 2 })]),
    /denied/,
  );
  await assert.rejects(
    save([{ table: "workers", action: "update", row: ["a@example.com"] }]),
    /denied/,
  );
  await assert.rejects(
    q("insert into workspace_members values($1,$2,'owner')", [w, outsider]),
    /row-level security/,
  );
  await login(viewer);
  assert.equal((await thread())[0].id, comment.id);
  await assert.rejects(post("Viewer update"), /row-level security/);
  assert.equal((await snap()).role, "viewer");
  await assert.rejects(save([upd("cards", card)]), /read-only/);
  assert.equal(
    (await q("update cards set position=4 returning id")).rows.length,
    0,
  );
  await assert.rejects(
    q("insert into cards select * from cards limit 1"),
    /row-level security/,
  );
  await login(outsider);
  assert.equal((await thread()).length, 0);
  await assert.rejects(post("Outside update"), /row-level security/);
  assert.equal((await q("select * from cards")).rows.length, 0);
  assert.equal((await q("select * from workspace_members")).rows.length, 0);
  await assert.rejects(snap(), /denied/);
  await db.exec("reset role;set role anon");
  await assert.rejects(thread(), /permission denied/);
  await assert.rejects(snap(), /permission denied/);
  await assert.rejects(q("select * from boards"), /permission denied/);
  await login(owner);
  await assert.rejects(
    q(
      "update workspace_members set role='viewer' where workspace_id=$1 and user_id=$2",
      [w, owner],
    ),
    /at least one owner/,
  );
  await save([
    upd("lists", { ...dest, board_id: board.id }),
    upd("cards", { ...card, list_id: dest.id }),
  ]);
  assert.equal((await snap()).cards[0].board_id, board.id);
  assert.equal((await post("Owner update")).author_id, owner);
  assert.equal((await thread()).length, 2);
  await save([del("cards", card), del("lists", dest), del("boards", board2)]);
  assert.equal((await thread()).length, 0);
  await q(
    "update workspace_members set role='viewer' where workspace_id=$1 and user_id=$2",
    [w, member],
  );
  await login(member);
  assert.equal((await snap()).role, "viewer");
  await login(owner);
  await q("delete from workspaces where id=$1", [w]);
  assert.equal(
    (await q("select * from workspace_members where workspace_id=$1", [w])).rows
      .length,
    0,
  );
  await db.close();
  console.log(
    "PostgreSQL migration and role matrix passed: bootstrap, scoped reads, CRUD restrictions, role changes, cross-parent and cross-workspace constraints, atomic moves, stale saves, rollback, last-owner protection and cascade deletion.",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
