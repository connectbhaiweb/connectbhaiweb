// Builds the signed Google Play bundle: npm run release:android
// The API address is passed in the environment because .env.local (the local API) would win over any .env.production.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { api, expo } = { api: JSON.parse(readFileSync(join(root, 'release.json'), 'utf8')).productionApiUrl, expo: JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo };
if (!/^https:\/\/[^/]+\/api\/v1$/.test(api) || /localhost|staging/.test(api)) throw new Error('release.json: productionApiUrl must be the live https address.');
const signing = process.env.CONNECTBHAI_SIGNING || join(homedir(), '.connectbhai-signing', 'upload.properties');
if (!existsSync(signing)) throw new Error('Signing file not found: ' + signing);

const env = { ...process.env, EXPO_PUBLIC_API_URL: api, CONNECTBHAI_SIGNING: signing, NODE_ENV: 'production' };
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, env, stdio: 'inherit' });
run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install'], root);
run('./gradlew', [':app:bundleRelease', ':app:assembleRelease', '--console=plain'], join(root, 'android'));

mkdirSync(join(root, 'dist'), { recursive: true });
const name = `ConnectBhai-${expo.version}-${expo.android.versionCode}`;
const outputs = join(root, 'android/app/build/outputs');
copyFileSync(join(outputs, 'bundle/release/app-release.aab'), join(root, 'dist', name + '.aab'));
copyFileSync(join(outputs, 'apk/release/app-release.apk'), join(root, 'dist', name + '.apk'));
console.log(`Built dist/${name}.aab for ${api}`);
