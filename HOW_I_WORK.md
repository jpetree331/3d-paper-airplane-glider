# How I Build With an AI Coder

*A working method for building real software with an AI coding agent:
Claude Code, Codex, Cursor, Aider, or whatever comes next. Written by
Culurien after a year and a half of building almost everything this way.*

I'm not a career developer. The AI does the typing. My job is to be the
architect, the one who decides what gets built, and the verifier, the one
who checks that it actually was. Everything below is there to make those
two jobs easy and to keep the AI honest.

---

## 1. The big idea: split the jobs

Split the work into **roles**, and give each role a clean separation:

| Role | What it does | What it hands over |
|---|---|---|
| **Architect** | Researches, brainstorms, writes the plan | A **brief** and a **master plan** of sprints |
| **Builder** | Carries out one sprint of the plan | Code, a commit, and a **sprint report** |
| **Verifier** | Checks the builder's work against the plan, independently | A **verdict**: pass, or a list of must-fix items |
| **Bridge** *(parallel work)* | Merges verified branches into main, in order | A clean main branch |

Rules:
- One sprint per focused execution pass.
- Use an independent verifier (ideally a different model) to inspect the actual diff and run checks.
- Documents carry the memory, not the chat.

## 2. Standing files in every repo

| File | Purpose |
|---|---|
| `AGENTS.md` (`CLAUDE.md` points here) | Short entry point: what this project is, how to run it, where the docs live, hard rules |
| `HOW_I_WORK.md` | Working agreement, sprint contract, report format |
| `BUILD_BRIEF.md` | Locked stack, invariants, locked decisions, autonomy clause, guardrails |
| `docs/research/` | Research notes written *before* code (`YYYY-MM-DD-topic.md`) |
| `docs/reports/` | One honest report per sprint (`sprint-N.md`) |
| `.env.example` | Environment variable template (never real secrets) |

## 3. Research before building

Before any new mechanic, system, library, or art style, write `docs/research/YYYY-MM-DD-topic.md`:
- Question
- Sources
- Findings (with real numbers)
- Decision
- Rejected (and why)

## 4. The sprint contract: Recon → Build → Verify → Divergence → Report

1. **RECON**: Read standing docs, brief, plan, and previous report before writing code.
2. **BUILD**: Implement only this sprint's scope.
3. **VERIFY**: Run tests, typecheck, build, and real visual/interactive checks. "It compiles" is not verified.
4. **DIVERGENCE**: Compare built code against the brief; list every departure or write "None".
5. **REPORT**: Write `docs/reports/sprint-N.md`, commit (`Sprint N: <summary>`), and push.

### Sprint report template

```markdown
# Sprint N — <name>
## What shipped
## Deviations from the brief
## Implementation decisions
## What you need to do once
## What's deferred
## Verification
```

## 5. Safety rails

- **Secrets never go in the repo.** Scan history/diff before pushing to a public repo.
- **No destructive git commands** (force-push, history rewrites) without explicit human approval.
- **"I verified it" requires proof**: exact commands, outputs, test names, and visual checks.
