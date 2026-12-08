# Security

## Reporting a problem

Please report security problems privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Do not open a public issue. You should get an answer within a week.

## What Hasami does to stay safe

- The app's server listens on `127.0.0.1` only and refuses requests whose `Host` or `Origin` is not local, so other machines and other websites cannot drive it.
- Files are served only from inside a project folder; `secrets.json` and hidden files are never served.
- The AI returns a plan as JSON and nothing else. It gets no tools and no file access from the app, and whatever it writes is shown as text, never as HTML.
- External programs (ffmpeg, the AI command-line tools, the voice) are started with argument lists, not through a shell. Two exceptions: a custom command the user types themselves, and, on Windows, tools installed as `.cmd` shims, which only ever receive flags and file paths Hasami built; prompts and other text reach them on standard input or in a file.
- API keys are read from environment variables first, or from `secrets.json` in the Hasami folder on the user's own computer. They are never printed, logged, or sent anywhere except to their own provider. That file is plain text: see [docs/PROVIDERS.md](docs/PROVIDERS.md).

## Supported versions

Only the latest release gets fixes while the project is at 0.x.
