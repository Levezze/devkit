> **Archived 2026-12-09** — history, not current. Current: [`skills/consult-peers/SKILL.md`](../../../../skills/consult-peers/SKILL.md)

# Consult peers — Transcript

Append-only and verbatim. Each round is written the moment the user answers; it is never rebuilt from memory. Format: devkit's `share/planner/rounds.md`.

> 2026-12-07 10:50 `/consult-peers` idea taken into `/plan-feature`; survey done (no consult skill; review peers one-shot; no claude peer; all three CLIs document headless resume)

> 2026-12-07 10:55 the user, mid-turn: "I usually use Claude and then it spawns like a codex and an AGY agent but like if for example we use codecs and it should spawn a cloth agent in AGY if we use AGY it should spawn a clawed and codec agents right" → D-3

## R-1 · 2026-12-07 11:00 · plan-feature · opening §2 scale questions

### Asked
Nothing like this exists in devkit yet. Here's what the survey found:
- Today's peers are one-shot. codex runs in `codex review` mode, which can't take a prompt, so consulting needs `codex exec` and its resume.
- There is no `claude` peer. The built-in order is codex then agy, and your config reverses it to agy then codex.
- T3's `delegate_task` can already open a persistent thread on another provider, and CBC rooms exist. Both are candidate backends next to plain CLI resume.

Scale round:

❓ **Q-1** — **Type**: feature, architecture, refactor, other?

➡️ Feature. The folder would be `docs/plans/consult-peers/`, flat like the three existing plans.

❓ **Q-2** — **Repos**: devkit only, or also the CBC or T3 side?

➡️ devkit only. CBC and T3 are used through tools that already exist, so nothing changes in those repos.

❓ **Q-3** — **Due**: a date the first slices must ship by?

➡️ None.

❓ **Q-4** — **Slices**: one, or several?

➡️ Several, size L, so `/plan-feature`. My draft:
- **S1:** add a `claude` peer, and pick peers relative to the host (always the other two), in `PEERS.md` and your `review-peers` config. `pr-review` gets this too.
- **S2:** the `/consult-peers` skill on CLI resume. It covers persistent sessions, the `[peer]-*` naming, the rule to say only "consulting" until all answers are in, and that rule in `grilling` and the planner rounds.
- **S3:** T3 and CBC backends.
- **S4 (Later):** `pr-review` reuses live peers for re-review rounds.

Answer or edit any of these. After that I'll show the start card and create the plan folder in a new worktree off `main`.

### Answered
Q1 - feature
Q2 - devkit
Q3 - today.
Q4 - Again, why complicate? This isn't code, this is just writing up skill markdown files, no?

### Result
Q-1 → D-1 (feature) · Q-2 → D-1 (devkit only) · Q-3 → D-1 (due 2026-12-07) · Q-4 → D-2 (one slice, size M; route switched to plan-implementation)

## R-2 · 2026-12-07 11:10 · plan-feature → plan-implementation · opening §2 start card

### Asked
You're right: it's one slice. `devkit-config` only names the `review-peers` section and holds no peer defaults, so everything here is skill prose plus the tests that pin it. That makes it **size M with one slice**, so I'm switching to `/plan-implementation`. The real work is confirming each CLI's resume command by running it, not splitting it into PRs.

(the start card, as in README §0.2)

What S1 covers:
- **The `claude` peer:** added to `PEERS.md`, and the peer set becomes the other two of {claude, codex, agy}, whichever tool is the host.
- **The `/consult-peers` skill:** peers persist through CLI resume, name themselves with `[peer]-*`, and you only see "consulting" until every answer is in and consolidated.
- **T3 and CBC:** a short fallback note in the skill, no separate backend.

To make today, I'd leave `pr-review` reusing live peers as a follow-up. Should it be in this slice instead?

Approve the card or edit any line. Once you approve, I'll create the worktree off `main` and run the intent grill.

### Answered
Leaving PR review as a follow-up works as well. The question here is honestly a good one. Is using resumable peers for PR reviews actually a good thing? Because we might say that a fresh look each time is good, but on the other hand, we can say that looking at everything each time from scratch is wasteful and creates too many opinions on the same thing. So we can definitely try presumable for sure, but let's first see that it actually works here with the consult peers thing that you will implement and then you will actually run and you know then resume like instead of using your Gemini peer here, you will launch one using the CLI and we'll see if it works. If it does, then honestly you can just include it in the PR review as well because like it's minimal effort, isn't it?

### Result
Card approved → D-1. pr-review reuse → D-4 (conditional unit in S1, built only if the live consult-peers run works; first reviews stay fresh). Agent's view, given in reply: resume suits re-review rounds (the peer verifies its own findings, less churn), fresh suits first reviews; the cost is anchoring. Small but not free: codex's `review --base` mode can't resume, so re-reviews move to `codex exec resume`, and session ids must live in the run dir.

> 2026-12-07 11:20 worktree `docs/consult-peers` off origin/main 6ae38b0; probed headless resume on all three CLIs with a two-turn code-word test, all recalled the word: codex `exec --json -s read-only` → `thread_id`, then `exec resume --json <id>`; claude `-p --session-id <uuid>`, then `-p --resume <uuid>`; agy `-p --output-format json` → `conversation_id`, then `-p --conversation <id>` (resumed turn 25 s). Naming: only claude has a name flag (`-n/--name`); agy titles a conversation by its first prompt; codex `exec` sessions get no thread name

## R-3 · 2026-12-07 11:30 · plan-implementation · opening §3 intent grill

### Asked
Worktree `docs/consult-peers` and plan folder `docs/plans/consult-peers/` are up (README with the card, D-1–D-4, transcript). Resume is now proven headless on all three CLIs: each recalled a code word from turn 1 when resumed. Next, the intent grill, one round with my proposals.

❓ **Q-5** — **Problem and why now**

➡️ When an agent wants a second opinion mid-plan or mid-debug, the only tool is the one-shot review peers. They start cold every time, so the agent re-explains everything, and you can't ask a peer a follow-up. The peer set is also hardcoded (codex, then agy), so a Codex host gets only one peer. Why now: you already work this way by hand.

❓ **Q-6** — **Who and stories**. Actors: you (you decide scope and "done"), the host agent, the two peers, and `pr-review`. Proposed stories:
- **US-1** — As the developer, mid-plan or mid-debug, I say "consult peers", and the host asks the two other CLIs the same question independently, so I get three views without copying context myself.
- **US-2** — As the host agent, on a later consult in the same session, I resume the same peer sessions and send only the new question, so the peers keep what they already learned.
- **US-3** — As the developer, I see only "consulting" while peers work. When all are back, I get one consolidated answer: where they agree, where they disagree, each peer's unique points, and their questions. Nothing arrives piece by piece.
- **US-4** — As a host running under Codex or agy, I consult the other two of claude, codex and agy, so every host gets two peers.
- **US-5** — As the developer, I can find each peer session in its own app by its `[peer]-` name and continue it myself.
- **US-6** (conditional, D-4) — As `pr-review` on a re-review round, I resume the peers from the previous round, so they check the fixes against their own findings.

➡️ Accept as written.

❓ **Q-7** — **Outcome**

➡️ Three checkable criteria:
- **Live run:** this session, as a Claude host, consults agy and codex over the CLI, then resumes both on a second question, and each answer uses something from turn 1. This proves US-1 to US-3.
- **Peer choice:** the `PEERS.md` rule plus a test show that a Codex host picks claude and agy, and an agy host picks claude and codex (US-4).
- **Tests:** `npm test` is green.

❓ **Q-8** — **Scope**

➡️ In:
- the `/consult-peers` skill;
- the `claude` peer and the host-relative peer rule in `PEERS.md`;
- adding claude to your machine config `~/.config/devkit/workflow.md` (outside the repo, so I ask before touching it);
- one line in `grilling` and the planner `rounds.md` saying consult-peers can be used before asking you;
- the US-6 unit, if the live run passes.

Out:
- T3 and CBC backends, beyond a fallback note;
- any script or code;
- consulting peers automatically. It runs only when you or a skill asks for it.

One thing the probe showed, which the design has to handle: only claude has a name flag. agy titles a conversation from its first prompt, and codex `exec` sessions get no name. So `[peer]-<topic>` goes at the start of the first prompt, and the skill keeps the peer→session-id map in a notes file.

### Answered
So, I actually have a criticism for you, and that matters because this is how we plan this plan scale or multiple skills, right? I'll give you an example here. You say in question seven: peer choice: the peers.md rule plus a text. Now, what do you mean the peers.md rule? I don't know what that rule is. I don't know when you decided on that rule or where you wrote it initially, or where it's documented, but it's not something I'm aware of. I haven't seen it anywhere. I'm scrolling back up in the chat. I don't see it anywhere. So it must be something internal that you came up with or something you saw somewhere. But again, it never went through me. So I think what really matters whenever you invoke these skills of planning is that we add a command there that says, never assume the user knows what you're referring to when it comes to new concepts of a plan or even existing concepts of a plan. It's better to give a concise background or explanation or context to things rather than just state things. Because in this case, again, it's new, or maybe you see it as established from somewhere, but I have never seen it before. Now, in this case, by the way, I actually like this idea to have like a file that's kind of like ClaudeMD but for peers, and it's a config file. I appreciate it. But the way you present it left me thinking and trying to figure out where this came from. So, I think that's an important thing that agents, because of all of this context bloat and this constant interaction with consulting peers and different agents, there's a lot of internal discussion that happens outside of the user's view, which is good because it doesn't burn the chat interface, but then you have to understand that a lot of it is being conveyed to the user then as if the user was a part of that conversation. And even here now, I don't even know if you consulted your Gemini peer, and still you've done this mistake. So it shouldn't be like too much, it should just be a small addition to these skills, like this rule that don't assume that the things that you're presenting were already discussed with the user, or that the user has seen what you're referring to, which is some conversation, some plan, whatever. But I also don't want answers to become way too long at the same time, right? It should still be very concise and to the point. Now, I want this to be added to the scope as a single bullet point, and I accept all the rest of the question answers

### Result
Q-5 → D-5 · Q-6 → D-6 (US-1–US-6 as written) · Q-7 → D-7 · Q-8 → D-8, plus D-9 (new scope bullet: the "never assume the user has seen it" rule). Agent's reply explained: `PEERS.md` already exists (`skills/pr-review/PEERS.md`, the built-in peer list `pr-review` follows when the machine has no `review-peers` section); the machine config's `## review-peers` section replaces it; "the rule" meant writing D-3 into it; no peer was consulted during this plan.

> 2026-12-07 11:35 wrote prd.md §1.1–§1.5; README §0.5 D-5–D-9, §0.6 Q-5–Q-8 closed

> 2026-12-07 11:45 wrote slices/S1-consult-peers/slice.md and S1.map.md (local, ignored by *.map.md); pause

## R-4 · 2026-12-07 11:55 · plan-implementation · opening §5 pause

### Asked
(MAP card for S1, `slices/S1-consult-peers/S1.map.md`; gap named: consult launch lines don't fit the `review-peers` config shape)

### Answered
There's a couple of things looking at the map that I'm not sure about. First of all, what exactly is share/slash planner slash rounds.md? What does it mean exactly? Where does it live? What is share? What is planner? Now, the peer and session ID under temp because what if my laptop resets or crashes or anything happens and temp is wiped, I don't feel like it's a good idea. Our CBC roles they have a markdown map that they follow as they work, and it's always there. I don't know if it should be Markdown, it could be JSON, so it's more structured. But I think maybe if a planning session has peers, just like we were discussing the documenting of the planning, right? It's a process and it might take days, it might take even weeks because I might start planning something, then go away, work on something else, and then come back to it, which always happens. I feel like we should have this kind of like config.json for that planning session that has both its own chat ID and the peer chat IDs that it updates live, right? And then if anything changes, it can update it again. Obviously, the file shouldn't be called config.json, but you know what I mean. It should be specific to this planning session or planning phase, and just like the documents that we are creating that are specific to the planning phase and not to the overall repo documentation, right? This too should have its own IDs because, again, it's not like these IDs are in some way dangerous or, you know, it's just chat IDs so that if anything happens, it can find them again. Right? What do you think

### Result
Explained `share/planner/rounds.md`. Agreed: no `/tmp`; a per-plan session file. Agent's proposal, to confirm as Qs in the code-plan round: `docs/plans/<slug>/sessions.local.json`, never committed (ids only resume on this machine; same pattern as `links.local.md`), holding host and peer ids, names and last use, updated live; a pruned session falls back to a fresh peer briefed from README and transcript; with no plan folder, a per-repo file under `.git/`.

## R-5 · 2026-12-07 18:00 · plan-implementation · opening §5 pause (continued)

### Asked
(status: not ready to build; design round, walkthrough and build remain; discussion-doc shipped as PR #70, leftovers in issue #71 and a stale status line in its plan README)

### Answered
scale == skill. I write prompts via voice transcript and it fucks up often. So when I say skill and it writes scale. Now, if we're not ready yet, then why did we stop?

### Result
Taken as the go. Agent owned the stop: the pause waits for an explicit go and the agent never asked for it.

> 2026-12-07 18:05 probed: `claude -p --permission-mode plan` reads files and refuses writes; Claude Code exposes `CLAUDE_CODE_SESSION_ID` for the host's own id. Asked design round Q-9–Q-14 (R-6)

## R-6 · 2026-12-07 18:10 · plan-implementation · step 1 code plan

### Asked
Q-9 session file in the plan folder (`sessions.local.json`, never committed; `.git/devkit/consult-peers.json` without a plan; pruned session → fresh peer briefed from README and transcript) · Q-10 consult-peers doesn't read `review-peers`, D-3 fixes the set · Q-11 consult launch lines in `skills/consult-peers/PEERS.md` · Q-12 a `## claude` review peer in pr-review's PEERS.md, order codex, agy, claude, same in the machine config · Q-13 peers read-only (codex `-s read-only`, agy `--mode plan --sandbox`, claude `--permission-mode plan`), `[peer]-<topic>` first prompt, paths not pastes, follow-ups send only the new question, "consulting" until all back, four-part answer · Q-14 re-reviews resume the previous round's peers, ids in `.git/devkit/review-sessions/<pr>.json`, codex stays fresh if review mode exposes no id. (Full text re-posted in chat on request after the first posting was collapsed.)

### Answered
Q10 - well, that's **my** setup, but another person could have a different setup, as I already said - what if someone only has Claude? What then? What if I want to change my setup for different projects that give me different subscriptions? This *should be configurable*
Q12 - yes, but again, I'm saying it should be able to be used, not that it's the config for every place. Not every run should also use `claude`. Again, most of my implementation agents are already claude agents and there it doesn't need us to use a `claude` cli for almost anything, so again, it needs to be able to use it for sure, but should be **configurable** per developer/project
Q13 - agreed, but one important thing - I want consulting peers to be given as much as possible from the user's own words. Because here, a model can discern an intention that wasn't there, or another model can come back with with a different though about what the user said or meant, and ask the user for clarification. I don't want a context overflow but I do want at least relevant quotes for everything with context
Q14 - awesome, it also gives us a good audit trail for the actual pr review process

### Result
Q-9 → D-10 (unanswered, taken as accepted: it was the user's proposal in R-4) · Q-10 → D-11 (configurable per developer and per project; mechanism → Q-15) · Q-11 → D-12 (unanswered, taken as accepted; built-in lines, which config can replace) · Q-12 → D-13 · Q-13 → D-14 · Q-14 → D-15

## R-7 · 2026-12-07 18:20 · plan-implementation · step 1 code plan

### Asked
Q-15 — consult-peer config: (A) a new `consult-peers` config section, like `review-peers`, in `~/.config/devkit/workflow.md` or a repo's `.devkit/workflow.local.md`, never from a committed file; built-in default without it; costs a small resolver change, tests and a docs line, which breaks D-8's "no code" line. (B) reuse `review-peers`: no code, but one section describes both and reviews and consults can't differ. Recommended (A). Also explained the Claude-only case: default peers are every installed CLI except the host's own, so none; the skill says so; a section can name `claude` to run a separate Claude session as the peer.

### Answered
Okay, question nine, yeah, sure. Question eleven. Yeah, sounds good. Why not? Question fifteen. Yeah, consult peers and review peers. That makes perfect sense. So option A looks good

### Result
Q-9 confirmed (D-10) · Q-11 confirmed (D-12) · Q-15 → D-16 (option A); D-8's "no script or code" line revised by D-16 for the resolver change only

> 2026-12-07 18:25 probed prompt-from-file: codex `exec -` reads stdin; claude `-p` reads stdin; agy `-p` needs the prompt as an argument, passed as `"$(cat "<file>")"`, which the shell never re-evaluates; a prompt holding `$(...)` and backticks ran nothing on any of the three

> 2026-12-07 18:40 probed: `claude -p --permission-mode plan` runs `git rev-parse`/`git diff`; `codex exec review --json` exists. Wrote design.md §3.1.1–§3.1.10 and walkthrough.md §4.1.1–§4.1.5; revised prd.md §1.4, §1.5 and slice.md from §3.1.10; S1 designed

> 2026-12-07 19:05 probed: claude `--permission-mode dontAsk` with a read-only `--allowedTools` list denies Write and `touch` at the tool; `--setting-sources "" --strict-mcp-config` loads no MCP servers, hooks or global CLAUDE.md; codex resume needs `-c sandbox_mode='"read-only"'` and enforces it; claude and codex resume from another cwd. Folded into design §3.1.4. Q-16 (session file location) → D-17, git common dir, assumed as the reversible option

> 2026-12-07 20:30 U1.7 live run: codex and agy launched fresh, then resumed from the worktree with a delta prompt; each recalled its turn-1 finding without re-reading. A claude peer (named by a `consult-peers` section, the Claude-only case) launched with a chosen `--session-id` and resumed the same way. Fixed from their findings: each launch line is a `{ …; }` group after the setup's `&&`; a fresh claude id is pending (`"started": null`) until live, checked against its last run before a fresh start, and cleared on a dead fresh run; a harness that doesn't wake the agent checks for `.exit` files; a run stopped at 15 minutes is dead without one; PEERS.md's intro keeps the host rule under a configured list; agy's read-only limit stated as by request, not by the tool. Open for the user: where `sessions.json` lives (agy, on D-17); whether agy stays a default peer; whether the status line updates per peer (claude)

> 2026-12-07 21:00 the user, on the U1.7 report. On peers shared by two chats on one topic: "No, it is not what I want. Each sessions gets its own consultants. In technical terms - what is a "topic"? How is it defined? Who knows and passes it to peers?" → D-18. On Q-17: "I did not ask for anything like that, you are the only one who interacted with these consultants". On Q-18: "Yes of course - we never had a requirement of peers being hard-coded to be read-only" → D-19

> 2026-12-07 21:15 U1.8: probed agy text mode — under `--mode plan` a conversation is titled `/plan ` and the prompt's start, so a `[review]-<run>` prefix finds its id in `agy conversations list`, and `--conversation <id>` resumed it with recall. pr-review re-reviews now resume claude (chosen `--session-id`) and agy (found by name); codex review mode keeps no id and starts fresh (D-15). Ids per round in `<common>/devkit/review-sessions/<pr>.json`. S1 done
