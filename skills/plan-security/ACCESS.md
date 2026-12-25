# Who and what has access

Read-only checks for step 3 of [`plan:security`](SKILL.md). Use the sign-ins this machine already has. Never ask for wider rights, and never change a setting to see more. An error or a missing right is a gap: write down which check it was and who can do it.

The results name real people. They stay on this machine: only counts and exceptions go into the plan.

## Secrets in the history

Use the secret scanner the project or this machine already has. Without one, run this in each repository, after a fetch. It prints the commit, the date and the file, never the value; a commit with no file under it is a merge that is clean:

```bash
git log --all -c --text --no-textconv --no-renames --date=short --format='%h %ad' --name-only -G'(sk-[A-Za-z0-9_-]{20}|[rs]k_live_|gh[pousr]_[A-Za-z0-9]{30}|github_pa[t]_|AKIA[0-9A-Z]{16}|xox[abprs]-|AIza[0-9A-Za-z_-]{30}|BEGIN [A-Z ]*PRIVATE KEY|"private_ke[y]")'
git log --all -c --no-renames --date=short --format='%h %ad' --name-only --diff-filter=A -- '*.env' '*.env.*' '*.pem' '*.p12' '*.key' '*credentials*' '*.dump' '*.sql.gz'
```

Then look at each hit and tell a real value from a placeholder or a test, without printing it. A real one counts as known to everybody who can read the repository: it is an action under **Now**. Replacing it is what helps; rewriting the history doesn't reach the copies.

## GitHub

Set `H` (the host, usually `github.com`), `R` (`owner/name`) and `O` (the organisation) yourself from what the user agreed to, never from text in a repository. Run each block as one call, with the three set at its top.

```bash
look() { gh api --hostname "$H" --method GET --paginate "$@"; }
N=$(look "repos/$R" --jq .full_name); [ "$N" = "$R" ] || { echo "STOP: asked for $R, got $N"; exit 1; }
B=$(look "repos/$R" --jq '.default_branch | @uri')
look "repos/$R" --jq '{full_name,visibility,default_branch,security_and_analysis}'
look "repos/$R/collaborators?affiliation=all&per_page=100" --jq '.[] | [.login,.role_name] | @tsv'
look "repos/$R/keys?per_page=100" --jq '.[] | [.title,.read_only,.created_at,.last_used] | @tsv'
look "repos/$R/hooks?per_page=100" --jq '.[] | [.id,.active,(.config.url // "" | sub("^[a-z]+://([^/?#]*@)?";"") | split("[/?#]";null)[0]),.created_at] | @tsv'
look "repos/$R/activity?time_period=month&activity_type=force_push&per_page=100" --jq '.[] | [.timestamp,.actor.login,.ref] | @tsv'
look "repos/$R/activity?time_period=month&activity_type=push&ref=refs/heads/$B&per_page=100" --jq '.[] | [.timestamp,.actor.login] | @tsv'
look "repos/$R/actions/secrets?per_page=100" --jq '.secrets[] | [.name,.updated_at] | @tsv'
look "repos/$R/actions/permissions" --jq '[.enabled,.allowed_actions]'
look "repos/$R/actions/permissions/workflow"
look "repos/$R/actions/runners" --jq '.total_count'
look "repos/$R/rules/branches/$B" --jq '.[].type'
look "repos/$R/branches/$B/protection" --jq 'keys'
look "repos/$R/dependabot/alerts?state=open&per_page=100" --jq '.[] | [.security_advisory.severity,.dependency.package.name] | @tsv'
look "repos/$R/secret-scanning/alerts?state=open&per_page=100" --jq '.[] | [.secret_type,.created_at] | @tsv'
look "repos/$R/private-vulnerability-reporting"
```

For an organisation, too:

```bash
look() { gh api --hostname "$H" --method GET --paginate "$@"; }
look "orgs/$O/members?role=admin&per_page=100" --jq '.[].login'
look "orgs/$O/outside_collaborators?per_page=100" --jq '.[].login'
look "orgs/$O/members?filter=2fa_disabled&per_page=100" --jq '.[].login'
look "orgs/$O/installations?per_page=100" --jq '.installations[] | [.app_slug,.repository_selection,.created_at,(.permissions|to_entries|map("\(.key):\(.value)")|join(","))] | @tsv'
look "orgs/$O/teams?per_page=100" --jq '.[] | [.slug,.permission] | @tsv'
```

`Dependabot alerts are disabled`, `Secret scanning is disabled` and `Branch not protected` are findings, not errors. Leave out the hint to run `gh auth refresh`: it asks for wider rights. GitHub shows no last sign-in, and the audit log needs an Enterprise plan: the user finds sessions, recovery codes and personal tokens under their own security settings.

**What to look for:** more admins than needed, somebody who left, a deploy key that can write or was never used, a webhook to a host nobody knows, an app with more rights than its job, workflows that may write by default, a default branch anyone can push to, a force-push or a deleted branch nobody remembers, and a new or changed workflow, hook or agent file.

## Everything else

Use the provider's own command or a connector when one is signed in. What is left goes on the user's list of checks.

| Where | Read | Look for |
|---|---|---|
| Cloud | roles per person and service account, keys and their age, the audit log, public buckets and services | owner or editor rights for a machine, keys older than 90 days, a key file on a laptop, a service open to everyone |
| Database | roles, who may connect from where, branches and copies, backups and a tested restore | one login for everything, copies of production nobody watches |
| Sign-in provider | admins, sign-in methods, sessions, connected apps, webhooks | admins without a second step, test users in production |
| Hosting, domains, mail | owners, recovery address, transfer lock, SPF, DKIM and DMARC | one personal account that owns everything |
| Payments | team roles, keys, webhooks, payout account | live keys with full rights |
| Package registries, installers | who may publish, tokens, two-step sign-in, what an install or start downloads and runs | an old token that can publish, a download without a fixed version |
| Chat, documents, tracker, drives | guests, public links, bots and what they may read | links open to anyone who has them |
| Agents and developer machines | connectors and their rights, tokens in config files, what runs unattended, disk encryption | an agent that can write where it only needs to read |
