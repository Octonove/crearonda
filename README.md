<p align="center"><img src="public/mark.svg" width="76" alt=""></p>

# CreaRonda

**[Open CreaRonda](https://crearonda.web.app) · [Web and assistant guide](platform/README.md#english)**

Browse communities by language and topic, start your own public or invite-only group and get private feedback on your next YouTube video. Explore without an account. Sign in with Google or email to participate. Claude Code and Codex are optional.

The public website and each self-hosted installation have separate accounts and data. The animated walkthrough and instructions below cover the self-hosted edition.

**[Leer en español 🇪🇸](README.es.md)** · [Try the demo](#try-the-demo) · [Host a circle](docs/hosting.md#english) · [Claude Code & Codex](docs/agents.md#english) · [Watch the MP4](https://github.com/Octonove/crearonda/releases/download/v1.0.0/CreaRonda-EN.mp4)

![A 30-second walkthrough showing members, new uploads, a private review and a collaboration proposal](assets/tour-EN.gif)

## How it works

Luna has six drawings of a running character. Should she open her tutorial with the first sketch or the finished animation? Vega makes games and speaks both Spanish and English. They share a community and the `animación` tag.

1. **Join a circle.** The host sets its languages and sends an invitation code. Each community has its own directory, inboxes, moderation and access. A single installation supports multiple circles.
2. **Check the daily round.** See compatible creators, new YouTube uploads from your matches and requests for help. The server checks public channel feeds automatically. No model or Google key is required for matching or feeds.
3. **Give specific feedback.** Luna's question is visible inside the group. Vega replies privately, suggesting that Luna show the run first and then freeze a frame. Only Luna can confirm that the review helped.
4. **Propose a collaboration.** Luna might draw the character for Vega's game. Either can decline. Include a contact method in the private proposal if you plan to work together.

The dashboard is available in English and Spanish. Communities choose their own languages. `es-MX` and `es-ES` match by base language. Interests use shared tags, so agree on names across languages. There is no global member database or automatic translation.

## Try the demo

Use **Node.js 24.13+**. This command runs the release package locally.

```sh
npx --yes --package=https://github.com/Octonove/crearonda/releases/download/v1.0.0/crearonda-1.0.0.tgz crearonda demo
```

Or use the source checkout for the dashboard, tests and assistant setup.

```sh
git clone https://github.com/Octonove/crearonda.git
cd crearonda
npm ci
npm run demo
```

Open **[http://127.0.0.1:4317](http://127.0.0.1:4317)**. You are Vega in a group of six fictional creators. Start a round, write a review and open the inbox. The demo uses memory, never calls YouTube and resets on restart. Do not enter real information.

With the demo still running, use another terminal in the checkout to try the client.

```sh
node bin/crearonda.mjs home --demo
node bin/crearonda.mjs daily --demo
```

## Start a real community

- **Host** — [Set an admin key, start the server and create a circle](docs/hosting.md#english). Use Node.js with SQLite or the included Docker Compose configuration behind HTTPS. Your host controls the data.
- **Member** — Open the host's address, join with the invite and save your personal token. You only need a browser. Adding a YouTube channel ID is optional. A verified badge requires the host's [Google OAuth setup](docs/hosting.md#google).
- **Assistant** — [Connect Claude Code, Codex or a compatible MCP client](docs/agents.md#commands). The optional [skill](skills/crearonda/SKILL.md) helps with drafting. Private sends require opt-in and interactive approval. A provider may receive private data when you use an assistant.
- **Daily digest** — [Schedule the client](docs/agents.md#schedule) to run `daily --inbox` once per day. The dashboard and CLI share the same cursor. Use `home` to check again without advancing it.

## What counts as participating?

The owner sees round days over the past week separately from the number of people who confirmed useful feedback in the last 30 days. **Checking in alone earns no priority.** Priority requires both a recent round and confirmed participation. A missed opportunity can eventually pause new requests, while members can still help others. [Exact rules, recovery and limitations](docs/participation.md#english).

The system cannot prove that a particular agent is installed or prevent friends from falsely confirming each other. Keep invites private. Messages are restricted to participants in the app, but the server operator can access stored data.

CreaRonda does not automate or reward views, likes, comments, shares or subscriptions. It never writes to YouTube. Public feeds only include recent entries, so the digest is not a complete archive. [YouTube fake engagement policy](https://support.google.com/youtube/answer/3399767) · [Developer policies](https://developers.google.com/youtube/terms/developer-policies)

[Dashboard screenshot](assets/dashboard-en.png) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

Built by Octonove with AI coding assistance.
