const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const reportType = process.argv[2] ?? 'html';
const projectRoot = path.resolve(__dirname, '..');
const reportRoot = path.join(projectRoot, 'reports', reportType);

if (!fs.existsSync(reportRoot)) {
  console.error(`No ${reportType} reports found at ${reportRoot}`);
  process.exit(1);
}

const entries = fs
  .readdirSync(reportRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({
    name: entry.name,
    fullPath: path.join(reportRoot, entry.name),
    mtimeMs: fs.statSync(path.join(reportRoot, entry.name)).mtimeMs
  }))
  .sort((left, right) => right.mtimeMs - left.mtimeMs);

const latest = entries[0];

if (!latest) {
  console.error(`No ${reportType} report runs found in ${reportRoot}`);
  process.exit(1);
}

if (reportType === 'html') {
  const result = spawnSync('npx', ['playwright', 'show-report', latest.fullPath], {
    cwd: projectRoot,
    stdio: 'inherit'
  });
  process.exit(result.status ?? 0);
}

console.log(path.join(latest.fullPath, 'index.html'));
