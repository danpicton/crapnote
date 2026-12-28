#!/usr/bin/env bash
# Tag the current commit as vX.Y.Z, which makes CI publish the image
# (push-ghcr.yml), and as cli/vX.Y.Z, which `go install` needs because the CLI
# is a Go module in a subfolder.
#
# Usage: BUMP=major|minor|patch release.sh
#        VERSION=X.Y.Z          release.sh
#
# Tag pushes don't run the test suite, so this refuses to release anything but
# the tip of origin/main with a green CI run.
set -euo pipefail

bump=${BUMP:-}
version=${VERSION:-}
version=${version#v}

die() {
    echo "ERROR: $*" >&2
    exit 1
}

usage() {
    echo "Usage: make release BUMP=major|minor|patch" >&2
    echo "       make release VERSION=X.Y.Z" >&2
    exit 1
}

# Same format push-ghcr.yml enforces.
number='(0|[1-9][0-9]*)'
semver="^$number\.$number\.$number\$"

if [[ -n $bump && -n $version ]] || [[ -z $bump && -z $version ]]; then usage; fi
case $bump in "" | major | minor | patch) ;; *) usage ;; esac
if [[ -n $version && ! $version =~ $semver ]]; then
    die "VERSION must look like 1.2.3, got: $version"
fi

if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
    die "there are uncommitted changes, which the release would not include"
fi
git fetch --quiet origin main
commit=$(git rev-parse HEAD)
if [[ $commit != "$(git rev-parse FETCH_HEAD)" ]]; then
    die "HEAD is not the tip of origin/main; check out main and pull first"
fi

# Read tags from origin, not the local clone, which may be behind.
remote_tags=$(git ls-remote --tags --refs origin)
latest=$(sed -n 's|.*[[:space:]]refs/tags/v||p' <<<"$remote_tags" |
    { grep -E "$semver" || true; } | sort -V | tail -n 1)
latest=${latest:-0.0.0}

IFS=. read -r major minor patch <<<"$latest"
case $bump in
major) version=$((major + 1)).0.0 ;;
minor) version=$major.$((minor + 1)).0 ;;
patch) version=$major.$minor.$((patch + 1)) ;;
esac

# Every release moves the image's `latest` tag, so never go backwards.
if [[ $version == "$latest" || $(printf '%s\n' "$latest" "$version" | sort -V | tail -n 1) != "$version" ]]; then
    die "$version must be newer than the latest release, $latest"
fi

tag=v$version
cli_tag=cli/$tag
if grep -q "[[:space:]]refs/tags/$cli_tag\$" <<<"$remote_tags"; then
    die "tag $cli_tag already exists on origin, without a matching $tag"
fi
for name in "$tag" "$cli_tag"; do
    if git rev-parse --quiet --verify "refs/tags/$name" >/dev/null; then
        die "tag $name exists locally but not on origin; push or delete it first"
    fi
done

ci=$(gh run list --workflow ci.yml --branch main --commit "$commit" --limit 1 \
    --json status,conclusion --jq '.[0] | if (.conclusion // "") != "" then .conclusion else .status // "not run" end') ||
    die "could not check CI status with gh"
if [[ $ci != success ]]; then
    die "CI has not passed for ${commit:0:7} (${ci:-not run})"
fi

echo "Latest release: v$latest"
echo "New release:    $tag and $cli_tag"
echo "Commit:         $(git log -1 --format='%h %s')"
read -r -p "Tag and push $tag? This publishes the image. [y/N] " answer || answer=
[[ $answer == [yY] ]] || die "Aborted, nothing was tagged"

git tag -a "$tag" -m "$tag"
git tag -a "$cli_tag" -m "$cli_tag"
# Atomic: origin takes both tags or neither.
git push --atomic origin "refs/tags/$tag" "refs/tags/$cli_tag" ||
    die "push failed; the tags exist locally. Retry with: git push --atomic origin refs/tags/$tag refs/tags/$cli_tag"
echo "Pushed $tag and $cli_tag. Follow the build with: gh run list --workflow push-ghcr.yml"
