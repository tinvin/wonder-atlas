#!/usr/bin/env bash
# Billed GitHub Actions minutes per workflow, event and job over recent runs, to compare CI cost
# before and after a workflow change. GitHub bills each job rounded up to a whole minute.
#   bash scripts/ci-minutes.sh             runs created in the last 3 days
#   bash scripts/ci-minutes.sh 7           the last 7 days
# Reads up to 500 runs and one jobs listing per run (a few hundred REST calls).
set -euo pipefail
days=${1:-3}
repo=$(gh api repos/{owner}/{repo} --jq .full_name 2>/dev/null || echo tinvin/wonder-atlas)
since=$(date -u -d "$days days ago" +%Y-%m-%dT%H:%M:%SZ)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
for page in 1 2 3 4 5; do
  gh api "repos/$repo/actions/runs?per_page=100&page=$page&created=>=$since" \
    --jq '.workflow_runs[] | [.id, .event, .name] | @tsv' > "$tmp/page"
  cat "$tmp/page" >> "$tmp/runs"
  [ "$(wc -l < "$tmp/page")" -eq 100 ] || break
done
touch "$tmp/runs"
while IFS=$'\t' read -r id event name; do
  gh api "repos/$repo/actions/runs/$id/jobs?per_page=100&filter=all" --jq '
    .jobs[] | select(.started_at and .completed_at and .conclusion != "skipped") |
    ((.completed_at | fromdateiso8601) - (.started_at | fromdateiso8601)) as $s | select($s > 0) |
    [.name, (.conclusion // "-"), (($s / 60) | ceil), $s] | @tsv' 2>/dev/null |
    sed "s|^|$name\t$event\t|" || true
done < "$tmp/runs" > "$tmp/jobs"
echo "Since $since: $(wc -l < "$tmp/runs") runs"
printf '%7s %5s %7s  %s\n' billed jobs avg-min 'workflow / event / job / conclusion'
# Keep only well-formed job rows (an error body from the API is skipped).
awk -F'\t' 'NF == 6 && $5 ~ /^[0-9]+$/' "$tmp/jobs" | awk -F'\t' '{k=$1" / "$2" / "$3" / "$4; b[k]+=$5; n[k]++; s[k]+=$6; t+=$5}
  END {for (k in b) printf "%7d %5d %7.1f  %s\n", b[k], n[k], s[k]/n[k]/60, k; print t > "/dev/stderr"}' 2> "$tmp/total" |
  sort -rn
echo "$(cat "$tmp/total") total billed minutes"
