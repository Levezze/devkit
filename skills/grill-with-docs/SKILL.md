---
name: grill-with-docs
description: "Grill a plan while recording ADRs and a glossary. A relentless interview that writes the docs as decisions land."
disable-model-invocation: true
---

Call the Skill tool twice, for "grilling" and "domain-modeling".

Without a Skill tool (Codex, Cursor, Antigravity), or when either skill isn't installed, resolve this skill's directory with `realpath` (an installed skill is a symlink into the devkit checkout), then read the sibling files `../grilling/SKILL.md` and `../domain-modeling/SKILL.md` from that real directory and follow both in this session. Resolving first matters: a path tool that collapses `..` before following the symlink looks in the install directory, where the siblings may not exist.
