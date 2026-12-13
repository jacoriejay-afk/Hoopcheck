// Node 20/22 compatible test-only loader; no production runtime hooks.
import { register } from 'node:module';
register('./admin-test-ts-loader.mjs', import.meta.url);
