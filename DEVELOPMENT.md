# Development Guide

Local development setup for the Kickstart monorepo.

## Prerequisites

- **Node.js 22+** (20 works too) — [Download](https://nodejs.org/)
- **npm 10+** — comes with Node.js

That's it. No global tools needed.

## Quick Start

### Dev mode (recommended)

```bash
npm install
npm run dev
```

Open [http://localhost:4280](http://localhost:4280). Vite HMR for frontend changes, Express API on the same port. The app runs in **demo mode** by default — no credentials needed.

### Production build

```bash
npm install
npm run build:standalone
npm run server:start
```

Open [http://localhost:4280](http://localhost:4280). The app runs in **demo mode** by default — no credentials needed. The conversation engine, Azure resources, and GitHub repos all return stub data.

### Docker

```bash
docker build -t kickstart .
docker run -p 4280:4280 kickstart
```

Image is ~284 MB (node:22-alpine + Express + frontend assets).

### Dev Container

Open the repo in a **GitHub Codespace** or **VS Code Dev Container**:

1. **Codespace:** Click **Code → Codespaces → New codespace** on the GitHub repo page
2. **VS Code:** Open the repo folder, then **Ctrl+Shift+P → Dev Containers: Reopen in Container**

The container installs dependencies, builds packages, and starts the dev server automatically.

## Configure Azure OpenAI (LLM)

Set these environment variables before starting the server to enable the AI conversation engine:

```bash
export AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com
export AZURE_OPENAI_API_KEY=<key>
export AZURE_OPENAI_DEPLOYMENT=gpt-4o
npm run server:start
```

With Docker:

```bash
docker run -p 4280:4280 \
  -e AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com \
  -e AZURE_OPENAI_API_KEY=<key> \
  -e AZURE_OPENAI_DEPLOYMENT=gpt-4o \
  kickstart
```

Users can also provide their own LLM credentials at runtime via the **gear icon** in the top bar, which supports Azure OpenAI, Azure AI Foundry, and Azure AI Foundry Serverless endpoints.

## Configure Azure ARM Auth (optional)

Enables real Azure resource browsing (subscriptions, resource groups, AKS clusters). Requires an Azure AD App Registration.

### 1. Create an App Registration

1. Go to [Azure Portal → App registrations → New registration](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade)
2. Name: `Kickstart Local` (or anything)
3. Supported account types: pick your preference
4. **Redirect URI**: type **SPA**, value `http://localhost:4280/redirect.html`
5. Click **Register**
6. Copy the **Application (client) ID** — this is your `VITE_AZURE_CLIENT_ID`
7. Copy the **Directory (tenant) ID** — this is your `VITE_AZURE_TENANT_ID` (optional, omit for multi-tenant)

### 2. Add API permissions

1. Go to **API permissions → Add a permission**
2. Select **Azure Service Management**
3. Check **user_impersonation** (Delegated)
4. Click **Add permissions**
5. If you see "Admin consent required" and you're not a tenant admin, ask your admin to grant consent — or use a personal Azure account where you're the admin

### 3. Build with the client ID

```bash
export VITE_AZURE_CLIENT_ID=<your-client-id>
export VITE_AZURE_TENANT_ID=<your-tenant-id>  # optional
npm run build:standalone
npm run server:start
```

Now the **Azure login card** in the app will use real MSAL popup auth instead of stub data.

## Configure GitHub Auth (optional)

Enables real GitHub repo browsing and pull request creation via the GitHub Device Code flow.

### 1. Create a GitHub OAuth App

1. Go to [GitHub → Settings → Developer settings → OAuth Apps → New OAuth App](https://github.com/settings/applications/new)
2. Application name: `Kickstart Local`
3. Homepage URL: `http://localhost:4280`
4. Authorization callback URL: `http://localhost:4280` (not actually used for device flow)
5. Click **Register application**
6. Copy the **Client ID** — this is your `VITE_GITHUB_CLIENT_ID`
7. Under the app settings, check **Enable Device Flow**

### 2. Build with the client ID

```bash
export VITE_GITHUB_CLIENT_ID=<your-client-id>
npm run build:standalone
npm run server:start
```

Now the **GitHub login card** will show a real device code and poll for authorization.

## Running Just the Frontend

If you're working on React components and don't need the API:

```bash
npm run dev:vite
```

This starts the Vite dev server at **http://localhost:5173** with hot module replacement (HMR). The app detects the API is unavailable and falls back to demo mode automatically.

## Running Tests

### Unit / integration tests (vitest)

```bash
npm test
```

### End-to-end tests (Playwright)

```bash
npm run test:e2e        # headless
npm run test:e2e:ui     # with UI
```

## npm Scripts Reference

| Script | Description |
|--------|-------------|
| `npm run dev` | Full-stack dev server (Vite HMR + Express API on :4280) |
| `npm run dev:vite` | Vite dev server only (HMR, port 5173) |
| `npm run build:standalone` | Build core → frontend → standalone server |
| `npm run server:start` | Start standalone Express server (port 4280) |
| `npm run server:build` | Build just the server bundle |
| `npm run build` | Build all packages (workspaces) |
| `npm run api:build` | Build core + API only |
| `npm test` | Unit/integration tests (vitest) |
| `npm run test:e2e` | Playwright E2E tests |
| `npm run lint` | ESLint across all TypeScript packages |

## Project Structure

```
packages/
├── core/              # TypeScript conversation engine + connectors
├── web/               # React 19 + Vite 6 frontend
│   ├── api/           # API handlers (12 HTTP endpoints)
│   ├── server/        # Standalone Express server
│   │   ├── adapter.ts     # Express ↔ Azure Functions shim
│   │   ├── index.ts       # Server entry point
│   │   └── esbuild.config.mjs
│   ├── src/
│   │   ├── auth/          # MSAL + GitHub auth providers
│   │   ├── catalog/       # Custom A2UI components
│   │   ├── components/    # Chat, FileEditor, Landing, Topbar
│   │   ├── contexts/      # React contexts (API, LLM, Theme, etc.)
│   │   ├── hooks/         # useA2UI, useChat, useStreaming
│   │   ├── services/      # API client, demo scenarios, virtual-fs
│   │   └── vendor/        # Vendored A2UI v0.9
│   ├── css/           # Stylesheets (Fluent 2, A2UI overrides)
│   └── public/        # Static assets (copied to dist/)
└── mcp-server/        # MCP server for IDE integration
```
