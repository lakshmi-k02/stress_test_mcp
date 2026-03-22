const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const reportsRoot = path.join(projectRoot, 'reports');

function latestDirectory(reportType) {
  const root = path.join(reportsRoot, reportType);
  if (!fs.existsSync(root)) {
    return null;
  }

  const entries = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      fullPath: path.join(root, entry.name),
      mtimeMs: fs.statSync(path.join(root, entry.name)).mtimeMs
    }))
    .sort((left, right) => right.mtimeMs - left.mtimeMs);

  return entries[0]?.fullPath ?? null;
}

function latestJsonFile() {
  const root = path.join(reportsRoot, 'results');
  if (!fs.existsSync(root)) {
    return null;
  }

  const entries = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => ({
      fullPath: path.join(root, entry.name),
      mtimeMs: fs.statSync(path.join(root, entry.name)).mtimeMs
    }))
    .sort((left, right) => right.mtimeMs - left.mtimeMs);

  return entries[0]?.fullPath ?? null;
}

console.log(`Latest developer report: ${latestDirectory('html') ?? 'not found'}`);
console.log(`Latest business report: ${latestDirectory('business') ?? 'not found'}`);
console.log(`Latest JSON report: ${latestJsonFile() ?? 'not found'}`);
