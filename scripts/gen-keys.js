#!/usr/bin/env node
/**
 * Generates an RS256 keypair for JWT signing.
 * Run once before first launch: node scripts/gen-keys.js
 */
import { generateKeyPairSync } from 'crypto';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

const dir = join(process.cwd(), 'keys');
mkdirSync(dir, { recursive: true });

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 4096,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

writeFileSync(join(dir, 'private.pem'), privateKey, { mode: 0o600 });
writeFileSync(join(dir, 'public.pem'), publicKey);

console.log('✅ RS256 keypair generated:');
console.log('   keys/private.pem (keep secret, 0600)');
console.log('   keys/public.pem  (distribute to nodes)');
