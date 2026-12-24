# What the merge gate can't close

`merge-pr` step 6 checks the review policy and merges in one call. A rule the base gains, or a tier the PR body raises, in the seconds between the check and the merge still merges. GitHub can narrow that, when the user wants it. On the base branch:

- **Require status checks to pass before merging**, with **Require branches to be up to date before merging**, and let no one bypass it (*Do not allow bypassing the above settings* in branch protection, no bypass permissions in a ruleset). A base commit that adds a rule then forces a new head, which no review covers yet.
- **Require a check that recomputes the policy** and compares it with the review's `Policy:`. The PR must not be able to change it: an `on: pull_request` workflow runs the PR's own copy of its file. Use a GitHub App's check, a workflow a ruleset requires at a pinned ref, or a `pull_request_target` workflow that never runs the PR's code. Have it rerun on the `edited` activity type.

Two gaps stay. After a body edit, the old green check stands until the `edited` run posts its pending status. And an edit to the body of a closing or `Part of` issue is no pull-request event, so such a check never reruns for it: only this skill's own recheck reads the issue again, and only for an issue in the PR's base repository. A check meant to catch that has to run on issue edits too, for every open PR that names the issue.

devkit ships no such check.
