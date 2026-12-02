#!/bin/sh
# Live API check. Start MySQL and the backend first (see harness.ts). Run from mobile/:  sh e2e-api/run.sh
exec node ../backend/node_modules/ts-node/dist/bin.js --skipProject -T -O '{"moduleResolution":"bundler","module":"commonjs","target":"es2022","esModuleInterop":true,"resolveJsonModule":true}' e2e-api/run.ts
