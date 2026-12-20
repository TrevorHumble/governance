# 12-report

When the run ends, whether it shipped, parked, or stopped, write one report with `pipeline/report-template.md`.

Gather first:

- "For you": each call, anything parked over a cap, each outside issue under `## From outside`, and each ask open in the issue's notes. Drop a call or ask he said merge to; keep the rest.
- The served-model check: `npm run check:served -- <session dir>`, the folder that holds `subagents/`. A mismatch or untagged line is a pipeline defect, not an owner call: fix the spawn or tag, or note it on the issue. It stays out of the report. A `seats.json` change is the configuration lane.
