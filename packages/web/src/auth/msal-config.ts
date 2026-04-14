import { PublicClientApplication, type Configuration } from '@azure/msal-browser';

const AZURE_CLIENT_ID = import.meta.env.VITE_AZURE_CLIENT_ID ?? '';
const AZURE_TENANT_ID = import.meta.env.VITE_AZURE_TENANT_ID ?? '';

const authority = AZURE_TENANT_ID
  ? `https://login.microsoftonline.com/${AZURE_TENANT_ID}`
  : 'https://login.microsoftonline.com/common';

const msalConfig: Configuration = {
  auth: {
    clientId: AZURE_CLIENT_ID,
    authority,
    redirectUri: window.location.origin + '/redirect.html',
    postLogoutRedirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: 'sessionStorage',
  },
};

let msalInstance: PublicClientApplication | null = null;

export function isMsalConfigured(): boolean {
  return AZURE_CLIENT_ID.length > 0;
}

export async function getMsalInstance(): Promise<PublicClientApplication> {
  if (msalInstance) return msalInstance;
  msalInstance = new PublicClientApplication(msalConfig);
  await msalInstance.initialize();
  await msalInstance.handleRedirectPromise();
  return msalInstance;
}
