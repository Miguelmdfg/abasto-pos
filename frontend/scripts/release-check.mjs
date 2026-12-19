import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsRoot = resolve(fileURLToPath(new URL('.', import.meta.url)));
const frontendRoot = resolve(scriptsRoot, '..');
const projectRoot = resolve(frontendRoot, '..');
const migrationsRoot = resolve(projectRoot, 'supabase', 'migrations');

const errors = [];
const warnings = [];

function checkFile(relativePath) {
  if (!existsSync(resolve(projectRoot, relativePath))) {
    errors.push(`Missing required file: ${relativePath}`);
  }
}

function readEnv(relativePath) {
  const fullPath = resolve(frontendRoot, relativePath);
  if (!existsSync(fullPath)) return null;

  return Object.fromEntries(
    readFileSync(fullPath, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => {
        const separator = line.indexOf('=');
        return separator === -1
          ? [line, '']
          : [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
      }),
  );
}

checkFile('.github/workflows/ci.yml');
checkFile('supabase/README.md');
checkFile('supabase/backup.ps1');
checkFile('docs/08-checklist-preventa.md');
checkFile('docs/09-manual-operacion.md');
checkFile('SECURITY-REVIEW.md');

if (!existsSync(migrationsRoot)) {
  errors.push('Missing Supabase migrations directory');
} else {
  const migrations = readdirSync(migrationsRoot)
    .filter((name) => name.endsWith('.sql'))
    .sort();

  if (migrations.length === 0) errors.push('No Supabase migrations found');

  const duplicates = migrations
    .map((name) => name.split('_')[0])
    .filter((prefix, index, prefixes) => prefixes.indexOf(prefix) !== index);
  if (duplicates.length > 0) {
    errors.push(`Duplicate migration prefixes: ${[...new Set(duplicates)].join(', ')}`);
  }
}

const sourceEnvFiles = ['.env', '.env.local', '.env.staging', '.env.production'];
for (const relativePath of sourceEnvFiles) {
  const env = readEnv(relativePath);
  if (!env) continue;

  if (/service_role|service-role|secret/i.test(JSON.stringify(env))) {
    warnings.push(`${relativePath} appears to contain server-only secret naming`);
  }
  if (/your-project|your-anon-key|staging-project|production-project/i.test(JSON.stringify(env))) {
    warnings.push(`${relativePath} contains placeholder environment values`);
  }
  if (env.VITE_DEMO_AUTH === 'true') {
    warnings.push(`${relativePath} enables demo authentication`);
  }
}

const distRoot = resolve(frontendRoot, 'dist');
if (!existsSync(distRoot)) {
  warnings.push('dist is missing; run npm run build before deploying');
}

if (warnings.length > 0) {
  console.log('\nRelease warnings:');
  for (const warning of warnings) console.log(`- ${warning}`);
}

if (errors.length > 0) {
  console.error('\nRelease check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('\nRelease structure check passed.');
console.log('Remote deployment, backups and real credential QA still require manual verification.');
