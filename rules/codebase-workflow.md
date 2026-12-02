---
trigger: always_on
alwaysApply: true
description: "Codebase conventions, implementation principles, context-gathering workflow, and commit practices."
---

# Codebase & Workflow Conventions

## Implementation Principles

- Node.js ESM modules (`import ... from ...`), not CommonJS
- Every file modular, ≤100 lines where practical
- Each file has the relative file path at the top as a comment
- Debug logs detailed and opt-in (`DEBUG` env)
- No duplication of URL/project resolution logic
- TypeScript strict mode with proper error handling
- Incremental update patterns for performance optimization

## Context Gathering

**Always ask for**:
- Latest copy of any file being reviewed, patched, or discussed
- Which file(s) are "source of truth" if multiple exist
- Related config/env values or logs if troubleshooting
- Recent pipeline/MR logs if debugging live runs
- All related module entrypoints if a broader refactor is needed

**When fixing or reviewing**: ask for current vs. expected versions, actual logs, and env context.

## Workflow

- Confirm which files are to be updated before patching
- Provide full, copy-paste ready content
- Use consistent function signatures and import/export style
- Justify architectural changes briefly for future maintainers
- After each file change, propose a short, meaningful commit message; when an agent creates a commit, include the `Generated-by: AI` trailer in the footer (see `ai-attribution`)
- Build and test TypeScript compilation before committing

## Efficiency & Context Hygiene

- **Anti-Duplication (Ponytail)**: Probe and grep existing code before writing new utilities or types. Never reimplement what exists.
- **Input Token Compression (Caveman/Headroom)**: Supply Context Packages by Reference (paths, diff ranges); enforce telegraphic, zero-filler communication for workers.
- **Terminal Compression (RTK)**: Suppress noisy CLI outputs via `-q`, `head`, `tail`, `grep`, or `jq`. Never dump runaway stdout/stderr into context.
- **Clean Branching & Rollback (PI)**: Work in small verifiable batches. When an approach stalls, roll back or launch a fresh subagent rather than dragging toxic retry context.
