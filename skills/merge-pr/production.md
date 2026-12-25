# Mode B — promote `main` to `production`

`merge-pr --production` comes here after step 11. Never before Mode A's deploy and smoke or e2e were green on this code. A project with another convention (a release tag, a branch named `release`) says so in its `CLAUDE.md`: follow that.

12. **Ask for the production go.** "merge `main` → `production`? This is a live production promotion." Only an explicit, lowercase `yes` counts, not "y", "ok", "go" or "sure", and not an earlier authorization. Anything else → stop here, stay on `main`, and go to step 20.

13. **Forward-merge.** Never by PR. First settle which commit is promoted. `VERIFIED` is step 6's merge commit, the one steps 9 and 10 deployed and tested:

    ```bash
    set -euo pipefail
    VERIFIED=<merge SHA from step 6>
    git fetch origin
    CANDIDATE=$(git rev-parse origin/main); echo "candidate: $CANDIDATE"
    [ "$CANDIDATE" = "$VERIFIED" ] || git log --stat --oneline "$VERIFIED..$CANDIDATE"
    ```

    Step 7's refresh is too old to rely on here: `main` moves during the deploy wait, often because your own merge set off release automation. When the two differ, read the commits in between:
    - **Only release automation** (changelog, manifest, version bump; no code, no migration) → promote `CANDIDATE`.
    - **Anything else** → STOP: that code never went through steps 9 and 10. Run steps 8 to 10 for `CANDIDATE`, or ask the user.

    Then build the promotion on a detached HEAD, so a refused one leaves local `production` untouched:

    ```bash
    set -euo pipefail
    CANDIDATE=<the commit settled above>
    git checkout --detach origin/production
    echo "promoted range: $(git rev-parse HEAD)..$CANDIDATE"
    git merge --no-ff "$CANDIDATE" -m "Merge main into production"
    [ "$(git rev-parse HEAD^{tree})" = "$(git rev-parse "$CANDIDATE^{tree}")" ] \
      || { echo "ABORT: promoted tree != main tree at $CANDIDATE"; git checkout main; exit 1; }
    git push origin HEAD:production
    git checkout main
    ```

    `ABORT` means `production` holds something `main` lacks, such as a hotfix: bring it to `main` first. Never force the push. Steps 15 and 16 look for migrations and seeds in the whole promoted range it printed, not only in this PR.

14. **Wait for the production deploy**, as in step 9, for the production trigger or environment.

15. **Apply production migrations, if any**, with the project's own command. It must ask for confirmation, by prompt or by a variable such as `PROD_CONFIRM=yes`; set that variable yourself only when the user authorized unattended production migrations in this conversation. A missing or incomplete credentials file → tell the user and never fill it in: its source is the production secret manager.

    **A destructive one** (drops, renames, a type change existing data can fail, NOT NULL on a filled column): "This migration is destructive. Confirm you've coordinated a deploy window and have a recent backup. Type 'destructive ok' to proceed." A plain `yes` isn't enough.

16. **Apply production seeds, if any**, under step 15's rules.

17. **Run e2e against production**, when the harness can. Only this catches wiring that exists in production alone: real tokens, webhooks, environment. Don't skip it for taking long. Red → the promotion is already live: tell the user at once with the failures, and don't revert on your own.

18. **Smoke production.** The health endpoint returns 200 and says it is production, and one protected endpoint answers 401, not 500.

19. **Return to the default branch**: `git checkout main`. Never stay on `production`, or the next commit lands there. Then run step 7's `root-refresh.sh` again, since `main` may have moved.

20. **Final report.** The merge commits on `main` and `production`, both deploys, migrations applied, e2e and smoke results. Then, as in step 11, the PR's Assumptions & Deviations, the plan's open questions, and step 11's follow-ups line: the issue and, when this session is the fixer, its `fixer-brief.md` path. When step 11 printed `plan: complete`, start the close-out now ([`plan-close.md`](plan-close.md)). A declined or aborted promotion still starts the close-out: the merge to `main` completed the plan.
