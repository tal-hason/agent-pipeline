# Fence Contract Reference

Deterministic Markdown directives for pipeline plans, execution verification, waivers, and lineage. Used by planning, execution, and review stages alongside `scripts/validate-fences.mjs`.

**Pipeline contract:** `skills/agent-pipeline/SKILL.md` · **Validator:** `scripts/validate-fences.mjs`

---

## Directive Grammar

### 1. Step block (`:::step`)

Declares an ordered work unit with optional DAG dependencies and Cynefin classification. Encloses `::file` and `::verify` directives and closes with `:::`.

```markdown
:::step{id="step-2" depends_on="step-1" cynefin="complicated"}
::file{path="src/module.ts" role="modify"}
::file{path="src/module.test.ts" role="test"}
::verify{kind="unit" cmd="node --test src/module.test.ts"}
:::
```

- `id`: unique step identifier within the plan.
- `depends_on`: optional comma-separated list of prerequisite step IDs (must form an acyclic DAG). Omit or leave empty (`""`) for root steps.
- `cynefin`: `clear | complicated | complex | chaotic`.

### 2. File target (`::file`)

Declares a single file touched or verified by a step.

```markdown
::file{path="src/module.ts" role="modify"}
```

- `path`: repo-relative POSIX path (no leading `/`, no `..` traversal).
- `role`: `modify | create | delete | test`.

### 3. Verification command (`::verify`)

Declares a concrete verification command or manual check for a step.

```markdown
::verify{kind="lint" cmd="npm run lint"}
```

- `kind`: `unit | integration | e2e | lint | build | manual`.
- `cmd`: executable verification command (or concise manual check description when `kind="manual"`).

### 4. Accepted degradation waiver (`:::accepted-degradation`)

Records an explicit waiver or deferred follow-up across gate stages. Closes with `:::`.

```markdown
:::accepted-degradation{finding="R5-1" stage="codereview" follow_up="ISSUE-42"}
Rationale and compensating control for accepting this finding.
:::
```

- `finding`: finding identifier or gate code.
- `stage`: `pre-flight | execute-plan | codereview`.
- `follow_up`: issue/ticket reference or `"none"`.

### 5. Supersedes lineage (`:::supersedes`)

Declares that the current plan or brief replaces an earlier artifact. Closes with `:::`.

```markdown
:::supersedes{doc="prior-plan-id-or-slug"}
Reason this artifact replaces the prior document.
:::
```

- `doc`: canonical `docId` (when known) or prior document slug.

---

## Allowed Attribute Enums

| Directive | Attribute | Allowed values |
| :--- | :--- | :--- |
| `:::step` | `cynefin` | `clear \| complicated \| complex \| chaotic` |
| `::file` | `role` | `modify \| create \| delete \| test` |
| `::verify` | `kind` | `unit \| integration \| e2e \| lint \| build \| manual` |
| `:::accepted-degradation` | `stage` | `pre-flight \| execute-plan \| codereview` |

Invalid enum values MUST fail validation in `parseFences`.

---

## Code-Block & Line-Ending Rule

- Normalize `\r\n` line endings to `\n` before scanning directives.
- Fences inside fenced code blocks (3+ backticks ```` ``` ```` or `~~~` tildes) are **ignored** as illustrative examples.
- Track the opening fence character (`` ` `` or `~`) and character count (`>= 3`) so shorter nested code fences inside longer blocks (for example, ```` ``` ```` inside ````` ```` `````) do not prematurely close the outer code block.

---

## Scope Drift Rules

At execution reconciliation (`/execute-plan`) and code review (`/codereview`), compare declared `::file` targets against the workspace diff (`git diff --name-only <base>` union `git ls-files --others --exclude-standard`), excluding pipeline state artifacts under `.agents/plans/` and `.agents/digests/` (`.agents/{plans,digests}/`):

| Drift Code | Condition | Action |
| :--- | :--- | :--- |
| `ORPHAN_CHANGE` | Changed or untracked file outside `.agents/{plans,digests}/` is not declared in any `::file` directive. | Flag for user decision, plan amendment (`/update-plan`), or explicit `:::accepted-degradation` waiver. |
| `UNTOUCHED_TARGET` | Declared `::file` with `role="modify"`, `role="create"`, or `role="delete"` has no corresponding workspace change. | Verify whether step was skipped or incomplete before passing gate. |

---

## Memory & Ledger Continuity (Capability-Fenced)

Pipeline stages integrate with optional semantic memory (`memory_*` MCP tools) without creating a hard runtime dependency:

- **When `memory_*` MCP tools are available:** Run `memory_search` / `memory_neighbors` at stage start to retrieve prior plans, reviews, and architectural decisions. Rely on hook auto-sync for `.agents/` artifacts written to disk, and reserve `memory_store` for non-file synthesis.
- **When `memory_*` MCP tools are absent:** Operate cleanly on `.agents/plans/`, `.agents/digests/`, and `AGENTS.md` on disk with zero errors or fallback warnings.
