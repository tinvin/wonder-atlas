#!/usr/bin/env bash
# Has a commit been deployed yet? Deploys are batched: agents commit to main, and one content build
# (started every 30 minutes by the intake job, or by `npm run deploy`) publishes everything since the last.
#   bash scripts/ci-status.sh [<sha>]    default: your last commit on origin/main
# Exit status: 0 live, 2 waiting for or inside a deploy, 1 the latest deploy failed, 3 cannot tell.
set -euo pipefail
ref=${1:-origin/main}
git fetch -q origin main 2>/dev/null || true
sha=$(git rev-parse "$ref")
repo=$(gh api repos/{owner}/{repo} --jq .full_name 2>/dev/null || echo tinvin/wonder-atlas)
live=$(curl -fsS --retry 2 "https://dj-wonder-atlas.vinm286.chatgpt.site/api/atlas-release" | jq -r '.source // empty' || true)
if [ -z "$live" ]; then echo "RESULT: cannot read the live release."; exit 3; fi
if git merge-base --is-ancestor "$sha" "$live" 2>/dev/null; then
  echo "RESULT: success. ${sha::7} is in the live release ${live::7}."; exit 0
fi
runs=$(gh api "repos/$repo/actions/workflows/atlas-content.yml/runs?event=workflow_dispatch&per_page=5" \
  --jq '[.workflow_runs[] | [.id, .status, (.conclusion // "-"), .head_sha, .html_url] | @tsv] | .[]' 2>/dev/null || true)
if [ -n "$runs" ]; then
  read -r id status conclusion head url <<< "$(head -1 <<< "$runs")"
  echo "Latest deploy: ${head::7} $status / $conclusion  $url"
  if [ "$status" != completed ]; then echo "RESULT: deploying. Run this again in a few minutes."; exit 2; fi
  if [ "$conclusion" = failure ] && git merge-base --is-ancestor "$sha" "$head" 2>/dev/null; then
    jobs=$(gh api "repos/$repo/actions/runs/$id/jobs?per_page=50" --jq '[.jobs[] | select(.conclusion == "failure") | .name] | join(", ")')
    echo "RESULT: the deploy that included ${sha::7} failed in ${jobs:-an unknown job}: $url. Report it; fix the cause on main, then run npm run deploy."
    exit 1
  fi
fi
echo "RESULT: waiting. ${sha::7} deploys in the next batch (every 30 minutes), or now with: npm run deploy"
exit 2
