'use strict';
// Usage: node ci/sast-gate.js semgrep-report.json
const fs = require('node:fs');
const MAX = { ERROR: Number(process.env.MAX_ERROR ?? 0), WARNING: Number(process.env.MAX_WARNING ?? 5) };
const report = JSON.parse(fs.readFileSync(process.argv[2] || 'semgrep-report.json', 'utf8'));
if ((report.errors || []).length) {
  console.error(`GATE: Semgrep reported ${report.errors.length} scan error(s); failing closed.`);
  process.exit(2);
}
const count = { ERROR: 0, WARNING: 0, INFO: 0 };
for (const r of report.results || []) {
  const sev = r.extra?.severity || 'INFO';
  count[sev] = (count[sev] || 0) + 1;
  console.log(`${sev.padEnd(7)} ${r.check_id} ${r.path}:${r.start?.line}`);
}
console.log(`GATE: ERROR=${count.ERROR} (max ${MAX.ERROR}) WARNING=${count.WARNING} (max ${MAX.WARNING}) INFO=${count.INFO}`);
const failed = count.ERROR > MAX.ERROR || count.WARNING > MAX.WARNING;
console.log(failed ? 'GATE: FAILED - campus-notes does not meet the minimum security standard' : 'GATE: PASSED');
process.exit(failed ? 1 : 0);
