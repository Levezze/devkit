#!/usr/bin/env bash
# Exits 0 only when no filter can run on a tree's files as codex-launch.sh checks them out and codex-live.sh reads them.
# Arguments: <checkout> <commit>
#
# A smudge, clean or process filter is a command, and what selects one can come from the PR. The
# callers point attribute lookup at the empty tree and drop the user's and the system's files, which
# leaves $GIT_DIR/info/attributes: every worktree shares it and no flag turns it off. So this asks
# git itself, with check-attr under the same attribute sources, and fails when any path's `filter`
# is anything but `unspecified` or `unset`. A lookup that fails counts as a filter.
#
# `unset` and `unspecified` are legal driver names too, and git prints the same word for them, so a
# configuration that defines a driver of either name fails first, in any scope git reads for the
# checkout. A configuration read only for the snapshot's own git directory (a conditional include
# keyed on it) is your own setup: the launch can't see it, the liveness check does.
#
# Paths are bytes, hence LC_ALL=C.
set -o pipefail; export LC_ALL=C
git -C "$1" config --get-regexp '^filter\.(unset|unspecified)\.[^.]+$' > /dev/null 2>&1
[ $? = 1 ] && E=$(git -C "$1" hash-object -t tree /dev/null) && git -C "$1" ls-tree -r -z --name-only "$2" | GIT_ATTR_NOSYSTEM=1 git -c core.attributesFile=/dev/null --attr-source="$E" -C "$1" check-attr -z --stdin filter | tr '\n\0' '\001\n' | awk 'NR % 3 == 0 && $0 != "unspecified" && $0 != "unset" { bad = 1 } END { exit bad || NR % 3 }'
