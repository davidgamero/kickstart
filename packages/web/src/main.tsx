import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { APIConnectorProvider } from './contexts/APIConnectorContext';
import { ArtifactProvider } from './contexts/ArtifactContext';
import { VirtualFSProvider } from './contexts/VirtualFSContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { LLMConfigProvider } from './contexts/LLMConfigContext';
import {
  registerKit,
  azureKit,
  githubKit,
  InMemoryArtifactStore,
  APIConnectorRegistry,
  AzureARMConnector,
  GitHubConnector,
  PricingConnector,
} from '@kickstart/core';
import { bootstrapAuth } from './auth/bootstrap-auth';

// Register integration kits at startup — auto-wires tools + connectors into
// their default registries so the engine can call them immediately.
// Note: registerKit is async to support lifecycle hooks, but built-in kits
// have no onActivate, so these resolve synchronously.
void registerKit(azureKit);
void registerKit(githubKit);

const registry = new APIConnectorRegistry();
registry.register(new AzureARMConnector());
registry.register(new GitHubConnector());
registry.register(new PricingConnector());

const authStatus = bootstrapAuth(registry);
if (authStatus.azure === 'configured') console.log('[auth] Azure ARM: MSAL configured');
if (authStatus.github === 'configured') console.log('[auth] GitHub: device flow configured');

const sessionArtifactStore = new InMemoryArtifactStore();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <LLMConfigProvider>
        <APIConnectorProvider registry={registry}>
          <ArtifactProvider store={sessionArtifactStore}>
            <VirtualFSProvider>
              <App />
            </VirtualFSProvider>
          </ArtifactProvider>
        </APIConnectorProvider>
      </LLMConfigProvider>
    </ThemeProvider>
  </React.StrictMode>
);
