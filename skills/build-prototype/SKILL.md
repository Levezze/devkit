---
name: "build:prototype"
description: "Answers a question by building it quickly several ways: separate experiments from the bare minimum to something wild, each logged as it runs, then conclusions and a recommendation. Its code is never merged. Use when it isn't clear whether something can work or which way is best, with or without a plan."
---

# Build: prototype

Would this work, and which way? Find out by building, not by arguing.

What comes out is knowledge: a log, conclusions and a recommendation. The code is thrown away. The way that wins is planned and built again properly.

**Unattended** means started with `--afk`, or the user said they are away: where a step asks them, take its *Unattended* line.

## 1. The question

Settle with the user, in a few lines:

- the question, and what would count as an answer: something you can see or measure, the same for every experiment;
- the limits: how many experiments (three, unless they say otherwise), how much time and money, which services may be used.

*Unattended:* take the question from the request, three experiments, nothing that costs money beyond what is already allowed, and mark it as `assumed:`.

**Never** production, real customers, real people's data or a real payment. Use made-up data and accounts of your own. An experiment that needs more than that goes to the user first; *unattended*, it is skipped and named in the conclusions.

Look around first: has someone tried this here already, does a library or product do it, what do others report? That often answers half the question.

## 2. The experiments

Pick ways that differ in kind, not in detail:

- **E1, the bare minimum:** the least that could possibly answer the question;
- **E2, the obvious way:** what most people would build;
- **E3, something wild:** one that breaks an assumption everybody makes.

Each gets its own branch, `proto/<topic>/E1-<name>`, in its own worktree, from the same starting point. They share nothing while they run: no code, and each its own ports, database, queues and files. When the harness offers other models, let different ones build different experiments, with the same question and the same measure: they don't all think alike.

Speed comes first here: no tests first, no clean-up, no edge cases. But it has to **run**, and somebody has to look at it. "It compiles" answers nothing.

**Write the log while it happens**, not afterwards. You keep it, not the agents that run the experiments, in one file for the topic (the `discussion-doc` skill says where; outside it, `docs/discussions/<topic>/`, kept out of git):

| ID | What and why | Model | Branch, first and last commit | What happened, with proof | Cost |
|---|---|---|---|---|---|
| E1 | <the idea, and what you expect> | <which> | `proto/…`, `<id>..<id>` | <numbers, screenshot, output> | <time, money> |

A failed experiment stays in the log with its reason: it is worth as much as a good one. Commit each before you compare them. An experiment that raises a better question may change the next one; write down that it did. Stop at the limit, answered or not.

## 3. The conclusions

Put them at the top of the same file:

- the answer, and how sure you are;
- the experiments side by side, by the measure from §1;
- what surprised you, and what you now know not to do;
- your recommendation: build it (which way, and what the real version needs that the experiment left out), try one more thing, or drop it.

Then go through it with the user. *Unattended:* leave it for them; don't start building the winner unless the request said so.

**Afterwards.** "Build it" → `/plan-feature` or `/plan-implementation`, with the conclusions as input. Nothing from an experiment's branch is merged or copied over unread. Keep the branches until that plan is written or the idea is dropped. Then remove the worktrees and, with the user's yes, the branches; first see that the log holds what was worth keeping, since its commit numbers stop working. *Unattended:* keep the branches.
