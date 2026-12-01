# Kerajaan — Ragnarok Online 1 Prontera (2.5D HD-2D)

An authentic 2.5D HD-2D recreation of **Ragnarok Online 1's Capital City Prontera** built in Three.js and Vite, featuring official sprite animations, fixed isometric camera elevation, Octopath-style tilt-shift depth of field, real-time multiplayer, and high-performance crowd simulation.

🎮 **Live Deployment:** [https://kerajaan.web.app/](https://kerajaan.web.app/)  
📂 **Repository:** [https://github.com/ahadiihsan/kerajaan](https://github.com/ahadiihsan/kerajaan)

---

## ✨ Key Features

- **Official RO1 Arch Bishop & Blue Hair Sprite Sheets:**
  - 8-directional sprite atlas (80 composited frames: South, South-West, West, North-West, North, North-East, East, South-East).
  - Upright cylindrical billboarding (rotates on Y-axis with camera orbit, zero pitch tilt).
  - Authentic 8-beat walk cycles, standing idle, and sitting pose (`/sit` or `X`).
- **Iconic RO1 Visual Details:**
  - Classic 4-corner green targeting bracket cursor (`[  ]`) with snapping tile convergence.
  - Cyan battle HP gauge right under the character's feet.
  - Floating nametags, overhead speech bubbles, and emoji emote bubbles (`♥`, `!`, `?`, etc.).
  - Prontera Central Water Fountain centerpiece and merchant vending pushcarts with shop signboards.
- **Octopath Traveler Style HD-2D Presentation:**
  - Custom Dual-Pass Gaussian Blur Tilt-Shift post-processing lens.
  - Directional sunlight, warm street lanterns, and 2.5D contact drop shadows.
- **Prontera Crowd Simulation:**
  - High-performance InstancedMesh crowd supporting up to **1,000 players** locked at **75+ FPS**.
  - Dynamic density presets (`100`, `500`, `1,000` players) switchable in real time.
- **Multiplayer Architecture:**
  - Client networking in `src/multiplayer/MultiplayerManager.ts` with 20Hz state interpolation, speech bubbles, and chat.
  - In-game RO1 bottom-left chat window with channels and live online status.

---

## 🕹️ Controls

| Control | Action |
| :--- | :--- |
| **Left Click** | Move to tile (Authentic RO1 click-to-move with green cell targeting brackets) |
| **Right Click Drag** | Rotate horizontal camera orbit (fixed 37.2° isometric pitch elevation) |
| **Scroll Wheel** | Zoom camera in / out |
| **W, A, S, D** | Direct 8-directional character movement |
| **X / Insert** | Toggle sitting pose (`/sit`) |
| **Enter** | Focus in-game chat box to send messages or speech bubbles |

---

## 🛠️ Tech Stack

- **Renderer:** Three.js (WebGL)
- **Language:** TypeScript 5.7
- **Bundler:** Vite 6
- **Hosting & Analytics:** Firebase Hosting & Google Analytics (`kerajaan-app`)
- **Multiplayer Engine:** WebSockets (`ws`) / Firebase RTDB

---

## 🚀 Getting Started

### Prerequisites

- **Node.js 22+**
- **PostgreSQL** (14+) for accounts. Guests can play without it.

### Local Development

1. **Clone the repository:**
   ```bash
   git clone git@github.com:ahadiihsan/kerajaan.git
   cd kerajaan
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Postgres:**
   ```bash
   cp .env.example .env
   # edit DATABASE_URL and AUTH_SECRET
   createdb kerajaan
   ```
   The schema (`accounts`, `sessions`) is created automatically on server boot.
   If Postgres is unreachable the game still runs in guest-only mode.

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser. The Vite
   dev server also hosts the auth API (`/api/auth`) and multiplayer WebSocket (`/ws`).

### Production Build & Deployment

```bash
npm run build
npm run server   # standalone game + auth server on PORT (default 3030)
firebase deploy --only hosting
```

---

## 🔐 Accounts & Guests

Players choose how to enter before the world loads:

- **Guest** — play immediately with a generated name like `Traveler 4729`.
- **Register** — choose a username and password. Your username is your initial player name. Passwords are hashed with `scrypt`.
- **Sign in** — resume your account and saved player name.

Email is intentionally out of scope for now; accounts are identified by username
only. Sessions are stored server-side and passed to the game over the WebSocket
`?token=` query parameter, so the traveler you see in-world is the one you signed
in as.


### Admin role

Guests and registered accounts start as Players. To grant Admin access to an
existing account, run this SQL against the game's PostgreSQL database after the
account-role migration, using the account's username.

```sql
UPDATE accounts SET role = 'admin' WHERE username = 'your_username';
```

Reconnect to the game to see the Admin role. An Admin can select **Speed up
(2×)** once per shared construction after all wood has been delivered. To
revoke access, set the account's role back to `player`. The server checks the
current role and session when it receives a speed-up request.
