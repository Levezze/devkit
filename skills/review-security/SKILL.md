---
name: "review:security"
description: "Reviews a whole repository for ways data, access or money could leak or be misused: who may do what, secrets, sensitive data, dependencies, build and deployment, and files that instruct agents. Use for a security review of a repository or a system, or when a wider risk shows up in one PR."
---

# Review: security

What here is worth protecting, and how could someone reach it?

Follow [`../../share/review/repo-review.md`](../../share/review/repo-review.md): it has the scope, the reading order, the proof, the outcomes and the report. Every `../` path is relative to this skill's real directory: resolve it with `realpath` first.

**Keep it private.**
- The report is a map of the weak spots: it stays in the owner-only folder. Until a fix is live, its branch, commits, PR and tests describe the change in neutral words ("check ownership in the export route"), not the hole.
- Write down where a secret is, never its value. The same goes for personal data.
- Prove a hole with your own test accounts on a local or test system. In production, only read.
- Peers get the source, the commit and the question. They don't get this report, logs, production data or access. Ask them to say where a secret is, never its value. Their answer goes into the report, never into a discussion document.

**Model.** Use the one you were started with. Say which it is and ask whether the user wants another. *Unattended:* carry on with it.

## 1. What is worth protecting

What the product is, who uses it and how many, which data would hurt people most if it got out, what moves money, what is the owner's own know-how, and where each of these lives. Read it from the guides and the code, then ask the user what is missing. *Unattended:* mark what you inferred. Few users can still mean serious harm to each of them.

## 2. What is going on today

Check the date. Take the versions first (below), then search for recent attacks and warnings about the tools, services and packages this project uses, in general terms: the project's name, domains, accounts and private packages never go into a search. Give each claim a date and a link.

Take the exact versions from the lockfiles, indirect packages and build tools included, and compare them with the advisories and the known malicious releases: osv.dev has both, and an id there that starts with `MAL-` is a malicious one. The project's own audit command is a start. A valid signature doesn't clear a release, and a recent date alone doesn't condemn one. Never install a suspect version to look at it. A bad version that has been replaced since may still have run: check what the builds and machines installed in those days.

## 3. Who may do what

List every way in: routes, jobs, webhooks, queues, admin tools, files and links that are public. For each: who may use it, where that is checked, and where it is checked that the thing asked for belongs to them. The one that differs from its neighbours is where to look. Try the sensitive ones on a test system as another owner, with a lower role and with an expired session.

## 4. Where sensitive data goes

Follow it from where it is entered to where it is stored, shown, logged, sent to others, backed up and deleted. Look at error messages, URLs, analytics, support tools and test data.

## 5. How it could be tricked

Input that reaches a query, a command, a path, a template, a redirect or a request made by the server. Uploads. Sessions, tokens and password resets. Costly calls without a limit. Text from outside that reaches a model which can use tools, and model output that gets run or trusted.

## 6. How it is built and run

- secrets in the code, its history, the build logs and the images;
- what the build and deploy steps may do, who can start them, and whether what they pull in is pinned;
- who and what has access: people, service accounts, keys, connected apps, and rights wider than their use;
- what is open to the internet that needn't be;
- files that instruct agents, editors and hooks: recent changes, who made them, and characters you can't see.

Read only what you are allowed to. What you can't see becomes a short list of checks for the user.

## 7. What can't wait for the report

**A hole anyone could use now:** tell the user at once, privately, with who it exposes and what closes it. It goes to the top of the list, and releasing its fix to production is their decision unless they already made it.

**Signs of a break-in, or a leaked secret in use:** stop, and tell the user what you saw, when, and what is still unsure. Tell the agents working on the affected parts to pause. Recommend taking the affected machine or account out of use and keeping the evidence. With malware on a machine, isolate it before revoking its tokens: some of it destroys files when a token stops working. Otherwise a leaked secret is replaced as soon as possible. Change no access yourself.

**A secret that got out**, with no sign that it is in use: in a public repository, a log or a chat it counts as known to others. Tell the user at once, and it is replaced as soon as possible.

*Unattended:* send the user a notification if your harness has one, without details of the hole, put it first in your answer, and go on with what isn't affected.

## 8. Fixing

A code fix comes with a test that fails without it. Rotating, revoking or removing access happens only with the user's yes for that item; *unattended*, it waits in the report. Which laws apply to this data is a question for a professional: name it, and don't answer it.
