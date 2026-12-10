# ADR 0003 — Finished plans are archived, not deleted

- Status: Accepted
- Date: 2026-12-09
- Applies to: plan folders written by `plan-feature` and `plan-implementation`; `documentation-pass --close`; `merge-pr` step 11

A finished plan moves to an `_archive/` folder beside the plans (`docs/plans/_archive/<slug>/`, or the path a repo's `docs` config names with `Archive:`), and every file in it starts with `> **Archived <date>** — history, not current. Current: <links>`. We weighed deleting finished plans, so that no agent could grep stale designs and read them as current, and leaving them in place. Deleting loses the reasoning, the decisions and the transcripts, and breaks every PR, issue and tracker item that cites them. Leaving them in place lets their stale text pass for current truth. Archiving keeps the history while the path and the first line say it isn't current, and agents leave `_archive/` out of searches for current behavior. Links to a plan are repointed at its archived path, never at the current docs, since whoever cited it meant the plan. The merge that completes a plan starts the close-out PR that moves it, after a documentation pass brings the feature's current docs up to date.

Origin: docs/plans/doc-lifecycle D-13 — finished plans are kept as history in an archive folder, marked by their path and an Archived line, with links repointed to them
