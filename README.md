# Kickstart

**AI-guided onboarding for deploying apps to AKS Automatic.**

Kickstart helps developers go from "I have an app" to "it's running on Azure" through a guided conversation. It frames AKS Automatic as a scalable app platform — no Kubernetes knowledge required.

🌐 **Live app:** [kickstart.aks.azure.sabbour.me](https://kickstart.aks.azure.sabbour.me)
📖 **Docs:** [sabbour.github.io/kickstart](https://sabbour.github.io/kickstart/)
🎮 **Playground:** [/?playground](https://kickstart.aks.azure.sabbour.me/?playground) — Explore the A2UI component library and demo scenarios

## Features

- **AI-guided landing page** — Track cards, framework pills, and an ✨ inspiration button that generates app ideas via AI
- **A2UI component system** — 16 custom components + Fluent UI 2 styled vendor catalog, rendered from structured JSON returned by the LLM
- **Component playground** — Interactive sidebar-navigated demo surface (https://kickstart.aks.azure.sabbour.me/?playground) for exploring A2UI components, scenarios, and questionnaire flows
- **Fat A2UI components** — Azure and GitHub login cards, resource pickers, and action buttons with real API integration, in-memory token storage, and operation allowlisting
- **LLM function calling** — Tool system enables the LLM to directly query Azure resources, GitHub repos, and web content
- **ServiceConnector & ServicePack patterns** — Declarative auth requirements, kit lifecycle hooks, and dependency validation for seamless Azure/GitHub integration
- **CORS proxy security** — Private IP filtering, redirect validation, and hostname allowlisting for safe cross-origin API calls
- **Action system** — Unified button action pipeline with `/api/action` endpoint for component-driven interactions
- **Express API** — Streaming conversation proxy, code generation (Codex), CORS proxies for ARM/GitHub/Pricing APIs
- **MCP server** — IDE integration for VS Code Copilot and Claude Code via `@kickstart/mcp-server`
- **Monorepo** — `packages/core` (engine), `packages/web` (React 19 + Vite 6), `packages/mcp-server` (MCP tools)

## Two Surfaces, One Engine

| Surface | How it works | LLM |
|---------|-------------|-----|
| **Web Portal** | Standalone Express server (Docker or local) | Azure OpenAI (hosted or user-provided) |
| **IDE (MCP)** | MCP server for VS Code and Claude Code | User's own LLM |

Both surfaces share `@kickstart/core` — the conversation engine, A2UI component catalog, prompt system, and code generators.

## Quick Start

### Option 1: Docker (fastest)

```bash
docker build -t kickstart .
docker run -p 4280:4280 kickstart
```

Open [http://localhost:4280](http://localhost:4280). The app runs in **demo mode** — no credentials needed.

To enable the AI conversation engine, pass Azure OpenAI credentials:

```bash
docker run -p 4280:4280 \
  -e AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com \
  -e AZURE_OPENAI_API_KEY=<key> \
  -e AZURE_OPENAI_DEPLOYMENT=gpt-4o \
  kickstart
```

### Option 2: Local standalone server

**Prerequisites:** Node.js 22+ (20 works too), npm 10+

```bash
npm install
npm run build:standalone   # builds core → frontend → server
npm run server:start       # serves on http://localhost:4280
```

To enable the AI engine, set env vars before starting:

```bash
export AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com
export AZURE_OPENAI_API_KEY=<key>
export AZURE_OPENAI_DEPLOYMENT=gpt-4o
npm run server:start
```

### Option 3: Local dev (HMR)

**Prerequisites:** Node.js 22+ (20 works too), npm 10+

```bash
npm install
npm run dev    # builds core + server, starts Vite HMR + Express API on :4280
```

Open [http://localhost:4280](http://localhost:4280). Frontend changes hot-reload via Vite; API changes require restarting.

### Option 4: Dev Container

Open the repo in a GitHub Codespace or VS Code with the [Dev Containers extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers):

1. **GitHub Codespace:** Click **Code → Codespaces → New codespace** on the repo page
2. **VS Code:** Open the repo folder, then **Ctrl+Shift+P → Dev Containers: Reopen in Container**

### Run MCP server (IDE)

```bash
npm run build
node packages/mcp-server/dist/index.js
```

Then configure your MCP client (VS Code or Claude Code) to connect to the server.

## Configuration

All env vars are optional — the app runs in demo mode without any of them.

### LLM (server-side, runtime)

| Variable | Description |
|---|---|
| `AZURE_OPENAI_ENDPOINT` | Azure OpenAI resource endpoint (e.g. `https://myresource.openai.azure.com`) |
| `AZURE_OPENAI_API_KEY` | API key for the Azure OpenAI resource |
| `AZURE_OPENAI_DEPLOYMENT` | Deployment name (e.g. `gpt-4o`) |

Users can also provide their own LLM credentials at runtime via the gear icon in the top bar (Settings → LLM). This supports Azure OpenAI, Azure AI Foundry, and Azure AI Foundry Serverless endpoints.

### Azure ARM auth (build-time, optional)

Enables real Azure resource browsing (subscriptions, resource groups, AKS clusters) through the Azure login card. Requires an [Azure AD App Registration](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app).

| Variable | Description |
|---|---|
| `VITE_AZURE_CLIENT_ID` | App Registration client ID |
| `VITE_AZURE_TENANT_ID` | Tenant ID (omit for multi-tenant) |

App Registration requirements:
- **Redirect URI**: `http://localhost:4280/redirect.html` (type: SPA)
- **API permissions**: `Azure Service Management` → `user_impersonation` (delegated)

### GitHub auth (build-time, optional)

Enables real GitHub repo browsing and pull request creation through the GitHub login card. Requires a [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app).

| Variable | Description |
|---|---|
| `VITE_GITHUB_CLIENT_ID` | GitHub OAuth App client ID |

OAuth App settings:
- **Enable Device Flow** in the OAuth App settings
- No callback URL needed (device flow doesn't use one)

### Build with auth enabled

These are Vite build-time variables — set them before building the frontend:

```bash
export VITE_AZURE_CLIENT_ID=your-azure-client-id
export VITE_AZURE_TENANT_ID=your-tenant-id        # optional
export VITE_GITHUB_CLIENT_ID=your-github-client-id

npm run build:standalone
npm run server:start
```

Or with Docker:

```bash
docker build \
  --build-arg VITE_AZURE_CLIENT_ID=your-azure-client-id \
  --build-arg VITE_GITHUB_CLIENT_ID=your-github-client-id \
  -t kickstart .
```

## Playground

Open the A2UI playground at [**/?playground**](https://kickstart.aks.azure.sabbour.me/?playground) to build and preview A2UI components with AI. The playground provides an interactive sandbox for exploring the component catalog, testing scenarios, and previewing JSON-driven surfaces in real time — no backend required.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Shared core | TypeScript, npm workspaces |
| Web frontend | React 19, Vite 6, A2UI v0.9, Fluent UI 2 |
| Web API | Express 5 (standalone server) |
| Auth | MSAL.js (Azure AD), GitHub Device Code Flow |
| IDE integration | MCP SDK (`@modelcontextprotocol/sdk`) |
| AI | Azure OpenAI / Azure AI Foundry |
| Infrastructure | Docker, Bicep |
| CI/CD | GitHub Actions |
| Testing | Vitest (unit), Playwright (e2e) |

## Project Structure

```
packages/
  core/           Conversation engine, prompts, generators, connectors
  web/            React frontend + API
    src/           React app (components, hooks, services, A2UI catalog)
    src/auth/      MSAL + GitHub auth providers
    api/           API handlers (12 HTTP endpoints, Express-mounted)
    server/        Standalone Express server + adapter shim
    css/           Stylesheets (Fluent 2 theme, A2UI overrides)
    public/        Static assets (icons, favicon)
  mcp-server/     MCP server for IDE integration
infra/            Bicep templates
docs-site/        Docusaurus documentation site
```

## Documentation

📖 **Full docs:** [sabbour.github.io/kickstart](https://sabbour.github.io/kickstart/)

- **[Architecture](https://sabbour.github.io/kickstart/docs/architecture/overview)** — System design, A2UI integration, JSON envelope format
- **[Getting Started](https://sabbour.github.io/kickstart/docs/getting-started/local-setup)** — Local setup, project structure
- **[Custom Components](https://sabbour.github.io/kickstart/docs/components/custom-catalog)** — Kickstart A2UI catalog
- **[Contributing](./CONTRIBUTING.md)** — Dev setup, code style
- **[Development Guide](./DEVELOPMENT.md)** — Credentials, scripts, testing

## License

This project is licensed under the [MIT License](./LICENSE).
