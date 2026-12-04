// Android 15+ lays a TextView out by glyph bounds, but React Native measures text by advance width. The two disagree
// and a label's last word wraps out of sight ("Turn off" shows "Turn"). Turn the Android behaviour off for every
// TextView, so drawing matches measuring. Can go once React Native applies the same setting to both.
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidStyles, withDangerousMod } = require('expo/config-plugins');

const STYLE = 'ConnectBhaiTextView';
const xml = (items) => `<resources>\n  <style name="${STYLE}" parent="android:Widget.Material.TextView">${items}</style>\n</resources>\n`;
const OFF = ['useBoundsForWidth', 'shiftDrawingOffsetForStartOverhang'].map((name) => `\n    <item name="android:${name}">false</item>`).join('');

module.exports = (config) => {
  config = withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:textViewStyle',
      value: `@style/${STYLE}`,
    });
    return c;
  });
  return withDangerousMod(config, [
    'android',
    (c) => {
      const res = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res');
      // the two attributes exist from Android 15 (API 35); older versions get the plain style
      for (const [dir, body] of [['values', xml('')], ['values-v35', xml(OFF + '\n  ')]]) {
        fs.mkdirSync(path.join(res, dir), { recursive: true });
        fs.writeFileSync(path.join(res, dir, 'connectbhai-text.xml'), body);
      }
      return c;
    },
  ]);
};
