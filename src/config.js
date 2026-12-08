// Settings and keys. Keys come from the environment first, then from a private file in your Hasami folder.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, home, readJson, writeJson } from './util.js';

const configFile = () => path.join(home(), 'config.json');
const secretsFile = () => path.join(home(), 'secrets.json');

export function getConfig() {
  return readJson(configFile(), {});
}

export function setConfig(patch) {
  const next = { ...getConfig(), ...patch };
  ensureDir(home());
  writeJson(configFile(), next);
  return next;
}

/** A key by its environment-variable name. Never log the return value. */
export function getSecret(name) {
  if (process.env[name]) return process.env[name];
  return readJson(secretsFile(), {})[name] || '';
}

export function setSecret(name, value) {
  const all = readJson(secretsFile(), {});
  if (value) all[name] = value;
  else delete all[name];
  ensureDir(home());
  writeJson(secretsFile(), all, 0o600);
  try {
    fs.chmodSync(secretsFile(), 0o600);
  } catch {
    /* Windows has no chmod; the file sits in the user's own profile. */
  }
}

/** For display only: says whether a key exists and shows its last four characters. */
export function maskSecret(name) {
  const v = getSecret(name);
  return v ? `set (…${v.slice(-4)})` : 'not set';
}
