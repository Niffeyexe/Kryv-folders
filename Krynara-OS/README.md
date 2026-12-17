<div align="center">

<img src="./console/public/krynara-official.png" alt="Krynara-OS official logo" width="240" />

<img src="https://readme-typing-svg.demolab.com?font=Share+Tech+Mono&size=24&pause=1000&color=8AF8FF&center=true&width=600&lines=Krynara-OS+%2F%2F+PERSONAL+OS+THAT+GROWS+WITH+YOU;Local-first+AI+OS;One+OS+to+control+all+devices" alt="Krynara-OS // PERSONAL OS THAT GROWS WITH YOU — Local-first AI OS — One OS to control all devices" />

<h1>Krynara-OS</h1>

<p><b>One OS to control WhatsApp, Instagram, Telegram, Discord — all devices.</b></p>
<p><i>Local-first AI operating system — the personal OS that grows with you.</i></p>

<p>
  <img src="https://img.shields.io/badge/license-MIT-00C853?style=for-the-badge" alt="License: MIT" />
  <img src="https://img.shields.io/badge/core-OpenJarvis-2962FF?style=for-the-badge" alt="Core: OpenJarvis" />
  <img src="https://img.shields.io/badge/gateway-OpenWA-546E7A?style=for-the-badge" alt="Gateway: OpenWA" />
  <img src="https://img.shields.io/badge/console-KRYNARA-212121?style=for-the-badge" alt="Console: KRYNARA" />
  <img src="https://img.shields.io/badge/model-qwen2.5:1.5b-AA00FF?style=for-the-badge" alt="Model: qwen2.5:1.5b" />
  <img src="https://img.shields.io/badge/hud-v4.0-8AF8FF?style=for-the-badge" alt="HUD: v4.0" />
  <img src="https://img.shields.io/badge/offline--first-212121?style=for-the-badge" alt="Offline-first" />
  <img src="https://img.shields.io/badge/status-ONLINE-00C853?style=for-the-badge" alt="Status: ONLINE" />
</p>

</div>

---

## ⚡ What is Krynara-OS?

Krynara-OS is a **local-first AI operating system** that turns a modest machine into a tactical command console: messaging across WhatsApp, Telegram, Instagram and Discord, a live OSINT world map, and a self-hosted AI core — all running on your own hardware, no cloud required.

| ⚡ Feature | 🛡️ Capability |
|-----------|---------------|
| 🧠 **Core (OpenJarvis)** | Local AI framework with 5 primitives — Intelligence, Engine, Agents, Tools, Memory. Serves a local LLM via Ollama (`qwen2.5:1.5b` for faster replies or `qwen2.5:3b`). |
| 📡 **Gateway (OpenWA)** | WhatsApp API gateway — REST API + dashboard, multi-session, SQLite mode, QR pairing, local telemetry and feed proxies. |
| 🖥️ **Console (KRYNARA)** | Dark OLED HUD (`#050A0E` / cyan `#8AF8FF`), glassmasonry panels, animated tactical UI. System Monitor v4.0. |
| 🌍 **World View** | Searchable 2D / 3D / satellite map with saved layers, GeoJSON drawing/export, OSRM driving directions, terrain relief, public GTFS-RT transit in supported regions, Open-Meteo wind vectors, NOAA satellite cloud and water-vapor imagery, RainViewer radar frames, solar day/night shading, 3D buildings, and live ADS-B, USGS, satellite, NASA fire, GDELT, weather and NOAA weather-alert overlays. |
| 💬 **Social Hub** | **KRYNARA WhatsApp** embedded — scan a QR, chat in the HUD. Plus Telegram / Instagram / Discord connectors. |
| 🗞️ **News & Conflict** | GDELT global events with country search, recommendations and a live mini-map. |
| 🔋 **Memory** | Persistent everywhere — IndexedDB in the console, SQLite in the gateway. Sessions survive restarts. |
| ✈️ **Offline-first** | Feeds degrade gracefully; the console keeps running without internet. |

### KRYNARA WhatsApp

The WhatsApp panel uses the linked WhatsApp session and local KRYNARA SQLite/media storage. It supports chat and message search, direct/group/channel filters, text replies, forwarding, reactions and deletion, attachment sending and downloads, group creation, typing indicators, and WhatsApp voice/video call links. Uploads are streamed to disk and support files up to 2 GB.

Direct WhatsApp voice/video calling and Status-story creation are not exposed by the current linked-device adapter; call links can be generated and shared instead. Availability of synced history and media depends on what WhatsApp provides to the linked session.

### AI Studio

The floating NEXUS assistant greets you when the Krynara console opens, listens on orb click or Ctrl + Space, and speaks concise replies. When a Groq key is configured, NEXUS uses Groq's `openai/gpt-oss-20b` with its server-side `browser_search` tool and a validated `control_os` function; the gateway requests a 350-token response with low reasoning effort. OS actions are restricted to Krynara's allowlists, and opening or closing Terminal still requires confirmation. If Groq is not configured or unavailable, NEXUS falls back to OpenJarvis, OpenRouter, and a supported local Ollama model. OpenJarvis remains configured with calculator, reasoning, and read-only web-search tools; its shell, code-execution, file-write, and MCP tools are not enabled for NEXUS. For faster local replies, install `qwen2.5:1.5b`; Nova prefers it when installed and otherwise uses an installed supported model such as `qwen2.5:3b`. Pull it with `ollama pull qwen2.5:1.5b`. The **FREE-SEARCH // TAVILY + LLAMA - Perplexity Clone 🌐 FREE** option searches Tavily and summarizes results with NVIDIA. Add keys through **AI Studio → API KEYS** or configure server-side variables in the repository-root `.env.local`, `.env`, or `gateway/.env.local`: `NVIDIA_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, and `TAVILY_API_KEY`. Use [.env.local.example](./.env.local.example) as the template for a root `.env.local`. Browser-entered keys stay in that browser's local storage and provider requests go through the local gateway. Do not use `VITE_`-prefixed provider secrets because Vite embeds those values in browser bundles. If NVIDIA's account inference route is unavailable, AI Studio falls back to local Ollama; Tavily search still returns the retrieved answer or source text.

#### Activate OpenJarvis for NEXUS

OpenJarvis runs natively alongside the normal Krynara launcher—Docker is not required. Install Python 3.13, [uv](https://docs.astral.sh/uv/getting-started/installation/) (for example, `winget install --id astral-sh.uv -e`), and [Ollama for Windows](https://ollama.com/download/windows), then check that the small Qwen model is present:

```powershell
ollama list
# Only if qwen2.5:1.5b is missing:
ollama pull qwen2.5:1.5b
npm start
```

On first start, the launcher uses the committed OpenJarvis lockfile and installs only the core plus server dependencies into `data/openjarvis/venv`, with its download cache under `data/openjarvis/uv-cache` on the repository drive (about 230 MB for the current Python 3.13 setup). It starts the OpenJarvis API on `127.0.0.1:8000`; no model download is needed if `ollama list` already shows the model. Open Krynara at `http://localhost:5173` and use the floating NEXUS orb (or **Ctrl + Space**)—OpenJarvis is NEXUS's backend, not a separate Krynara sidebar page. If Krynara is already running, restart it once with `STOP-KRYNARA.bat` and `npm start` so the updated launcher starts OpenJarvis. Stop Krynara with `STOP-KRYNARA.bat`; only launcher-owned OpenJarvis and Ollama processes are stopped, so an Ollama service that was already running stays up. If OpenJarvis fails to initialize, Krynara continues with its configured model fallbacks and logs the startup issue. Its NEXUS config is [nexus.toml](./core/configs/openjarvis/nexus.toml); OS actions remain validated by Krynara, with confirmation for external actions.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U[User Devices] --> C[Console / KRYNARA HUD]
    C --> G[Gateway / OpenWA]
    C --> K[Core / OpenJarvis]
    G --> WA[WhatsApp]
    G --> TG[Telegram]
    G --> DC[Discord]
    G --> IG[Instagram]
    C --> O[OSINT Feeds / ADS-B · USGS · GDELT · Satellites]
    K --> LLM[qwen2.5:1.5b / qwen2.5:3b · Ollama]
    G --> DB[(SQLite Persistence)]
```

---

## 🧰 Tech Stack

<p>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-000000?style=flat-square&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/MapLibre-29B6F6?style=flat-square" alt="MapLibre GL" />
  <img src="https://img.shields.io/badge/Baileys-25D366?style=flat-square" alt="Baileys" />
  <img src="https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Ollama-6D28D9?style=flat-square" alt="Ollama" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
</p>

---

## 🚀 Quick Start

```bash
git clone https://github.com/emmadleo9/Krynara-OS.git
cd Krynara-OS
npm run start        # one coordinator boots gateway (2785) + console (5173)
# Windows: run "MASTER START Krynara-OS V.04.bat"
```

Then open **http://localhost:5173** — the KRYNARA HUD. `npm start` and the Windows master launcher start the gateway first and wait for its API health check to pass before starting the console. The Windows master launcher checks Node.js and dependencies and builds OpenWA only when needed. Repeated starts reuse the existing healthy stack rather than creating duplicate servers; optional local AI services start after the gateway and console are healthy. Use `npm run dev` for source development with Vite, which transforms lazy-loaded modules on demand. Use [STOP-KRYNARA.bat](./STOP-KRYNARA.bat) to stop launcher-owned processes. The gateway stays on its internal port and the console proxies `/api`, `/gateway`, and `/v1` through the console origin. Pair KRYNARA WhatsApp from the Social Hub by scanning the QR with your phone.

The Windows master launcher and `npm run start` use the same local gateway + console stack. Do not start the Docker Compose stack at the same time: it publishes conflicting gateway/console ports and is a separate deployment configuration.

---

## 📁 Repo Layout

```
Krynara-OS/
├── /core       OpenJarvis — local-first AI core
├── /gateway     OpenWA + KRYNARA feeds — local API gateway
├── /console     KRYNARA — dark OLED HUD console
├── /_ref_map    OSIRIS reference — map and public-feed patterns (not runtime)
├── /_refs       Vendored open-source references (jarvis, openwa, bspui, map)
├── /scripts     Startup and utility scripts
└── README.md
```

Console routes (`/` Dashboard, `/world` World View, `/weather` Weather Intel, `/feeds` News & Conflict, `/social` Social Hub, `/whatsapp` KRYNARA WhatsApp, `/youtube` Krynara YouTube, `/task-distribution` Task Distribution host, `/task-distribution/worker` Task Distribution worker, `/scopes` Scopes & Radars, `/devices` My Devices, `/time` World Clock, `/ai-studio` AI Studio, `/settings` Settings, `/diagnostics` Diagnostics).

### Krynara YouTube

Krynara YouTube is a lightweight video search and playback app. Search uses a YouTube Data API v3 key configured in Settings → API Connections (enable YouTube Data API v3 for that key). Results and thumbnails load before playback; the privacy-enhanced YouTube player is mounted only after selecting a video and is removed when the app is closed. Saved and recently played videos stay in this browser's local storage. NEXUS can open the app, search, play a YouTube URL/ID, or request a Groq summary. Summary notes are topic/title-only unless transcript text is provided to the summary endpoint; Krynara does not fetch or claim to watch video transcripts.

### Task Distribution

Open `/task-distribution` on the host computer and `/task-distribution/worker` on each worker device using the same console address. The host sends test numbers over the gateway WebSocket at `/ws/task-distribution`; worker browsers calculate primality and send results back. Service start/stop and connected worker count are available in Settings. For a phone on the same local network, use the computer's LAN IP and console port (default `5173`).

### Adaptive performance

Open Settings → **Performance // Hardware Tier** to select Auto, Lite, Balanced, or Ultra. Auto estimates a tier from device memory and processor cores. Lite reduces visual effects and updates system telemetry every 8 seconds; Balanced uses moderate glass, a sparse starfield, and subtle silver-blue sidebar highlights with 3-second polling; Ultra enables high-saturation glass, layered panel depth, sidebar glows that fade from moon-silver to gold on hover, animated Moonlight sky effects, and 750ms system telemetry polling. Use **OPEN SIDEBAR / CLOSE SIDEBAR** to expand or hide the desktop navigation; it animates in Balanced and Ultra and changes immediately in Lite. On narrow screens, use the menu button. The horizontal control at the bottom pans the interface when content extends beyond the visible width.

---

## 📜 License

MIT — see [LICENSE](LICENSE).

---

Built with open-source. See CREDITS.md for licenses.

---

<div align="center">
<i>Krynara-OS · personal OS that grows with you · status: ONLINE</i><br/>
<img src="https://img.shields.io/badge/KRYNARA-PERSONAL%20OS-8AF8FF?style=for-the-badge" alt="KRYNARA Personal OS" />
</div>
