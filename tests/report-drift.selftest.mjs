#!/usr/bin/env node
// Exercises the reporter without a key, a network or a board, so that pull
// request CI proves it works rather than the first real failure being its first
// real execution.
//
// Each case stubs fetch with a board, runs the reporter in-process, and asserts
// what it would have written.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPORTER = join(HERE, "report-drift.mjs");

const ME = { identity: { id: "u-1", email: "someone@example.com" } };
const task = (over = {}) => ({
  id: "t-drift",
  title: "[Skill drift] 1 claim in the public skill no longer holds",
  details: "First seen 2026-01-01. Last seen 2026-01-01.",
  status: "backlog",
  completed: false,
  ...over,
});

// A board is { null: [...], backlog: [...], "in-progress": [...] }, a missing
// column reads empty; every other route 404s so an unexpected call is loud.
function harness(board, tags = [{ id: "tag-nh", name: "needs-human" }]) {
  return `
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      const method = init.method ?? "GET";
      calls.push(method + " " + u.replace(/^https?:\\/\\/[^/]+/, "") + (init.body ? " " + init.body : ""));
      const json = (body, status = 200) =>
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (u.includes("/me")) return json(${JSON.stringify(ME)});
      const board = ${JSON.stringify(board)};
      const status = /status=([^&]+)/.exec(u)?.[1];
      if (method === "GET" && status) {
        const items = board[status] ?? [];
        return json({ meta: { totalItems: items.length, hasNext: false }, items });
      }
      if (method === "GET" && u.includes("/tags")) {
        return json({ meta: { hasNext: false }, items: ${JSON.stringify(tags)} });
      }
      if (method === "POST" && u.endsWith("/tasks")) return json({ task: { id: "t-new" } }, 201);
      if (method === "PATCH" || method === "PUT") return new Response(null, { status: 204 });
      return json({ error: "unexpected" }, 404);
    };
    process.on("exit", () => console.log("CALLS " + JSON.stringify(calls)));
    await import(${JSON.stringify(REPORTER)});
  `;
}

function run(board, env = {}, tags) {
  const res = spawnSync(process.execPath, ["--input-type=module", "-e", harness(board, tags)], {
    env: {
      ...process.env,
      NOAN_TASK_API_KEY: "stub",
      NOAN_TASK_ASSIGNEE_ID: "person-1",
      FAILURES: "descriptions are absent from every read schema",
      ISSUE_URL: "https://example.invalid/issues/1",
      RUN_URL: "https://example.invalid/runs/1",
      DRY_RUN: "",
      KIND: "drift",
      ...env,
    },
    encoding: "utf8",
  });
  const calls = JSON.parse(/CALLS (\[.*\])/.exec(res.stdout ?? "")?.[1] ?? "[]");
  const writes = calls.filter((c) => !c.startsWith("GET "));
  return { ...res, calls, writes, paths: writes.map((w) => w.split(" ").slice(0, 2).join(" ")) };
}

let failures = 0;
const check = (name, cond, detail) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}`);
  if (!cond) {
    failures++;
    if (detail) console.log(`      ${detail}`);
  }
};

// An open task in backlog is refreshed, not duplicated.
let r = run({ backlog: [task()], "in-progress": [] });
check(
  "refreshes an open task in backlog",
  r.status === 0 && r.paths.length === 1 && r.paths[0] === "PATCH /v1/tasks/t-drift",
  `writes were ${JSON.stringify(r.writes)}`,
);

// The week someone starts it is the week a duplicate would have appeared.
r = run({ backlog: [], "in-progress": [task({ status: "in-progress" })] });
check(
  "refreshes an open task someone has started",
  r.status === 0 && r.paths.length === 1 && r.paths[0] === "PATCH /v1/tasks/t-drift",
  `writes were ${JSON.stringify(r.writes)}`,
);

// A completed task is history; a new one is correct.
r = run({ backlog: [task({ completed: true, status: "backlog" })], "in-progress": [] });
check(
  "files a new task when the previous one is done",
  r.status === 0 &&
    r.paths.includes("POST /v1/tasks") &&
    r.writes.includes('PUT /v1/tasks/t-new/assignees {"assigneeIds":["person-1"]}'),
  `writes were ${JSON.stringify(r.writes)}`,
);

// A task someone moved to Needs Human is still the open one.
r = run({ null: [task({ status: null })], backlog: [], "in-progress": [] });
check(
  "refreshes an open task in Needs Human",
  r.status === 0 && r.paths.length === 1 && r.paths[0] === "PATCH /v1/tasks/t-drift",
  `writes were ${JSON.stringify(r.writes)}`,
);

// A new task lands in Needs Human: no status on the create, then the tag.
r = run({ backlog: [task({ completed: true })] });
const create = r.writes.find((w) => w.startsWith("POST /v1/tasks "));
check(
  "files a new task in Needs Human with the needs-human tag",
  r.status === 0 &&
    create && !("status" in JSON.parse(create.slice("POST /v1/tasks ".length))) &&
    r.writes.includes('PUT /v1/tasks/t-new/tags {"tagIds":["tag-nh"]}'),
  `writes were ${JSON.stringify(r.writes)}`,
);

// A workspace without the tag still gets the task.
r = run({ backlog: [task({ completed: true })] }, {}, []);
check(
  "files untagged when the workspace has no needs-human tag",
  r.status === 0 && r.paths.includes("POST /v1/tasks") && !r.paths.includes("PUT /v1/tasks/t-new/tags"),
  `writes were ${JSON.stringify(r.writes)}`,
);

// Drift and a blocked suite must not overwrite each other's task.
r = run({ backlog: [task()], "in-progress": [] }, { KIND: "config" });
check(
  "a config report does not reuse the drift task",
  r.status === 0 && r.paths.includes("POST /v1/tasks"),
  `writes were ${JSON.stringify(r.writes)}`,
);

// An empty board is a key that cannot see tasks, not an empty board.
r = run({ backlog: [], "in-progress": [] });
check(
  "refuses to file against a board it cannot see",
  r.status !== 0 && /entirely empty board/.test(r.stderr ?? ""),
  `exit ${r.status}, stderr ${(r.stderr ?? "").split("\n")[0]}`,
);

// An agent's key must not assign the task to the agent.
r = run({ backlog: [task({ completed: true })] }, { NOAN_TASK_ASSIGNEE_ID: "" });
check(
  "refuses to file without someone to assign",
  r.status !== 0 && r.writes.length === 0 && /NOAN_TASK_ASSIGNEE_ID/.test(r.stderr ?? ""),
  `exit ${r.status}, writes ${JSON.stringify(r.writes)}`,
);

// Nothing to report is not an error.
r = run({ backlog: [task()], "in-progress": [] }, { FAILURES: "" });
check("does nothing when there are no failures", r.status === 0 && r.writes.length === 0);

console.log(`\n${failures ? `${failures} failing` : "all cases pass"}`);
process.exit(failures ? 1 : 0);
