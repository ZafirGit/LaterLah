import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

const rootDir = process.cwd();
const envPath = path.join(rootDir, '.env');

if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const serviceName = process.env.CLOUD_RUN_SERVICE || 'laterlah';
const region = process.env.CLOUD_RUN_REGION || 'asia-southeast1';
const projectId = process.env.GCP_PROJECT_ID || '';

const envPairs = [];
const envKeys = ['GEMINI_API_KEY', 'GEMINI_EXTRACT_MODEL', 'GEMINI_LIVE_MODEL'];
for (const key of envKeys) {
  const val = process.env[key];
  if (val && !val.startsWith('your_') && !val.startsWith('paste_')) {
    envPairs.push(`${key}=${val}`);
  }
}

const args = [
  'run',
  'deploy',
  serviceName,
  '--source',
  '.',
  '--region',
  region,
  '--allow-unauthenticated',
  '--quiet',
];

if (projectId && !projectId.startsWith('<')) {
  args.push('--project', projectId);
}

if (process.env.GEMINI_API_KEY_SECRET) {
  // Optional: if user created a Secret Manager secret (e.g. GEMINI_API_KEY_SECRET=gemini-api-key:latest)
  args.push('--set-secrets', `GEMINI_API_KEY=${process.env.GEMINI_API_KEY_SECRET}`);
  const nonSecretPairs = envPairs.filter((p) => !p.startsWith('GEMINI_API_KEY='));
  if (nonSecretPairs.length > 0) {
    args.push('--set-env-vars', nonSecretPairs.join(','));
  }
} else if (envPairs.length > 0) {
  args.push('--set-env-vars', envPairs.join(','));
} else {
  console.warn(
    'Warning: GEMINI_API_KEY / GEMINI_EXTRACT_MODEL / GEMINI_LIVE_MODEL not set in .env. Deploying without updating Gemini env vars.'
  );
}

function getEnvWithGcloudPath() {
  const env = { ...process.env };
  if (process.platform !== 'win32') return env;
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(localAppData, 'Google', 'Cloud SDK', 'google-cloud-sdk', 'bin'),
    'C:\\Program Files (x86)\\Google\\Cloud SDK\\google-cloud-sdk\\bin',
    'C:\\Program Files\\Google\\Cloud SDK\\google-cloud-sdk\\bin',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'gcloud.cmd'))) {
      env.PATH = `${dir};${env.PATH || ''}`;
      break;
    }
  }
  return env;
}

const gcloudCmd = process.platform === 'win32' ? 'gcloud.cmd' : 'gcloud';
console.log(`Deploying ${serviceName} to Cloud Run (${region})...`);

const result = spawnSync(gcloudCmd, args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: getEnvWithGcloudPath(),
});

if (result.error) {
  console.error('Failed to run gcloud:', result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 0);
