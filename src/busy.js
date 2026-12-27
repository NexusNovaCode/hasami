// One heavy job at a time on this computer. Drawing 3D scenes and making sounds both fill the graphics card: two at
// once do not take twice as long, they run out of its memory, slow down a hundredfold and freeze the screen. Each one
// takes this turn first, across every Hasami that is running.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BEAT = 5000; // the holder touches the file this often
const LOST = 90000; // untouched for this long: the holder is gone

const turnFile = () => process.env.HASAMI_TURN_FILE || path.join(os.tmpdir(), 'hasami-busy.json');

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // it runs, as someone else
  }
}

/** Free the turn if its holder died. Renamed first, so of two that see it only one clears it. */
function clearLost(file) {
  try {
    const age = Date.now() - fs.statSync(file).mtimeMs;
    let pid = null;
    try {
      pid = JSON.parse(fs.readFileSync(file, 'utf8')).pid;
    } catch {
      if (age < 2000) return; // being written this moment
    }
    if (pid && alive(pid) && age < LOST) return;
    const aside = `${file}.${crypto.randomUUID()}`;
    fs.renameSync(file, aside);
    fs.rmSync(aside, { force: true });
  } catch {
    /* freed meanwhile */
  }
}

/** Run `job` when no other heavy job runs. `onWait` is called once, when it has to wait. */
export async function oneAtATime(job, { signal, onWait } = {}) {
  const file = turnFile(),
    mine = crypto.randomUUID();
  let told = false;
  for (;;) {
    if (signal?.aborted) throw new Error('Stopped.');
    try {
      fs.writeFileSync(file, JSON.stringify({ pid: process.pid, id: mine }), { flag: 'wx' });
      break;
    } catch (err) {
      // Windows says EPERM or EBUSY for a file that is being removed
      if (!['EEXIST', 'EPERM', 'EBUSY'].includes(err.code)) return job(); // no place for the file: never block the work
    }
    clearLost(file);
    if (!told) {
      told = true;
      onWait?.();
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  const beat = setInterval(() => {
    try {
      fs.utimesSync(file, new Date(), new Date());
    } catch {
      /* cleared */
    }
  }, BEAT);
  beat.unref?.();
  try {
    return await job();
  } finally {
    clearInterval(beat);
    try {
      if (JSON.parse(fs.readFileSync(file, 'utf8')).id === mine) fs.rmSync(file, { force: true });
    } catch {
      /* cleared */
    }
  }
}
