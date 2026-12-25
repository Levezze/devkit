---
name: "plan:project"
description: "Plans a whole project and keeps that plan alive: what it is for, how it gets from idea to real use, what is in and out, its parts and stack, and which features come first. Use to start a new project, to give an existing one a direction, or to go over the plan again when something shipped or changed."
---

# Plan: project

What are we making, for whom, and how does it get from here to people using it?

A feature has an end: it ships and its plan is archived. A project has none. It holds many features, some of them not thought of yet, so its plan stays open and stays short. It settles the direction and the next few steps, and says plainly what isn't clear yet. The detail belongs to each feature's own plan.

Every `../` path is relative to this skill's real directory: resolve it with `realpath` first.

**Unattended** means started with `--afk`, or the user said they are away: where a step asks them, take its *Unattended* line and mark the choice `assumed:` in the plan.

## 1. Start from what exists

- **The plan itself.** One file, `project.md`, directly in the plans folder, above the folders of the single plans ([`plan-folder.md`](../../share/planner/plan-folder.md) *Where it lives* finds it). A project of several repositories has one. The user may keep it elsewhere or cut their work up differently: follow them. [`PROJECT.md`](PROJECT.md) is the form, and `/discussion-doc` says how the conversation points into it.
- **When there is one already**, this is a repeat visit: go to §6.
- **When there is code already**, read it first: the guides, the parts, what people use today, what shipped lately. Write that down as it is, and mark the direction you infer from it as inferred.
- **The user's own words**, in this chat and in earlier notes, go into the plan in their wording wherever that is clearer than yours.

## 2. The purpose

Talk it through, broad before deep, a few questions at a time, each with your suggestion ([`rounds.md`](../../share/planner/rounds.md)):

- Who is it for? Real people, with what they do today and what bothers them about it.
- What is different for them once it exists? Something you could see happen.
- What is it not? The things others would expect, that this one leaves out on purpose.
- Why this, and why you? What do you know or have that others don't?
- What would make you stop?

*Unattended:* write what the request and the repository say, and list the rest as open questions.

**Then doubt it.** For a new project, or a new direction, run `/review:concept` on this section before you design anything: has somebody built it, did it work, what does it stand or fall with?

## 3. From idea to real use

Name the stages this project goes through, and what proves that each one is done. Usually:

| Stage | Done when |
|---|---|
| **Idea** | you can say who wants it and why, and it survived the doubts |
| **Proof** | the riskiest part has been seen working, in an experiment |
| **First users** | real people do the main thing from start to finish, without you beside them |
| **Growing** | it keeps working with more people, more data, and a bad day |
| **Kept** | it runs with little work, and somebody owns that work |

Say which stage it is in now. Work that belongs to a later stage waits: a first version doesn't need what ten thousand users need. What must not wait, at any stage: the data people trust you with, and anything that is hard to change later.

## 4. The shape

- **Parts:** what there is, what each one is responsible for, which one owns the contract between two of them. One diagram.
- **Stack:** what the user already knows and runs comes first, then the most ordinary choice that does the job. Compare two or three options only where changing your mind later is expensive: the data store, sign-in, payments, hosting, the platform. Check the current versions, prices and limits, with links and dates.
- **Buy, borrow or build:** for each part, is there a product or a library that does it? Build what makes this project worth having.
- A choice that is hard to undo, surprising and a real trade-off gets an ADR ([`ADR-FORMAT.md`](../domain-modeling/ADR-FORMAT.md)).
- A question that only building can answer goes to `/build:prototype` first.

The user decides. *Unattended:* take the choice that is easiest to undo, and leave one that can't be undone open.

## 5. What comes first

Cut the work into features, each something a person would notice. The first one is the smallest thing that goes the whole way, from the person's first step to the result. Next comes whatever removes the biggest doubt, then what the next stage needs.

Put each one in **Now**, **Next** or **Later**, with no detail beyond a line or two. Two or three in Now is plenty. What you can feel coming but can't put into words yet goes under *Not clear yet*, and what the user ruled out goes under *Out*, with the reason, so it doesn't come back by accident.

Say roughly how long the next stage takes, as a range, with what it assumes and how sure you are. A date is a promise: write one only when the user gave it, with what depends on it. Who does what gets a line when more than one person works on it.

**Hand on:** the first Now feature → `/plan-feature`, or `/plan-implementation` when it fits one PR. Its README's `Up:` line links back to `project.md`. A project that will hold people's data, money or accounts → `/plan:security` before the first user. The board, when there is one, follows [`views.md`](../../share/planner/views.md). *Unattended:* stop at the plan, unless the request said to build.

## 6. Coming back

Come back when a feature shipped, when something you learned changes the picture, or when the user asks "what next?". Keep it to one sitting:

1. Run `/plan:status`: what shipped, what is stuck, what the plan says that is no longer true.
2. Did what shipped do what §2 hoped? Ask the user, and look at the numbers if there are any. *Unattended:* only the numbers.
3. Bring what has become clear out of *Not clear yet*. Drop what nobody misses any more.
4. Is the stage still right? Settle what is Now.
5. Fix the plan in place, and add a line under *What changed*, with the date and why.

A plan longer than about two pages has taken on detail that belongs in a feature's plan. Move it there.
