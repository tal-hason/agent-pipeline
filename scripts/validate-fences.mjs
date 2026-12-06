// scripts/validate-fences.mjs
// @ai-rules:
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export { parseFences } from './parse-fences.mjs';
import { parseFences } from './parse-fences.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules']);
function buildForbiddenPatterns() {
  return [
    { label: 'corporate-domain', re: new RegExp('red' + 'hat', 'i') },
    { label: 'internal-ops', re: new RegExp('cnv-' + 'release-ops', 'i') },
    { label: 'internal-cloud-host', re: new RegExp('run\\.' + 'app', 'i') },
    { label: 'internal-git-host', re: new RegExp('gitlab\\.' + 'cee', 'i') },
    { label: 'agent-memory-token', re: new RegExp('\\bam' + '[mor]_[A-Za-z0-9_-]*') },
    { label: 'internal-clusters-rule', re: new RegExp('ocp-' + 'clusters', 'i') },
    { label: 'internal-schedule-skill', re: new RegExp('schedule-' + 'task', 'i') },
    { label: 'internal-cli-rule', re: new RegExp('cli-' + 'tools', 'i') },
    { label: 'internal-jira-skill', re: new RegExp('jira-' + 'atlassian-plugin', 'i') },
    { label: 'internal-bot-rule', re: new RegExp('bot-mr-' + 'description-protocol', 'i') },
    { label: 'internal-dispatch-rule', re: new RegExp('claude-' + 'dispatch', 'i') },
    { label: 'internal-audit-skill', re: new RegExp('local-build-' + 'audit', 'i') },
    { label: 'internal-memory-skill', re: new RegExp('cursor-' + 'memory', 'i') },
    { label: 'workstation-users-path', re: new RegExp('/Users/' + '[A-Za-z0-9._-]+/') },
    { label: 'internal-atlassian', re: new RegExp('atlassian\\.' + 'net', 'i') }
  ];
}
function walkFiles(dir, rootDir, out = [], violations = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      try {
        const real = fs.realpathSync(fullPath);
        if (!real.startsWith(rootDir)) violations.push(`${path.relative(rootDir, fullPath)}: symlink escapes rootDir`);
      } catch (e) { violations.push(`${path.relative(rootDir, fullPath)}: broken symlink`); }
    } else if (entry.isDirectory()) walkFiles(fullPath, rootDir, out, violations);
    else if (entry.isFile()) out.push(fullPath);
  }
  return out;
}
export function scanPublicSanitization(rootDir) {
  const patterns = buildForbiddenPatterns(), violations = [], files = walkFiles(rootDir, rootDir, [], violations);
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8'), relPath = path.relative(rootDir, filePath);
    for (const { label, re } of patterns) if (re.test(content)) violations.push(`${relPath}: forbidden pattern (${label})`);
  }
  return violations;
}
function runCli(argv = process.argv.slice(2)) {
  if (argv.length > 0) {
    for (const f of argv) {
      try { parseFences(fs.readFileSync(path.resolve(f), 'utf8')); }
      catch (err) { console.error(`FENCE ERROR: ${f}: ${err.message}`); process.exitCode = 1; }
    }
    if (!process.exitCode) console.log(`validate-fences: ${argv.length} markdown files valid`);
    return;
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const violations = scanPublicSanitization(repoRoot);
  if (violations.length > 0) {
    for (const v of violations) console.error(`SANITIZATION ERROR: ${v}`);
    process.exitCode = 1;
  }
  const mdFiles = walkFiles(repoRoot, repoRoot, [], []).filter((f) => f.endsWith('.md'));
  for (const mdFile of mdFiles) {
    try { parseFences(fs.readFileSync(mdFile, 'utf8')); }
    catch (err) { console.error(`FENCE ERROR: ${path.relative(repoRoot, mdFile)}: ${err.message}`); process.exitCode = 1; }
  }
  if (!process.exitCode) console.log(`validate-fences: ${mdFiles.length} markdown files valid, 0 sanitization violations`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
