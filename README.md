<a id="readme-top"></a>

<br />
<div align="center">
  <img src=".documentation/banner.png" alt="Logo" width="100%" height="auto" />
  <h3 align="center">osu!droid Hub</h3>

  <p align="center">
    The ultimate hub for osu!droid players. View detailed stats, top plays, recent scores, and explore global leaderboards with advanced filtering.
    <br />
    <a href="https://odp.mysterken.com/"><strong>🌐 Visit Live Website</strong></a>
  </p>

[![CodeFactor](https://www.codefactor.io/repository/github/mysterken/osudroid-hub/badge)](https://www.codefactor.io/repository/github/mysterken/osudroid-hub)
![Language](https://img.shields.io/github/languages/top/Mysterken/osudroid-hub)
[![GitHub](https://img.shields.io/github/license/Mysterken/osudroid-hub)](https://github.com/Mysterken/osudroid-hub/blob/master/LICENSE)  
![GitHub stars](https://img.shields.io/github/stars/Mysterken/osudroid-hub)

</div>

---

## 🚀 Getting Started

You can run this project in two ways:

- 🔧 **Locally using Node.js + pnpm**
- 🐳 **Using Docker (dev or production)**

## ✅ Prerequisites

### 🔧 Local Development

- [Node.js](https://nodejs.org/en/download/) (v22.17 or higher)
- [pnpm](https://pnpm.io/installation)

### 🐳 Docker Setup

- [Docker](https://docs.docker.com/get-docker/)
- [Docker Compose](https://docs.docker.com/compose/)

### 🔑 API Configuration

We need an osu! API key to fetch beatmap data. You can get one from [here](https://osu.ppy.sh/home/account/edit#new-oauth-application).

Once you have the credentials, create a `.env` file in the root directory:

```bash
OSU_CLIENT_SECRET={YOUR_CLIENT_SECRET}
OSU_CLIENT_ID={YOUR_CLIENT_ID}
```

## 📦 Local Setup

### 🔧 Development

```bash
# 1. Install dependencies
pnpm install

# 2. Start the dev server (with hot reload)
pnpm dev
```

App will be available at `http://localhost:5173`

### ⚙️ Production Build

```bash
# 1. Build the app
pnpm build

# 2. Start the production server
node build/index.js
```

App will be available at `http://127.0.0.1:3000`

## 🐳 Docker Setup

### 🔧 Development with Docker

```bash
# Start the development container
docker compose up -d
```

App will be available at `http://localhost:5173`

### ⚙️ Production with Docker

```bash
# Build and start the production container
docker compose -f compose.prod.yml up --build -d
```

The limits on shared scans count visitors by address. The app expects one reverse proxy which
overwrites `X-Forwarded-For` (`ADDRESS_HEADER` and `XFF_DEPTH` in `compose.prod.yml`). When the
address that proxy saw is Cloudflare's, the visitor's is read from `CF-Connecting-IP`; do not remove
that header in Cloudflare. Keep the `sysctls` entry of `compose.prod.yml` in other setups too.

App will be available at `http://127.0.0.1:3000`

## 🛠 Tech Stack

- [SvelteKit](https://svelte.dev/) - Modern web framework with SSR
- [TypeScript](https://www.typescriptlang.org/) - Type-safe JavaScript
- [Svelte 5](https://svelte.dev/blog/svelte-5-is-here) - Reactive UI components
- [Tailwind CSS](https://tailwindcss.com/) - Utility-first CSS
- [Lucide Icons](https://lucide.dev/) - Beautiful icon library
- [Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API) - Typed native HTTP client

## 📌 Features

### 👤 Player Profiles

- Search for osu!droid players by **UID** or **username**
- View comprehensive player statistics (PP, accuracy, playcount, etc.)
- **Scores** - Top plays, recent plays by month, and first places
- **Analytics** - Scan a player's history for progression charts and mod statistics
- **Medals and tournament history** - In their own tabs, each with an address to share

### 🎵 Beatmap Discovery

- **Global Leaderboards** - See top players ranked by PP or score
- **Advanced Filtering** - Filter by region/country and ranking type, and jump to any page
- **Beatmap Leaderboards** - Individual beatmap scoreboards with order by score or PP

### 🎖️ Medals

- **Medals** earned from plays, ranks and tournament results, on profiles and on `/medals`, as icons or as a list
- The medal set is yours to write: see [examples/medals](examples/medals/README.md)

### 🏆 Tournaments Archive

- **Home Page** - The tournament being played, or the latest one with its final standings
- **Official (ODDT) & Unofficial Tabs** - Browse archived official osu!droid Discord Tournaments alongside community/unofficial events
- **Tournament Pages** - Standings, qualifiers, bracket and match details, and mappools, plus a Hall of Fame across editions
- **Adding an Unofficial Tournament:** Developers can drop a validated JSON file into `data/tournaments/unofficial/<slug>.json`:

```bash
# 1. Scaffold starter file
pnpm run tournament:init my-cup -- --name "My Cup" --format 2v2

# 2. Validate against TournamentSchema
pnpm run tournament:validate
```

## 🎯 Cache Strategy

The application implements a two-tier caching system:

### Server-Side Cache (`src/lib/services/cache.ts`)

- **User profiles**: 2 minutes TTL
- **Leaderboard pages**: 3 minutes TTL
- **Beatmap scores**: 5 minutes TTL
- **Beatmap metadata**: 1 hour TTL
- **In-memory storage**: Automatically cleared on server restart

### Client-Side Cache (`src/lib/utils/fetchWithLocalCache.ts`)

- **Beatmapset data**: 1 hour TTL (cached in browser localStorage)
- **Beatmap scores**: 5 minutes TTL
- **Automatic cleanup**: Expired entries are removed on next access

**Note:** For multi-instance production deployments, replace in-memory cache with Redis or similar.

## 📁 Project Structure

```
src/
├── routes/                # SvelteKit pages and API endpoints
│   ├── api/               # Backend API routes
│   ├── changelog/         # Release notes, from CHANGELOG.md
│   ├── leaderboard/       # Global and beatmap leaderboards
│   ├── medals/            # Medals and what a player has earned
│   ├── tournaments/       # Tournament archive and event pages
│   └── users/             # Player profile pages
├── lib/
│   ├── services/          # Business logic & API communication
│   ├── components/        # Reusable Svelte components
│   ├── models/            # TypeScript interfaces
│   ├── utils/             # Helper functions
│   └── actions/           # Svelte actions (tooltip, etc.)
└── app.html               # HTML shell
```

## 🤝 Contributing

Contributions are welcome! Feel free to fork the repository and submit pull requests.

## 📄 License

MIT © [Mysterken](https://github.com/Mysterken)

## 🙌 Credits

- The [osu!droid](https://github.com/osudroid/osu-droid) team for the game and API
- [osu!](https://osu.ppy.sh/) for beatmap data and official API

---

<p align="right">(<a href="#readme-top">back to top</a>)</p>
