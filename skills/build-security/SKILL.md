---
name: "build:security"
description: "Carries out one action of a security plan that isn't an ordinary code change: turning on two-step sign-in, replacing a key, removing an old account or app, tightening a role or a setting. Guides the user through it step by step and checks from the outside that it worked. Use with a SEC-n item of the plan from plan:security, or for a single such change."
---

# Build: security

One action from the security plan, done and checked.

Read the plan first: `${XDG_STATE_HOME:-$HOME/.local/state}/devkit/security/<project>/plan.md` ([`plan:security`](../plan-security/SKILL.md) writes it and says how it stays private; the same rules hold here). Every `../` path is relative to this skill's real directory: resolve it with `realpath` first. With no plan and one clear change, go on and offer the plan afterwards. With no plan and a broad wish ("make it secure"), start with `/plan:security`.

**Code goes the normal way:** `/implement` for a small fix, `/plan-implementation` or `/plan-feature` for more. The rest of this skill is for accounts, keys, people and settings.

**Signs of a break-in** while you work: stop, and do §7 of [`review:security`](../review-security/SKILL.md).

## 1. Before

Tell the user in a few lines:

- what changes, on which account and environment, and what it protects;
- what depends on it: search the code, the deployment settings, the build and the other repositories for the key, account or setting by its name, never by its value;
- what could stop working, how you would notice, and the way back;
- who has to do it. Prefer the least powerful sign-in that can.

**Then ask for a yes for exactly this change.** Replacing, revoking, removing or locking something needs that yes every time, and a yes for one item is not a yes for the next. *Unattended:* prepare everything, write the exact steps into the plan, leave the change itself open, and go on with the next item.

## 2. Do it

- The user signs in and clicks; you say which page, what to choose and what they should see. For a longer sequence, `/wizard` can write them a guided script.
- **A secret never passes through the chat,** a command line, a log or a commit. It goes from the provider's page into the secret store, or through the harness's private prompt when it has one.
- **Something new before something old:** create the new key, put it everywhere the old one is used, prove that each place works with it, then switch the old one off, and only after a quiet period delete it. Switching off can be undone; deleting can't.
- Locking down an account: first make sure a second person or a recovery code can get in.
- One change at a time, and production last.

## 3. Check from the outside

Not "the setting is on", but the effect: the old key is refused, the removed account can't sign in, the page is closed to a stranger, and the product still works. Look at the logs for the first errors.

## 4. Write it down

In the plan: done, the date, how you know, and what is left (the old key's deletion date, for example). Then say what the next item is.
