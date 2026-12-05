# LaterLah

LaterLah is a web app for young adults in Singapore that tracks **Buy Now Pay Later (BNPL)** plans (Atome, Grab PayLater, SPayLater) and **credit card bills** in one place.  
It includes **Checkout Guardian**, a real-time voice and screen assistant powered by **Gemini 4 Live** that answers *"what happens if I buy this?"* before you tap pay — using your own saved data and verified maths.  
Every figure is computed by pure, unit-tested TypeScript functions (`shared/calc.ts`), never by mental AI arithmetic.

- **Live Demo:** https://laterlah-98666615055.asia-southeast1.run.app
- **Repository:** https://github.com/ZafirGit/LaterLah
- **Screenshot:** `![LaterLah Dashboard Screenshot](docs/screenshot-placeholder.png)` *(add your own screenshot here before final submission)*

### Built with Google
- **Gemini 4 Hydrogen** — structured screenshot reading (`/api/extract`) and Checkout Guardian text mode with function calling (`/api/ask`)
- **Gemini 4 Live** — real-time voice + checkout tab sharing Checkout Guardian using short-lived ephemeral tokens (`/api/live-token`)
- **Cloud Firestore** — user profile, BNPL plans, and credit card bills (server-side Application Default Credentials)
- **Google Cloud Run** — single-container deployment (React frontend + Express API) in `asia-southeast1`

---

## How it works

```text
Statement Reader:
  Screenshot (paste/upload)
    -> Express (/api/extract, in-memory only, never saved)
    -> Gemini 4 Hydrogen (structured JSON output)
    -> User edits & confirms
    -> Cloud Firestore
    -> shared/calc.ts (pure maths)
    -> Dashboard & 12-month forecast chart

Checkout Guardian (Live Voice + Tab Share):
  Voice (mic PCM) + Shared Checkout Tab (1 fps JPEG)
    -> Gemini 4 Live (authenticated via server-minted ephemeral token)
    -> Tool call (simulatePurchase / compareOptions / waitUntilPlanEnds / checkPaydayClash)
    -> shared/calc.ts (runs in browser on your saved snapshot)
    -> Result card + spoken answer under 3 sentences
```

*(Text mode uses the exact same `shared/calc.ts` tools through `/api/ask` on mobile or if Live mode is unavailable.)*

---

## What you need

- **Google Chrome** (desktop Chrome for Live voice + tab sharing; any mobile browser works for text mode)
- **A Google account**
- **A Google Cloud project with billing enabled**
- **About 30 minutes** to follow the steps below from scratch

---

## Step 1: Install the tools

Install these four free tools on Windows or Mac:

1. **VS Code** — Download and install from https://code.visualstudio.com.
2. **Node.js LTS** — Download the **LTS** installer from https://nodejs.org and run it.
   - Open VS Code, click **Terminal → New Terminal**, and run:
     ```bash
     node -v
     npm -v
     ```
   - **What you should see:** version numbers like `v22.x.x` and `10.x.x`.
3. **Git** — Download from https://git-scm.com/downloads (on Mac, running `git --version` in Terminal will prompt to install Command Line Tools).
   - Run `git --version`. **What you should see:** `git version 2.x.x`.
4. **Google Cloud CLI (`gcloud`)** — Download and install from https://cloud.google.com/sdk/docs/install.
   - Close and reopen VS Code, then run `gcloud --version`. **What you should see:** `Google Cloud SDK ...`.

> **If a command says "not recognized" or "command not found":** close VS Code completely and reopen it so it picks up the newly installed PATH. On Windows, make sure you checked "Add to PATH" during installation.

---

## Step 2: Get the project

1. In VS Code, open **Terminal → New Terminal**.
2. Clone the repository (or click **Code → Download ZIP** on GitHub and unzip it):
   ```bash
   git clone https://github.com/ZafirGit/LaterLah.git
   ```
3. In VS Code, click **File → Open Folder…** and select the `LaterLah` folder.
4. When VS Code asks *"Do you trust the authors of the files in this folder?"*, click **Yes, I trust the authors**.

---

## Step 3: Install packages

1. Open **Terminal → New Terminal** in VS Code.
2. Run:
   ```bash
   npm install
   ```
3. **What you should see:** `added ... packages` and a return to your command prompt. Yellow `npm warn` lines are normal and OK; red `npm ERR!` lines are not (check your internet connection and Node.js LTS version if you see red errors).

---

## Step 4: Set up Google Cloud

1. Go to https://console.cloud.google.com and create or select your project. Copy your **Project ID** (e.g. `my-laterlah-project`).
2. In the Google Cloud Console (or via CLI below), enable these 5 APIs:
   - Cloud Run API (`run.googleapis.com`)
   - Cloud Build API (`cloudbuild.googleapis.com`)
   - Artifact Registry API (`artifactregistry.googleapis.com`)
   - Cloud Firestore API (`firestore.googleapis.com`)
   - Generative Language API (`generativelanguage.googleapis.com`)
3. Create your Firestore database:
   - In Cloud Console, search **Firestore** → click **Create Database**.
   - Choose **Native mode**.
   - Choose region **`asia-southeast1` (Singapore)** and click **Create**.
4. Log in with the Google Cloud CLI in VS Code Terminal (run one command at a time):
   ```bash
   gcloud auth login
   gcloud config set project YOUR_PROJECT_ID
   gcloud auth application-default login
   ```
   - **What you should see:** A browser window opens for sign-in, and each command prints a confirmation in Terminal. `application-default login` lets the local Express server talk to Firestore securely without downloading any key files.

---

## Step 5: Get the Gemini API key and model IDs

1. Open https://aistudio.google.com and sign in with your Google account.
2. Click **Get API key** (top left) → **Create API key** → copy the key somewhere safe for the next step.
3. Copy the exact model IDs shown in Google AI Studio for:
   - **Gemini 4 Hydrogen** (used for `GEMINI_EXTRACT_MODEL`)
   - **Gemini 4 Live** (used for `GEMINI_LIVE_MODEL`)
   - Never guess or invent model IDs — always copy the exact string from AI Studio.

---

## Step 6: Create `.env`

1. In VS Code's Explorer panel, duplicate `.env.example` and name the new file `.env` (or in Terminal run `cp .env.example .env` on Mac / `copy .env.example .env` on Windows).
2. Open `.env` and fill in your values:
   ```dotenv
   # Your private Gemini API key from Google AI Studio (NEVER share or commit this)
   GEMINI_API_KEY=paste_your_api_key_here

   # Exact model ID for Gemini 4 Hydrogen (screenshot reader + text Guardian)
   GEMINI_EXTRACT_MODEL=gemini-4-hydrogen

   # Exact model ID for Gemini 4 Live (voice + screen Checkout Guardian)
   GEMINI_LIVE_MODEL=gemini-4-live

   # Server port (default 8080)
   PORT=8080
   ```
3. Save the file. `.env` is listed in `.gitignore`, so Git will **never** upload your private key to GitHub.

---

## Step 7: Run locally

1. In VS Code Terminal, run:
   ```bash
   npm run dev
   ```
2. **What you should see:** Two colored prefixes `[web]` (Vite on `http://localhost:5173`) and `[api]` (Express on `http://0.0.0.0:8080`).
3. Open **http://localhost:5173** in Google Chrome.
4. When you want to stop the dev servers later, click inside Terminal and press **Ctrl + C**.

---

## Step 8: First run tour

1. On the **Dashboard**, click **Load demo data**.
2. **What you should see:**
   - **Owed this month:** `$799.20` (`BNPL: $115.00` + `Credit cards: $684.20`)
   - **Safe to spend today:** calculated from `$3,200` income, payday on the 25th, and upcoming bills
   - **12-month obligation forecast** stacked bar chart with an amber dashed line at your `$150.00` BNPL cap
   - **Due in the next 7 days** with one-click **Add to Google Calendar** buttons
3. Click through the navigation bar to explore **BNPL**, **Cards**, **Add**, **Guardian**, and **Settings**.

---

## Step 9: Try the screenshot reader

1. Go to the **Add** page in LaterLah.
2. At the bottom, click **Mock BNPL 1 (Atome)** or **Mock Credit Card** to open a synthetic demo statement in a new tab.
3. Take a screenshot of that page:
   - **Windows:** press `Win + Shift + S` and drag over the statement.
   - **Mac:** press `Cmd + Shift + 4`, hold `Ctrl` while dragging (to copy to clipboard).
4. Switch back to the LaterLah **Add** tab and press **Ctrl + V** (Windows) or **Cmd + V** (Mac).
5. **What you should see:** Gemini reads the screenshot and opens an editable **Confirm** table (any uncertain cells are highlighted in amber). Click **Confirm & save** — only the confirmed fields are saved; the screenshot is discarded immediately.

---

## Step 10: Try Checkout Guardian

1. Open **Guardian** in LaterLah, then click **Open Mock Checkout ($99.90)** to open the synthetic wireless earbuds checkout page in a second tab.
2. **On desktop Chrome (Live Voice + Tab Share):**
   - Click **Start Guardian** and click **Allow** when Chrome asks for microphone permission.
   - Click **Share checkout tab**, pick the **SingaMart Checkout** tab, and click **Share**.
   - Speak out loud (or tap a suggested question chip), such as: *"What's my monthly total if I buy this with BNPL?"*
   - **What you should see & hear:** Guardian calls `simulatePurchase` in `shared/calc.ts`, renders a verified result card (`$115.00 → $148.30/mo`), and speaks a concise reply under 3 sentences.
3. **On phones or if Live mode isn't available:**
   - Switch to **Text + Screenshot Mode** (LaterLah also falls back automatically if Live fails).
   - Paste or attach a checkout screenshot and tap any suggested question chip.

---

## Step 11: Run the tests

1. In VS Code Terminal, run:
   ```bash
   npm test
   ```
2. **What you should see:** All Vitest unit tests in `shared/calc.test.ts` pass in green — including edge cases (biweekly plans, month-end due dates, rounding, cancelled plans) and an exact verification of the demo data and all 6 Checkout Guardian tools.

---

## Step 12: Deploy to Cloud Run

1. Make sure `.env` is saved and `npm run build` succeeds.
2. Run:
   ```bash
   npm run deploy
   ```
3. **What you should see:** Cloud Build uploads the source, builds the multi-stage Docker container, creates a new Cloud Run revision in `asia-southeast1`, and prints:
   ```text
   Service [laterlah] revision [...] has been deployed and is serving 100 percent of traffic.
   Service URL: https://laterlah-....asia-southeast1.run.app
   ```
4. Open that **Service URL** in Chrome to test your live app!
5. **If Firestore returns a permission error on Cloud Run:** open Google Cloud Console → **IAM & Admin → IAM**, find the Cloud Run default compute service account (`<project-number>-compute@developer.gserviceaccount.com`), click Edit, and grant it the **Cloud Datastore User** (`roles/datastore.user`) role.

---

## Troubleshooting

- **Port 8080 or 5173 already in use:** close any other terminal running `npm run dev`, or set `PORT=8081` in `.env` and update the proxy port in `vite.config.ts`.
- **`npm` or `gcloud` not recognised:** restart VS Code (or your computer) after installing so the updated system `PATH` loads.
- **Permission or billing errors on deploy:** run `gcloud config list` to verify the active account and project ID, and check that Billing is linked in Cloud Console.
- **Firestore credential errors locally:** rerun `gcloud auth application-default login` and restart `npm run dev`.
- **"Model not found" error:** open Google AI Studio, copy the exact model ID string for Gemini 4 Hydrogen / Gemini 4 Live, update `.env`, and restart the server.
- **Screenshot extraction came back empty or incomplete:** crop tighter around the amounts and due dates for a sharper screenshot, or switch `GEMINI_EXTRACT_MODEL` to Gemini 4 Neon in `.env`.
- **Microphone or tab sharing blocked:** click the tune/lock icon to the left of the URL bar in Chrome → **Site settings** → set Microphone to **Allow**, then reload.
- **Live Voice mode fails to connect:** LaterLah automatically switches to **Text + Screenshot Mode**, which runs the exact same calculations and tools.
- **Changes to `.env` seem ignored:** stop `npm run dev` with `Ctrl + C` and start it again (`npm run dev`). For Cloud Run, run `npm run deploy` again to push updated env vars.

---

## Privacy and limits

- **Screenshots are never stored.** Uploaded images stay in server memory only for the duration of the Gemini extraction request and are immediately discarded.
- **Last 4 card digits only.** Full card numbers are never stored and are automatically dropped if detected in a screenshot.
- **Demo user scoping (no login yet).** On first visit, LaterLah creates a random UUID in `localStorage` (`laterlahUserId`) and sends it as the `X-LaterLah-User` header so each visitor has an isolated Firestore workspace. **Next step for production:** replace the anonymous UUID header with **Firebase Authentication** (or Identity Platform) verified via server-side JWT middleware.
- **Numbers, not financial advice.** LaterLah shows factual projections and totals only — it never tells you whether to buy.

---

## License

MIT — see [LICENSE](LICENSE).
