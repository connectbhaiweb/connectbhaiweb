cloudflare-speedtest-1.3.0.js is @cloudflare/speedtest 1.3.0 (MIT, see cloudflare-speedtest-LICENSE.txt) with its three
dependencies (d3-scale, lodash.memoize, isomorphic-fetch) bundled into one file, so the speed test no longer loads code from
a third-party CDN. Rebuild: npm i @cloudflare/speedtest@1.3.0 esbuild in an empty folder, then
npx esbuild node_modules/@cloudflare/speedtest/dist/speedtest.js --bundle --minify --platform=browser --format=esm --target=es2020 --legal-comments=inline --outfile=cloudflare-speedtest-1.3.0.js
The Android app embeds the same code (mobile/src/speed/speedtestBundle.ts, built with --format=iife --global-name=CFSpeedTest).
