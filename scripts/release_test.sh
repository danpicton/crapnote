#!/usr/bin/env bash
# Tests for release.sh. Each case gets a throwaway clone and local "origin",
# with a stub `gh`, so nothing here touches the network or this repository.
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/release.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.com
unset BUMP VERSION

mkdir "$work/bin"
cat >"$work/bin/gh" <<'EOF'
#!/bin/sh
echo "${STUB_CI:-success}"
EOF
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH"

failures=0
count=0

# setup [tag...]: fresh clone whose origin holds one commit and the given tags.
setup() {
    count=$((count + 1))
    local dir="$work/case$count"
    git init -q --bare -b main "$dir/origin.git"
    git clone -q "$dir/origin.git" "$dir/clone" 2>/dev/null
    cd "$dir/clone" || exit 1
    git checkout -q -B main
    echo one >file
    git add file
    git commit -qm "first"
    git push -q origin main
    local tag
    for tag in "$@"; do
        git push -q origin "HEAD:refs/tags/$tag"
    done
}

# release <answer> [VAR=value...]: run the script, capturing output and status.
release() {
    local answer=$1
    shift
    output=$(printf '%s\n' "$answer" | env "$@" "$script" 2>&1)
    status=$?
}

pass() { echo "ok   - $1"; }
fail() {
    echo "FAIL - $1"
    printf '%s\n' "$output" | sed 's/^/       /'
    failures=$((failures + 1))
}

# published <tag>: the tag is on origin and points at the released commit.
published() {
    [[ $(git --git-dir=../origin.git rev-parse --quiet --verify "refs/tags/$1^{commit}") == $(git rev-parse HEAD) ]]
}

# expect_release <name> <tag>: must publish the tag and its cli/ twin.
expect_release() {
    if [[ $status -eq 0 ]] && published "$2" && published "cli/$2"; then pass "$1"; else fail "$1"; fi
}

# expect_refusal <name> <message>: must fail, explain why, and publish nothing.
expect_refusal() {
    local tags
    tags=$(git ls-remote --tags origin)
    if [[ $status -ne 0 && $output == *"$2"* && $tags == "$tags_before" ]]; then
        pass "$1"
    else
        fail "$1"
    fi
}

refuse() {
    local name=$1 message=$2
    shift 2
    tags_before=$(git ls-remote --tags origin)
    release "$@"
    expect_refusal "$name" "$message"
}

setup v1.2.3
release y BUMP=patch
expect_release "patch bump" v1.2.4

setup v1.2.3
release y BUMP=minor
expect_release "minor bump resets patch" v1.3.0

setup v1.2.3
release y BUMP=major
expect_release "major bump resets minor and patch" v2.0.0

setup v1.9.0 v1.10.0 cli/v7.0.0 v9.0.0-rc1
release y BUMP=patch
expect_release "latest is numeric and ignores other tag formats" v1.10.1

setup
release y BUMP=minor
expect_release "first release starts from 0.0.0" v0.1.0

setup v1.2.3
release y VERSION=1.5.0
expect_release "explicit version" v1.5.0

setup v1.2.3
release y VERSION=v1.5.0
expect_release "explicit version with v prefix" v1.5.0

setup v1.2.3
refuse "neither BUMP nor VERSION" "Usage" y
refuse "both BUMP and VERSION" "Usage" y BUMP=patch VERSION=2.0.0
refuse "unknown bump" "Usage" y BUMP=huge
refuse "malformed version" "1.2.3" y VERSION=1.5
refuse "leading zero" "1.2.3" y VERSION=1.05.0
refuse "existing version" "newer than" y VERSION=1.2.3
refuse "older version" "newer than" y VERSION=1.1.0
refuse "declined prompt" "Aborted" n BUMP=patch
refuse "failed CI" "CI" y BUMP=patch STUB_CI=failure
refuse "CI not run" "CI" y BUMP=patch STUB_CI=none

setup v1.2.3 cli/v1.2.4
refuse "CLI tag already on origin" "cli/v1.2.4 already exists" y BUMP=patch

setup v1.2.3
git tag cli/v1.2.4
refuse "CLI tag exists only locally" "cli/v1.2.4 exists locally" y BUMP=patch

setup v1.2.3
printf '#!/bin/sh\ncase $1 in refs/tags/cli/*) exit 1 ;; esac\n' >../origin.git/hooks/update
chmod +x ../origin.git/hooks/update
refuse "origin rejects the CLI tag, so neither is published" "push failed" y BUMP=patch

setup v1.2.3
echo two >file
refuse "uncommitted changes" "uncommitted" y BUMP=patch
git commit -qam "second"
refuse "unpushed commit" "origin/main" y BUMP=patch

echo
if [[ $failures -gt 0 ]]; then
    echo "$failures failed"
    exit 1
fi
echo "all passed"
