# Factory log

One row per /forge run, appended by the orchestrator after Gate 2. This is
the dataset Fase 3 (expand or kill the factory) decides on. Kill criterion
agreed in the plan: output rewritten by hand in ≥3 of 5 pilot tasks.

| date | task | outcome | fix rounds | validator caught | human time | notes |
|---|---|---|---|---|---|---|

Legend:
- **outcome:** merged clean · merged with manual rework · rejected · pipeline failed · killed at gate 1
- **fix rounds:** validator→builder loops (0–2)
- **validator caught:** real problem the human would have missed? what?
- **human time:** minutes spent on gates + review, honest estimate
