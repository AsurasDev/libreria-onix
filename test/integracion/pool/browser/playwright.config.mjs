import {fileURLToPath} from 'node:url';
import {defineConfig} from '../../production/node_modules/@playwright/test/index.mjs';
export default defineConfig({
 testDir:'.',workers:1,fullyParallel:false,timeout:90_000,
 outputDir:fileURLToPath(new URL('../../../.local-integration/pool/browser-results',import.meta.url)),
 reporter:[['list'],['html',{outputFolder:fileURLToPath(new URL('../../../.local-integration/pool/browser-report',import.meta.url)),open:'never'}]],
 use:{browserName:'chromium',headless:true,locale:'es-CO',trace:'retain-on-failure',screenshot:'only-on-failure'},
});
