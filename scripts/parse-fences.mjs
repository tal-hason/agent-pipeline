// scripts/parse-fences.mjs
// @ai-rules:
import path from 'node:path';
const ALLOWED_CYNEFIN = new Set(['clear', 'complicated', 'complex', 'chaotic']), ALLOWED_ROLE = new Set(['modify', 'create', 'delete', 'test']);
const ALLOWED_KIND = new Set(['unit', 'integration', 'e2e', 'lint', 'build', 'manual']), ALLOWED_STAGE = new Set(['pre-flight', 'execute-plan', 'codereview']);
function parseAttrs(raw) {
  const attrs = {};
  const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let m;
  while ((m = attrRe.exec(raw)) !== null) attrs[m[1]] = m[2];
  if (raw.replace(attrRe, '').trim() !== '') throw new Error('Malformed attributes');
  return attrs;
}
function stripCodeBlocks(markdown) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let fChar = '', fLen = 0;
  for (const line of lines) {
    if (!fChar) {
      const m = line.match(/^[ \t]*(`{3,}|~{3,})/);
      if (m && !(m[1][0] === '`' && line.slice(m[0].length).includes('`'))) {
        fChar = m[1][0]; fLen = m[1].length;
      } else out.push(line);
    } else {
      const m = line.match(/^[ \t]*(`{3,}|~{3,})[ \t]*$/);
      if (m && m[1][0] === fChar && m[1].length >= fLen) { fChar = ''; fLen = 0; }
    }
  }
  return out;
}
export function parseFences(markdown) {
  const lines = stripCodeBlocks(markdown);
  const steps = [], files = [], verifications = [], degradations = [], supersedes = [];
  const blockStack = [], declaredIds = new Set();
  let currentStep = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const dirMatch = trimmed.match(/^[ \t]*::(:?)([A-Za-z_-]+)(?:\{((?:[^"}]|"[^"]*")*)\})?$/);
    if (!dirMatch && /^[ \t]*::(:?)[A-Za-z]/.test(trimmed)) throw new Error('Unrecognized ::');
    if (trimmed === ':::') {
      if (blockStack.length === 0) throw new Error('Stray :::');
      if (blockStack.pop() === 'step') currentStep = null;
      continue;
    }
    if (!dirMatch) continue;
    const [, isTriple, name, rawAttrs = ''] = dirMatch;
    const attrs = parseAttrs(rawAttrs);
    if (isTriple && name === 'step') {
      if (currentStep) throw new Error('Nested :::step not allowed');
      const id = attrs.id || '';
      if (!id || /\s/.test(id)) throw new Error('Invalid/empty id');
      if (declaredIds.has(id)) throw new Error('Duplicate id');
      if (!ALLOWED_CYNEFIN.has(attrs.cynefin)) throw new Error('Invalid cynefin');
      const dependsOn = (attrs.depends_on || '').split(',').map(s => s.trim()).filter(Boolean);
      if (dependsOn.includes(id)) throw new Error('Self dependency');
      declaredIds.add(id);
      steps.push(currentStep = { id, dependsOn, cynefin: attrs.cynefin, files: [], verifications: [] });
      blockStack.push('step');
    } else if (!isTriple && name === 'file') {
      if (!ALLOWED_ROLE.has(attrs.role)) throw new Error('Invalid role');
      const raw = (attrs.path || '').trim();
      if (!raw || /[\0\\]/.test(raw) || raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) throw new Error('Invalid path');
      const norm = path.posix.normalize(raw);
      if (norm.startsWith('../') || norm.startsWith('/') || norm === '.' || norm === '..') throw new Error('Invalid path traversal');
      const entry = { path: raw.replace(/^\.\//, ''), role: attrs.role };
      files.push(entry);
      if (currentStep) currentStep.files.push(entry);
    } else if (!isTriple && name === 'verify') {
      if (!ALLOWED_KIND.has(attrs.kind)) throw new Error('Invalid kind');
      if (!(attrs.cmd || '').trim()) throw new Error('Empty cmd');
      const entry = { kind: attrs.kind, cmd: attrs.cmd };
      verifications.push(entry);
      if (currentStep) currentStep.verifications.push(entry);
    } else if (isTriple && name === 'accepted-degradation') {
      if (!ALLOWED_STAGE.has(attrs.stage)) throw new Error('Invalid stage');
      if (!(attrs.finding || '').trim()) throw new Error('Empty finding');
      degradations.push({ finding: attrs.finding, stage: attrs.stage, followUp: attrs.follow_up || '' });
      blockStack.push('degradation');
    } else if (isTriple && name === 'supersedes') {
      if (!(attrs.doc || '').trim()) throw new Error('Empty doc');
      supersedes.push(attrs.doc);
      blockStack.push('supersedes');
    } else throw new Error(`Unrecognized directive: ${name}`);
  }
  if (blockStack.length > 0) throw new Error('Unclosed block');
  const stepMap = new Map(steps.map(s => [s.id, s.dependsOn]));
  const dfs = (id, pathSet) => {
    if (pathSet.has(id)) throw new Error('Cycle detected');
    pathSet.add(id);
    for (const dep of stepMap.get(id) || []) if (stepMap.has(dep)) dfs(dep, new Set(pathSet));
  };
  for (const id of stepMap.keys()) dfs(id, new Set());
  return { steps, files, verifications, degradations, supersedes };
}
