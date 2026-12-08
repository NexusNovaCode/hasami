# Contributing

Thank you for looking. Hasami is young; these are the contributions that help most.

## Good first contributions

- **A style you built.** Add a folder under `styles/` with `STYLE.md`, `style.json` and your `LESSONS.md`. Say what kind of video it is for and when not to use it. No brand names, client names or other people's footage.
- **A provider you tested.** `docs/PROVIDERS.md` says which providers the authors have run end to end. If you ran another, open an issue or a pull request with the version you used and what happened.
- **A craft rule.** A rule in `knowledge/CRAFT.md` needs an id, who can check it, and its evidence. "It looks better" is a `human` rule; say so.
- **A check.** If a rule can be measured from the plan or the file, add it to `src/check.js` with a test.

## Setup

```bash
git clone <your fork>
cd hasami
npm install      # dev tools only (Biome); Hasami itself has no dependencies
npm link
hasami doctor
npm test
npm run lint
```

Tests need ffmpeg on your PATH.

**Formatting and lint.** [Biome](https://biomejs.dev) formats and lints the code (`npm run format`, `npm run lint`), and CI runs the same check. It is a dev tool: people who install Hasami get no dependencies. Two of Biome's recommended rules are off on purpose, because they ban common idioms the code uses: `noAssignInExpressions` (`while ((m = re.exec(s)))`) and `useIterableCallbackReturn` (`list.forEach((x) => fn(x))`).

## Ground rules

- No new runtime dependency without a strong reason.
- No media files in the repository. Tests generate what they need.
- Nothing that sends a user's footage, transcript or keys anywhere they did not choose.
- Docs stay honest: if something is untested or partial, write that down next to the claim.
- Keep the plan format backward compatible, or bump `EDIT_VERSION` and write the migration.

## Reporting a problem

Include the output of `hasami doctor`, the command you ran, and the error with `HASAMI_DEBUG=1` set. Do not attach footage you would not want public; the project's `versions/<id>/edit.json` and `check.json` are usually enough.
