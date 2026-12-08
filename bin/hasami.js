#!/usr/bin/env node
import { main } from '../src/cli.js';

main(process.argv.slice(2)).catch((err) => {
  console.error(`\nhasami: ${err?.message || err}`);
  if (process.env.HASAMI_DEBUG) console.error(err?.stack);
  process.exit(1);
});
