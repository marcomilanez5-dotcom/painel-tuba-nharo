#!/usr/bin/env node

const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

const buildCommand = process.env.BUILD_COMMAND || 'npm run build';
const outputDir = path.resolve(__dirname, '..', '..', 'src', 'build');
const diagnosticPath = path.join(outputDir, 'diagnostic.json');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

console.log(`Running build command: ${buildCommand}`);

exec(buildCommand, { maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
  const combinedOutput = stdout + '\n' + stderr;
  const lines = combinedOutput.split(/\r?\n/);

  const errors = [];
  const warnings = [];

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (/error/i.test(trimmed)) {
      errors.push(trimmed);
    } else if (/warning/i.test(trimmed)) {
      warnings.push(trimmed);
    }
  });

  const diagnostic = { errors, warnings, timestamp: new Date().toISOString() };

  fs.writeFileSync(diagnosticPath, JSON.stringify(diagnostic, null, 2), 'utf8');
  console.log(`Diagnostic written to ${diagnosticPath}`);

  if (error) {
    console.error('Build failed:', error);
    process.exit(1);
  } else {
    console.log('Build succeeded.');
    process.exit(0);
  }
});