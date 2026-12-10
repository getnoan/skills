# NOAN Agent Skills

Open [Agent Skills](https://agentskills.io) for building on [NOAN](https://getnoan.com) — the fact layer for agentic business. A skill is a single `SKILL.md` your agent reads to learn how to ground itself in your company's verified facts and work your NOAN task board. The format is an open standard supported by Claude Code, OpenAI Codex, GitHub Copilot, Cursor, Gemini CLI, and 20+ other agents — one file, any model.

The NOAN API itself is plain REST with a bearer key. Full spec: <https://api.getnoan.com/openapi.json>

## Skills

| Skill | What it does |
| --- | --- |
| [`noan-fact-layer`](skills/noan-fact-layer/SKILL.md) | Read and write verified company facts, contacts, notes, and tasks through the NOAN API. Grounding-first: agents answer from facts, not guesses. On first connect to an empty workspace it runs a guided setup — seeding the fact layer from your website, repo, and docs, then handing it back for review ([references/](skills/noan-fact-layer/references)). |
| [`noan-fact-candidate-capture`](skills/noan-fact-candidate-capture/SKILL.md) | Catch durable business truth at the moment it surfaces — a pricing change, a positioning shift, a customer insight — and queue it for review as a fact candidate. Writes a note and a backlog task; never writes a fact. Consumed by the fact-alignment agent in the [agent pack](https://github.com/getnoan/agent-pack). |

## Install

**One command, everything (recommended):** the NOAN wizard takes your API key, points your
coding assistants at the NOAN MCP server, installs these skills, and checks whether your fact
layer has anything in it yet.

```bash
npx -y @getnoan/wizard@latest
```

A coding assistant can run it too, without prompts: `NOAN_API_KEY=… npx -y @getnoan/wizard@latest --yes --json`.
Source and options: [getnoan/wizard](https://github.com/getnoan/wizard).

**Claude, ChatGPT and other chat apps:** no key and no terminal. Add NOAN as a connector in
the app — address `https://mcp.getnoan.com/mcp`, then sign in with your NOAN account — and give
the app this skill wherever it takes skills or project instructions. For several projects, add
one connector per project, with the address shown in each project's Settings > API. The skill
notices it is connected through tools and follows [`references/connector.md`](skills/noan-fact-layer/references/connector.md);
your Google Drive or Notion connectors in the same app are how it reads your existing documents.

**Just the skills, any agent:**

```bash
npx skills add getnoan/skills
```

**Claude Code** — as a plugin:

```text
/plugin marketplace add getnoan/skills
/plugin install noan@noan-skills
```

or copy the skills in directly:

```bash
git clone https://github.com/getnoan/skills /tmp/noan-skills && mkdir -p ~/.claude/skills && cp -r /tmp/noan-skills/skills/* ~/.claude/skills/
```

Auto-update is off for third-party marketplaces by default, so a plugin install
stays on the copy it installed until you run `claude plugin update noan@noan-skills`
or turn on auto-update for `noan-skills` in `/plugin`.

The plugin also installs one hook. Noticing that something worth recording just
went past is not a thing you can ask for after the fact, so the plugin adds a
short standing note — [`hooks/capture-instruction.md`](hooks/capture-instruction.md),
three sentences — to the start of each session, telling the agent to watch for
durable business facts and queue them. Read it before you install; it is the only thing
here that speaks unprompted. If you would rather not have it, copy the skills in
directly instead of installing the plugin, or disable the plugin with `/plugin`
— the skills work on their own, they just wait to be asked.

**OpenAI Codex:** copy the directories under `skills/` into `~/.codex/skills/`.

**Everything else:** the skill is plain markdown. Fetch it from `https://getnoan.com/skill.md` (or the [raw file](https://raw.githubusercontent.com/getnoan/skills/main/skills/noan-fact-layer/SKILL.md)) and put it wherever your agent reads instructions — an `AGENTS.md`, a system prompt, a rules folder.

## Setup

On the connector route above, signing in is the whole setup. Everywhere else, the skill authenticates with an API key from your NOAN workspace ([app.getnoan.com](https://app.getnoan.com) → create an API key; every plan includes unlimited keys):

```bash
export NOAN_API_KEY=...
```

Never paste the key into a chat — set it in the environment your agent's tools run in.

**Running headless?** The skill's write-confirmation guardrail assumes a human in the loop. For unattended agents (cron, CI, autonomous fleets), issue a **read-only** key so the API enforces the boundary itself. Give an unattended agent its own identity too: create the agent under **Settings → Team**, then its key under **Settings → API → Agent API Keys**. Everything written with a key is attributed to the key's owner, so on a person's key the agent's writes and comments look like that person's.

## License

MIT
