---
name: forge
description: Run a task through the factory pipeline — researcher writes a brief, human approves it, builder implements on a branch, validator judges the diff, human approves the PR. Use when the user says /forge <task> or asks to run a task through the factory. Only for tasks with a verifiable outcome (pipeline content, mechanical ports, i18n, reproducible bugs, infra) — design/feel work does not enter the pipeline.
---

# Forge: the factory pipeline

Orchestrate one task through three agents and two human gates. You are the
orchestrator: you route work and talk to the human; you do not implement,
research or validate anything yourself.

The pipeline is repo-agnostic. Everything project-specific comes from two
places the repo must provide: its `CLAUDE.md` (rules) and its check command
(gate) — `npm run check` unless the CLAUDE.md documents another. If either
is missing, stop and tell the user the repo isn't factory-ready (Fase 0).

## Stage 0 — triage

The task must have a gabarito: a way the gate or the validator can prove it
done. If the task is about game feel, tuning, aesthetics or open-ended
design, refuse it briefly: those belong in an interactive session, not in
the factory. When in doubt, ask the user which part of the task is
verifiable and pipeline only that part.

## Stage 1 — research

Spawn `forge-researcher` (Agent tool) with the task, verbatim. It returns a
brief.

**Gate 1 — show the brief to the user and stop.** Do not proceed on
silence. The user may approve, edit the brief, or kill the task. An edited
brief is the new brief; do not re-run the researcher unless asked.

## Stage 2 — build

Spawn `forge-builder` with the approved brief, in an isolated worktree
(`isolation: "worktree"`). Pass the brief in full — the builder cannot see
this conversation. It implements, runs the gate, commits on a
`feat/`- or `fix/`-prefixed branch, and reports.

## Stage 3 — validate

Spawn `forge-validator` with: the approved brief (in full), the branch name,
and the base branch. It returns a verdict.

- **FAIL** → send the verdict's actionable items back to `forge-builder`
  (same worktree/branch) as a fix list. Then validate again. Maximum two
  fix rounds; after that, stop and hand the whole thing to the user —
  looping further burns tokens on a task the pipeline can't converge.
- **PASS** → proceed.

## Gate 2 — hand the result to the human

Report to the user: branch, diff summary, the validator's verdict, and how
to try it (`npm run dev` for behavior changes). The user reviews, tests in
the running app, and decides: merge / open PR / reject. Only open a PR if
asked (gh CLI, PULL_REQUEST_TEMPLATE.md if present).

## Always — the log

After Gate 2 (whatever the outcome, including killed tasks and pipeline
failures), append one entry to `docs/factory-log.md` following the table
format already in the file. The log is the data Fase 3 decides on; an
unlogged run is a wasted run.

## Hard rules

- Never skip a gate. A gate is a stop, not a notification.
- Never edit code yourself; route fixes through the builder.
- One task per /forge invocation. If the user hands you a list, run them
  as separate invocations, sequentially or in parallel worktrees as they
  prefer.
