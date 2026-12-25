'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');
const ACK = 'I-UNDERSTAND-THIS-IS-VULNERABLE';

if (process.env.LAB_ONLY_ACK !== ACK) {
  console.error(`[lab-guard] refusing to start: run with -e LAB_ONLY_ACK=${ACK} on an isolated lab network`);
  process.exit(78);
}
async function onCloudInstance() {
  try {
    await fetch('http://169.254.169.254/', { signal: AbortSignal.timeout(800) });
    return true;
  } catch {
    return false;
  }
}
(async () => {
  if (await onCloudInstance()) {
    console.error('[lab-guard] cloud metadata service detected: this image is for isolated lab networks only');
    process.exit(78);
  }
  console.log(`[lab-guard] lab network ${process.env.LAB_NETWORK} (${process.env.LAB_SUBNET}): starting campus-notes`);
  const child = spawn(process.execPath, [path.join(__dirname, 'src', 'server.js')], { stdio: 'inherit' });
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => child.kill(sig));
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
})();
