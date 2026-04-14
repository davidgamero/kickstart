import type { APIConnectorRegistry, ConfigurableConnector } from '@kickstart/core';
import { createMsalTokenProvider } from './msal-token-provider';
import { createGitHubTokenProvider } from './github-token-provider';
import { isMsalConfigured } from './msal-config';
import { isGitHubOAuthConfigured } from './github-device-flow';

export interface AuthStatus {
  azure: 'configured' | 'unconfigured';
  github: 'configured' | 'unconfigured';
}

export function bootstrapAuth(registry: APIConnectorRegistry): AuthStatus {
  const status: AuthStatus = {
    azure: 'unconfigured',
    github: 'unconfigured',
  };

  if (isMsalConfigured()) {
    const msalProvider = createMsalTokenProvider();
    if (msalProvider) {
      const arm = registry.getConfigurable('azure-arm');
      if (arm) {
        (arm as ConfigurableConnector).setTokenProvider(msalProvider);
        status.azure = 'configured';
      }
    }
  }

  if (isGitHubOAuthConfigured()) {
    const ghProvider = createGitHubTokenProvider();
    if (ghProvider) {
      const gh = registry.getConfigurable('github');
      if (gh) {
        (gh as ConfigurableConnector).setTokenProvider(ghProvider);
        status.github = 'configured';
      }
    }
  }

  return status;
}
