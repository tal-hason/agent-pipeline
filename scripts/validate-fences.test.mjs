// scripts/validate-fences.test.mjs
// @ai-rules:
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseFences, scanPublicSanitization } from './validate-fences.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('parseFences', () => {
  it('extracts :::step with depends_on, ::file, ::verify, :::accepted-degradation, and :::supersedes', () => {
    const md = [
      '# Plan',
      '',
      ':::supersedes{doc="old-plan"}',
      'Replaces earlier draft.',
      ':::',
      '',
      ':::step{id="step-2" depends_on="step-1" cynefin="complicated"}',
      '::file{path="src/a.ts" role="modify"}',
      '::verify{kind="unit" cmd="npm test"}',
      ':::',
      '',
      ':::accepted-degradation{finding="R5-1" stage="codereview" follow_up="ISSUE-1"}',
      'Waiver rationale.',
      ':::',
    ].join('\n');

    const res = parseFences(md);

    assert.equal(res.steps.length, 1);
    assert.equal(res.steps[0].id, 'step-2');
    assert.deepEqual(res.steps[0].dependsOn, ['step-1']);
    assert.equal(res.steps[0].cynefin, 'complicated');

    assert.equal(res.steps[0].files.length, 1);
    assert.equal(res.steps[0].files[0].path, 'src/a.ts');
    assert.equal(res.steps[0].files[0].role, 'modify');

    assert.equal(res.steps[0].verifications.length, 1);
    assert.equal(res.steps[0].verifications[0].kind, 'unit');
    assert.equal(res.steps[0].verifications[0].cmd, 'npm test');

    assert.equal(res.files.length, 1);
    assert.equal(res.files[0].path, 'src/a.ts');
    assert.equal(res.files[0].role, 'modify');

    assert.equal(res.verifications.length, 1);
    assert.equal(res.verifications[0].kind, 'unit');
    assert.equal(res.verifications[0].cmd, 'npm test');

    assert.equal(res.degradations.length, 1);
    assert.equal(res.degradations[0].finding, 'R5-1');
    assert.equal(res.degradations[0].stage, 'codereview');
    assert.equal(res.degradations[0].followUp ?? res.degradations[0].follow_up, 'ISSUE-1');

    assert.deepEqual(res.supersedes, ['old-plan']);
  });

  it('parses comma-separated depends_on and empty depends_on cleanly', () => {
    const md = [
      ':::step{id="step-1" cynefin="clear"}',
      '::file{path="src/init.ts" role="create"}',
      '::verify{kind="lint" cmd="npm run lint"}',
      ':::',
      ':::step{id="step-3" depends_on="step-1, step-2" cynefin="complex"}',
      '::file{path="src/init.test.ts" role="test"}',
      '::verify{kind="integration" cmd="node --test"}',
      ':::',
    ].join('\n');

    const res = parseFences(md);
    assert.equal(res.steps.length, 2);
    assert.deepEqual(res.steps[0].dependsOn, []);
    assert.deepEqual(res.steps[1].dependsOn, ['step-1', 'step-2']);
  });

  it('ignores fences nested inside 3+, 4+ backtick and ~~~ code blocks with CRLF', () => {
    const md = [
      '```markdown',
      ':::step{id="fake-3" depends_on="x" cynefin="clear"}',
      '::file{path="fake3.ts" role="modify"}',
      '::verify{kind="unit" cmd="echo 3"}',
      ':::',
      '```',
      '',
      '````markdown',
      '```',
      ':::step{id="fake-4" depends_on="y" cynefin="chaotic"}',
      '::file{path="fake4.ts" role="delete"}',
      '::verify{kind="e2e" cmd="echo 4"}',
      ':::',
      ':::accepted-degradation{finding="F-4" stage="pre-flight" follow_up="I-4"}',
      ':::',
      ':::supersedes{doc="fake-old"}',
      ':::',
      '```',
      '````',
      '',
      '~~~markdown',
      ':::step{id="fake-tilde" depends_on="z" cynefin="complex"}',
      '::file{path="tilde.ts" role="create"}',
      '::verify{kind="build" cmd="echo tilde"}',
      ':::',
      '~~~',
      '',
      ':::step{id="real-step" depends_on="" cynefin="clear"}',
      '::file{path="src/real.ts" role="modify"}',
      '::verify{kind="manual" cmd="check output"}',
      ':::',
    ].join('\r\n');

    const res = parseFences(md);
    assert.equal(res.steps.length, 1);
    assert.equal(res.steps[0].id, 'real-step');
    assert.equal(res.files.length, 1);
    assert.equal(res.files[0].path, 'src/real.ts');
    assert.equal(res.verifications.length, 1);
    assert.equal(res.verifications[0].kind, 'manual');
    assert.deepEqual(res.degradations, []);
    assert.deepEqual(res.supersedes, []);
  });

  it('rejects invalid cynefin, role, kind, or stage enum values', () => {
    assert.throws(() =>
      parseFences(':::step{id="s1" cynefin="invalid"}\n:::\n'),
    );
    assert.throws(() =>
      parseFences(':::step{id="s1" cynefin="clear"}\n::file{path="a.ts" role="rename"}\n:::\n'),
    );
    assert.throws(() =>
      parseFences(':::step{id="s1" cynefin="clear"}\n::verify{kind="smoke" cmd="true"}\n:::\n'),
    );
    assert.throws(() =>
      parseFences(':::accepted-degradation{finding="R1-1" stage="eop" follow_up="X-1"}\n:::\n'),
    );
  });

  it('rejects /etc/passwd, ../secret, and empty path', () => {
    assert.throws(() => parseFences(':::step{id="s1" cynefin="clear"}\n::file{path="/etc/passwd" role="modify"}\n:::\n'), /Invalid path/);
    assert.throws(() => parseFences(':::step{id="s1" cynefin="clear"}\n::file{path="../secret" role="modify"}\n:::\n'), /Invalid path traversal/);
    assert.throws(() => parseFences(':::step{id="s1" cynefin="clear"}\n::file{path="" role="modify"}\n:::\n'), /Invalid path/);
  });

  it('preserves fences after inline backticks', () => {
    const md = 'Some ```` ```npm test``` ```` text\n:::step{id="s1" cynefin="clear"}\n::file{path="a.ts" role="modify"}\n:::\n';
    const res = parseFences(md);
    assert.equal(res.steps.length, 1);
  });

  it('handles braces inside cmd', () => {
    const md = ':::step{id="s1" cynefin="clear"}\n::verify{kind="unit" cmd="node --test hooks/{a,b}.test.ts"}\n:::\n';
    const res = parseFences(md);
    assert.equal(res.verifications[0].cmd, 'node --test hooks/{a,b}.test.ts');
  });

  it('rejects malformed blocks and cycles', () => {
    assert.throws(() => parseFences(':::step{id="s1" cynefin="clear"}'), /Unclosed block/);
    assert.throws(() => parseFences(':::step{id="s1" cynefin="clear"}\n:::step{id="s2" cynefin="clear"}\n:::\n:::'), /Nested :::step not allowed/);
    assert.throws(() => parseFences(':::step{id="s1" cynefin="clear"}\n:::\n:::step{id="s1" cynefin="clear"}\n:::'), /Duplicate id/);
    assert.throws(() => parseFences(':::step{cynefin="clear"}\n:::'), /Invalid\/empty id/);
    assert.throws(() => parseFences(':::step{id="s1" cynefin="clear" attr=\'value\'}\n:::'), /Malformed attributes/);
    assert.throws(() => parseFences(':::step{id="s1" depends_on="s2" cynefin="clear"}\n:::\n:::step{id="s2" depends_on="s1" cynefin="clear"}\n:::'), /Cycle detected/);
  });
});

describe('scanPublicSanitization', () => {
  const tempDirs = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'validate-fences-'));
    tempDirs.push(dir);
    return dir;
  }

  it('returns [] when run against the agent-pipeline repo root', () => {
    const violations = scanPublicSanitization(REPO_ROOT);
    assert.deepEqual(violations, []);
  });

  it('returns [] for clean public markdown fixtures', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'clean.md'),
      '# Public Doc\n\nContact open-source maintainers on GitHub.\n',
      'utf8',
    );
    assert.deepEqual(scanPublicSanitization(dir), []);
  });

  it('catches synthetic internal URLs, corporate emails, tokens, and internal names', () => {
    const samples = [
      'alice@' + 'red' + 'hat' + '.com',
      'cnv-' + 'release-' + 'ops',
      'https://svc.' + 'run.' + 'app/mcp',
      'https://git' + 'lab.' + 'cee.' + 'red' + 'hat' + '.com/org/repo',
      'am' + 'm_deadbeef01',
      'am' + 'o_deadbeef02',
      'am' + 'r_deadbeef03',
      'ocp-' + 'clusters',
      'schedule-' + 'task',
      'cli-' + 'tools',
      'jira-' + 'atlassian-plugin',
      'bot-mr-' + 'description-protocol',
      'claude-' + 'dispatch',
      'local-build-' + 'audit',
      'cursor-' + 'memory',
    ];

    for (const [idx, sample] of samples.entries()) {
      const dir = makeTempDir();
      fs.writeFileSync(path.join(dir, `sample-${idx}.md`), `Leak: ${sample}\n`, 'utf8');
      const violations = scanPublicSanitization(dir);
      assert.ok(
        violations.length > 0,
        `expected violation for synthetic sample #${idx}`,
      );
    }
  });
});

const STAGE_SKILLS = [
  'architect-bootstrap',
  'grill-me',
  'create-plan',
  'pre-flight',
  'update-plan',
  'converge-plan',
  'execute-plan',
  'codereview',
  'open-mr',
  'eop',
];

function readStageSkill(stage) {
  return fs.readFileSync(path.join(REPO_ROOT, 'skills', stage, 'SKILL.md'), 'utf8');
}

describe('stage skill contract conformance', () => {
  for (const stage of STAGE_SKILLS) {
    it(`skills/${stage}/SKILL.md contains ## Memory & Ledger Continuity`, () => {
      const content = readStageSkill(stage);
      assert.ok(
        /^## Memory & Ledger Continuity$/m.test(content),
        `skills/${stage}/SKILL.md must contain "## Memory & Ledger Continuity"`,
      );
    });
  }

  for (const stage of ['create-plan', 'update-plan']) {
    it(`skills/${stage}/SKILL.md specifies :::step, ::file, ::verify, depends_on, and :::supersedes`, () => {
      const content = readStageSkill(stage);
      for (const marker of [':::step', '::file', '::verify', 'depends_on', ':::supersedes']) {
        assert.ok(
          content.includes(marker),
          `skills/${stage}/SKILL.md must specify ${marker}`,
        );
      }
    });
  }

  for (const stage of ['execute-plan', 'codereview']) {
    it(`skills/${stage}/SKILL.md specifies drift gate, git diff fallback, untracked exclusion, and :::accepted-degradation`, () => {
      const content = readStageSkill(stage);
      for (const marker of [
        'ORPHAN_CHANGE',
        'UNTOUCHED_TARGET',
        'git diff --name-only',
        'origin/HEAD',
        'git ls-files --others --exclude-standard',
        '.agents/',
        ':::accepted-degradation',
      ]) {
        assert.ok(
          content.includes(marker),
          `skills/${stage}/SKILL.md must specify ${marker}`,
        );
      }
      assert.ok(
        /(?<!\/)\bHEAD\b/.test(content),
        `skills/${stage}/SKILL.md must specify standalone HEAD fallback when <base> is absent`,
      );
    });
  }

  it('skills/pre-flight/SKILL.md specifies :::accepted-degradation', () => {
    const content = readStageSkill('pre-flight');
    assert.ok(
      content.includes(':::accepted-degradation'),
      'skills/pre-flight/SKILL.md must specify :::accepted-degradation',
    );
  });
});

describe('CLI behavior', () => {
  it('returns 0 for valid file', () => {
    const tmp = path.join(os.tmpdir(), 'valid.md');
    fs.writeFileSync(tmp, ':::step{id="s1" cynefin="clear"}\n:::');
    const res = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts/validate-fences.mjs'), tmp]);
    assert.equal(res.status, 0);
  });
  it('returns 1 for invalid file', () => {
    const tmp = path.join(os.tmpdir(), 'invalid.md');
    fs.writeFileSync(tmp, ':::step{id="s1" cynefin="clear"}');
    const res = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts/validate-fences.mjs'), tmp]);
    assert.equal(res.status, 1);
  });
});
