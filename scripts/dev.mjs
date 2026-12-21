import { spawn } from 'node:child_process';

const rawArgs = process.argv.slice(2);
let port = '3000';
let hostname = '0.0.0.0';

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--port' || arg === '-p') {
    if (rawArgs[i + 1]) port = rawArgs[i + 1];
    i += 1;
  } else if (arg.startsWith('--port=')) {
    port = arg.slice('--port='.length);
  } else if (arg === '--host' || arg === '-H' || arg === '--hostname') {
    if (rawArgs[i + 1]) hostname = rawArgs[i + 1];
    i += 1;
  } else if (arg.startsWith('--host=')) {
    hostname = arg.slice('--host='.length);
  } else if (arg.startsWith('--hostname=')) {
    hostname = arg.slice('--hostname='.length);
  }
}

const child = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['next', 'dev', '-p', port, '-H', hostname],
  { stdio: 'inherit', env: process.env }
);

const forward = (signal) => {
  if (!child.killed) child.kill(signal);
};

process.on('SIGINT', () => forward('SIGINT'));
process.on('SIGTERM', () => forward('SIGTERM'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
