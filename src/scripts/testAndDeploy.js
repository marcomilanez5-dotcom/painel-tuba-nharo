const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

async function runCommand(command, options = {}) {
  try {
    const { stdout, stderr } = await execAsync(command, options);
    if (stdout) console.log(stdout);
    if (stderr) console.error(stderr);
    return true;
  } catch (error) {
    console.error(`Error executing "${command}":`, error.stderr || error.message);
    return false;
  }
}

async function main() {
  console.log('Running ESLint...');
  const lintSuccess = await runCommand('npx eslint src/');
  if (!lintSuccess) process.exit(1);

  console.log('Running Jest tests...');
  const testSuccess = await runCommand('npm test --silent');
  if (!testSuccess) process.exit(1);

  console.log('Building production bundle...');
  const buildSuccess = await runCommand('npm run build');
  if (!buildSuccess) process.exit(1);

  console.log('Deploying...');
  const deploySuccess = await runCommand('npm run deploy');
  if (!deploySuccess) process.exit(1);

  console.log('All steps succeeded. Deployment complete.');
}

main();