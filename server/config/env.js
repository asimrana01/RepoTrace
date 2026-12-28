import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../../.env');

dotenv.config({ path: envPath });

const REQUIRED_VARS = [
  'NODE_ENV',
  'PORT',
  'MONGODB_URI',
  'SESSION_SECRET',
  'TOKEN_ENCRYPTION_KEY',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_CALLBACK_URL',
  'CLIENT_URL',
];

const missing = REQUIRED_VARS.filter((name) => {
  const value = process.env[name];
  return typeof value !== 'string' || value.trim() === '';
});

if (missing.length > 0) {
  console.error(
    `Missing required environment variable(s): ${missing.join(', ')}. ` +
      'Copy .env.example to .env at the project root and fill in every value.',
  );
  process.exit(1);
}

const port = Number(process.env.PORT.trim());
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Invalid PORT environment variable. Expected an integer between 1 and 65535.');
  process.exit(1);
}

function validateHttpUrl(name, rawValue) {
  try {
    const parsed = new URL(rawValue.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Unsupported protocol');
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    console.error(`Invalid ${name} environment variable. Expected an http:// or https:// URL.`);
    process.exit(1);
  }
}

const tokenEncryptionKey = process.env.TOKEN_ENCRYPTION_KEY.trim();
if (!/^[0-9a-fA-F]{64}$/.test(tokenEncryptionKey)) {
  console.error(
    'Invalid TOKEN_ENCRYPTION_KEY environment variable. Expected a 64-character hex string (32 bytes). ' +
      'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
  );
  process.exit(1);
}

const nodeEnv = process.env.NODE_ENV.trim();

export const env = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port,
  mongodbUri: process.env.MONGODB_URI.trim(),
  sessionSecret: process.env.SESSION_SECRET.trim(),
  tokenEncryptionKey,
  githubClientId: process.env.GITHUB_CLIENT_ID.trim(),
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET.trim(),
  githubCallbackUrl: validateHttpUrl('GITHUB_CALLBACK_URL', process.env.GITHUB_CALLBACK_URL),
  clientUrl: validateHttpUrl('CLIENT_URL', process.env.CLIENT_URL),
});
