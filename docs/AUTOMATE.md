# Automate a locked style

A style is ready to run without you when three videos in a row needed no notes. Lock it then, not before: automating a style that still needs notes multiplies the notes.

Hasami gives you one command that turns footage into a finished video. It does not schedule itself and it does not post. Those belong to tools built for them, and to accounts only you should connect. This page shows how to join the pieces.

## 1. The one command

```bash
hasami style save "my shorts" --lock        # once, inside the project whose style is right
hasami auto talk.mp4 --style my-shorts --out out/talk.mp4 --json
```

`auto` creates a project, listens, plans, renders the final and runs the finish check. With `--json` it prints the result:

```json
{ "project": "...", "version": "v001", "file": "out/talk.mp4",
  "check": { "ready": true, "findings": [] },
  "say": "what the editor did", "asks": [] }
```

Read two fields before anything is posted:

- `check.ready` is false when the file has a blocking fault (black opening, no sound). Do not post it.
- `asks` is not empty when the editor needed something it did not have. A person should look.

A sensible rule for any automation: **post only when `check.ready` is true, `asks` is empty and no finding has level `warn`. Otherwise put the video in a review folder.**

## 2. Run it when footage arrives

Pick whichever your machine already has.

| How | Sketch |
| --- | --- |
| A watched folder (any OS, Node) | A ten-line script with `fs.watch` that runs `hasami auto` on each new file. |
| Windows Task Scheduler | A task that runs a `.cmd` over every file in an inbox folder, every 15 minutes. |
| macOS `launchd` / Linux `systemd` path unit or `cron` | The same loop: for each new file, `hasami auto`. |
| Your coding agent on a schedule | Claude Code scheduled tasks, or any agent runner: "every morning, run hasami auto on new files in ~/inbox and tell me which need review". |
| A CI runner (GitHub Actions and the like) | Works when ffmpeg, a transcriber and an API key are installed on the runner. Subscription CLIs are meant for interactive use; on a server use an API key. |

Use an API key (not a subscription CLI) for anything that runs unattended, and set a spending limit at the provider.

## 3. Review without opening the app

- `hasami frames --project <dir>` writes a contact sheet (one image of the whole video). Send it to yourself.
- `hasami check --project <dir> --json` returns the measured findings.
- A model that can see images can judge the contact sheet against your `STYLE.md` before a person does. Treat its yes as "worth a look", not as approval.

## 4. Posting

Hasami stops at the file. To publish, use the platform's own official route, with your own account:

| Platform | Official route |
| --- | --- |
| YouTube and Shorts | YouTube Data API (`videos.insert`) with an OAuth client you create in Google Cloud. |
| Instagram Reels and Facebook | Instagram Graph API content publishing, through a Meta app and a professional account. |
| TikTok | TikTok Content Posting API, through a TikTok developer app. Unaudited apps can only post as private drafts. |
| LinkedIn, X and others | Their own posting APIs. |
| Several at once | A scheduler such as Buffer, which holds the platform connections and gives you one API or an upload queue. |

Each of these needs an app registration or an account you approve yourself, which is why Hasami does not ship it. Ask your coding agent to set one up with you: "write a script that uploads `out/*.mp4` to YouTube as unlisted with the title from the project's `edit.json`", and keep "unlisted" or "draft" until you trust the loop.

Avoid tools that post by driving a browser with your password. They break, and they put the account at risk.

## 5. Keep the taste from drifting

- Every tenth video, watch one all the way through, with sound and muted.
- When something is off, open that project in the app and leave a note and tap the loop icon (a rule for every future video). Save and lock the style again. The lesson reaches every later video.
- Keep the style folder in git. A style that got worse can be rolled back.
