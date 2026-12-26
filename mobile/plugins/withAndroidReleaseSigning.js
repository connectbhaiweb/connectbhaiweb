// Signs release builds with the Google Play upload key. The android/ folder is generated, so this is written on every
// prebuild. The key and its passwords stay outside the repo, in the properties file CONNECTBHAI_SIGNING names
// (storeFile, storePassword, keyAlias, keyPassword). Without it a release build stops: Play refuses the debug key.
const { withAppBuildGradle } = require('expo/config-plugins');

const START = '// connectbhai-release-signing';
const CONFIG = `        ${START}
        release {
            def signingPath = System.getenv('CONNECTBHAI_SIGNING')
            if (signingPath) {
                def signing = new Properties()
                file(signingPath).withInputStream { signing.load(it) }
                storeFile file(signing['storeFile'])
                storePassword signing['storePassword']
                keyAlias signing['keyAlias']
                keyPassword signing['keyPassword']
            }
        }
`;

module.exports = (config) => withAppBuildGradle(config, (c) => {
  let s = c.modResults.contents;
  if (s.includes(START)) return c;
  const release = /(buildTypes\s*\{[\s\S]*?\n {8}release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
  if (!/signingConfigs\s*\{\n/.test(s) || !release.test(s)) throw new Error('withAndroidReleaseSigning: build.gradle changed; update this plugin.');
  s = s.replace(release, '$1signingConfig signingConfigs.release');
  s = s.replace(/signingConfigs\s*\{\n/, (m) => m + CONFIG);
  c.modResults.contents = s;
  return c;
});
