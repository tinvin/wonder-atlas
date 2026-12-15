# Narration pronunciation

Use the live, restricted R2 record `publisher-pronunciation` for speech-only overrides. Keep the entries, reviewed names, source transcripts and audition clips in private storage. The app displays the original spelling.

## Audit

1. Set up the content credential as described in the [agent guide](../AGENT-BRIEF.md#connect). Install the production narrator with `bash scripts/setup-narration.sh` and install `wordfreq` into its Python environment.
2. Run `npm run pronunciation:audit -- --output /private/pronunciation-audits --reviewed /private/reviewed-words.json`. The optional reviewed file is a JSON array of words that already sound correct. For reuse across sessions, store the array under `data.words` in the restricted `publisher-pronunciation-review` record. The audit reads that record by default. The audit collects live feature, legacy and story lines and matches live cards to archived authoring sources and successful publishing jobs. It writes a report keyed by the spoken text, dictionary revision and reviewed list. Repeating it with the same inputs reuses that report.
3. Review flagged terms in context. Prefer official spoken sources when available. Common homographs and ambiguous short names can affect unrelated lines through case-insensitive matching. Record decisions and source references privately. Look at the missing-source count before treating the audit as complete.

## Approve and publish

1. Read `publisher-pronunciation` and retain its current revision hash. Each entry under `data.entries` contains the canonical spelling, Kokoro-compatible phonemes and a boolean indicating whether the entry can be used. Add proposed entries to a private dictionary copy with the boolean set to false.
2. Set `ATLAS_PRONUNCIATION_FILE` to that copy and run `npm run pronunciation:audition -- --output /private/auditions --name NAME`. Compare the baseline and candidate in isolation and in a sentence. Set the boolean to true for the entries that pass. Write the record with its previous revision as the write precondition.
3. Run `npm run pronunciation:refresh -- --from PREVIOUS_REVISION` to review the affected card IDs and unmatched scripts. Recover missing scripts from the original packs and archive them through the content API. Run the same command with `--apply` to record and publish the affected cards in batches. The command checks the live dictionary before publishing, protects concurrent card edits, and can be rerun after a partial failure.
4. Watch the returned job with `npm run queue -- watch JOB_ID` for feature, title, legacy and story recordings. Dispatch can fall back to the existing publisher. If necessary, use **Run workflow** on the content publisher with the returned job ID. One publisher job may finish before the workflow processes all batches. Review the workflow's narration step and use `npm run narration:check` for feature coverage.
5. Verify affected recordings against the current release using authenticated content preview. Check a title and body clip for a representative card and compare refreshed story audio and cue timings with the approved pacing. The publisher may skip a story that falls outside its pacing bounds. Review the actual runtime and adjust tempo if needed before publishing that story.

Keep the previous dictionary revision in the maintenance record until the refresh is verified. The commands can be run on demand after a content batch or a pronunciation report.

For removed overrides, explicitly check legacy tracks and stories that now use plain text. The existing publisher only refreshes their clips when the current speech plan still uses an override.
