import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Avatar,
  Button,
  Caption1,
  Dialog,
  DialogSurface,
  DialogBody,
  DialogTitle,
  DialogContent,
  Spinner,
  tokens,
} from '@fluentui/react-components';
import { ThemeToggle } from './ThemeToggle';
import { LLMConfigCardContent } from '../catalog/components/LLMConfigCard';
import { useLLMConfig } from '../contexts/LLMConfigContext';
import { useAPIConnector } from '../contexts/APIConnectorContext';
import { isMsalConfigured } from '../auth/msal-config';
import { isGitHubOAuthConfigured } from '../auth/github-device-flow';
import { setDeviceCodeCallback } from '../auth/github-token-provider';
import type { AzureARMConnector, GitHubConnector, GitHubUser } from '@kickstart/core';

interface TopbarProps {
  onToggleSidebar: () => void;
  onNewSession: () => void;
  showSessionsToggle: boolean;
}

// ---- Auth Dialog ----

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  onAuthChange: () => void;
}

function AuthDialog({ open, onClose, onAuthChange }: AuthDialogProps) {
  const azureConnector = useAPIConnector('azure-arm') as AzureARMConnector | undefined;
  const githubConnector = useAPIConnector('github') as GitHubConnector | undefined;

  const [azureLoading, setAzureLoading] = useState(false);
  const [azureAuth, setAzureAuth] = useState(() => azureConnector?.isAuthenticated() ?? false);
  const [azureError, setAzureError] = useState<string>();

  const [ghLoading, setGhLoading] = useState(false);
  const [ghAuth, setGhAuth] = useState(() => githubConnector?.isAuthenticated() ?? false);
  const [ghUser, setGhUser] = useState<GitHubUser | null>(null);
  const [ghError, setGhError] = useState<string>();
  const [deviceCode, setDeviceCode] = useState<{ userCode: string; verificationUri: string } | null>(null);

  useEffect(() => {
    if (githubConnector?.isAuthenticated()) {
      githubConnector.getAuthenticatedUser().then(setGhUser).catch(() => {});
    }
  }, [githubConnector]);

  const handleAzureSignIn = async () => {
    if (!azureConnector) {
      setAzureAuth(true);
      onAuthChange();
      return;
    }
    setAzureLoading(true);
    setAzureError(undefined);
    try {
      await azureConnector.authenticate();
      setAzureAuth(azureConnector.isAuthenticated());
      onAuthChange();
    } catch (err) {
      setAzureError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setAzureLoading(false);
    }
  };

  const handleAzureSignOut = () => {
    setAzureAuth(false);
    setAzureError(undefined);
    onAuthChange();
  };

  const handleGitHubSignIn = async () => {
    if (!githubConnector) {
      setGhAuth(true);
      setGhUser({ login: 'stub-user', avatar_url: '', html_url: '', name: 'Stub User' });
      onAuthChange();
      return;
    }
    setGhLoading(true);
    setGhError(undefined);

    setDeviceCodeCallback((state) => {
      if (state) {
        setDeviceCode({ userCode: state.userCode, verificationUri: state.verificationUri });
      } else {
        setDeviceCode(null);
      }
    });

    try {
      await githubConnector.authenticate();
      if (githubConnector.isAuthenticated()) {
        setGhAuth(true);
        const user = await githubConnector.getAuthenticatedUser();
        setGhUser(user);
        onAuthChange();
      } else {
        setGhError('Authentication was not completed');
      }
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setGhLoading(false);
      setDeviceCode(null);
      setDeviceCodeCallback(() => {});
    }
  };

  const handleGitHubSignOut = () => {
    setGhAuth(false);
    setGhUser(null);
    setGhError(undefined);
    onAuthChange();
  };

  const sectionStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: '12px 0',
  };

  const dividerStyle: React.CSSProperties = {
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    margin: '4px 0',
  };

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => { if (!data.open) onClose(); }}>
      <DialogSurface style={{ maxWidth: '420px' }}>
        <DialogBody>
          <DialogTitle>Sign In</DialogTitle>
          <DialogContent>
            {/* Azure */}
            <div style={sectionStyle}>
              <div style={rowStyle}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                  <path d="M7.5 2L1 17h4.3l1.2-2.8h6.4L11 17h4.3L14 8.5 7.5 2z" fill="#0078d4" />
                </svg>
                <strong>Azure</strong>
                {azureAuth && (
                  <Caption1 style={{ color: tokens.colorPaletteGreenForeground1, marginLeft: 'auto' }}>
                    Connected
                  </Caption1>
                )}
              </div>
              {azureError && (
                <Caption1 style={{ color: tokens.colorPaletteRedForeground1 }}>{azureError}</Caption1>
              )}
              {azureAuth ? (
                <div style={rowStyle}>
                  <Avatar name="Azure User" size={24} color="brand" />
                  <Caption1>Signed in to Azure</Caption1>
                  <Button appearance="subtle" size="small" onClick={handleAzureSignOut} style={{ marginLeft: 'auto' }}>
                    Sign out
                  </Button>
                </div>
              ) : (
                <>
                  <Button
                    appearance="primary"
                    size="small"
                    onClick={handleAzureSignIn}
                    disabled={azureLoading}
                    icon={azureLoading ? <Spinner size="tiny" /> : undefined}
                  >
                    {azureLoading ? 'Signing in…' : 'Sign in to Azure'}
                  </Button>
                  {!azureConnector && (
                    <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                      Offline mode — will use stub data
                    </Caption1>
                  )}
                  {azureConnector && !isMsalConfigured() && (
                    <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                      Set VITE_AZURE_CLIENT_ID to enable
                    </Caption1>
                  )}
                </>
              )}
            </div>

            <div style={dividerStyle} />

            {/* GitHub */}
            <div style={sectionStyle}>
              <div style={rowStyle}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M10 1a9 9 0 0 0-2.84 17.54c.45.08.62-.2.62-.43v-1.52c-2.51.55-3.04-1.21-3.04-1.21a2.4 2.4 0 0 0-1-1.32c-.82-.56.06-.55.06-.55a1.89 1.89 0 0 1 1.38.93 1.92 1.92 0 0 0 2.63.75 1.93 1.93 0 0 1 .57-1.2c-2-.23-4.1-1-4.1-4.46a3.49 3.49 0 0 1 .93-2.42 3.25 3.25 0 0 1 .09-2.39s.76-.24 2.48.93a8.54 8.54 0 0 1 4.52 0c1.72-1.17 2.48-.93 2.48-.93a3.25 3.25 0 0 1 .09 2.39 3.49 3.49 0 0 1 .93 2.42c0 3.47-2.11 4.23-4.12 4.45a2.15 2.15 0 0 1 .61 1.67v2.48c0 .24.16.52.62.43A9 9 0 0 0 10 1z" />
                </svg>
                <strong>GitHub</strong>
                {ghAuth && (
                  <Caption1 style={{ color: tokens.colorPaletteGreenForeground1, marginLeft: 'auto' }}>
                    Connected
                  </Caption1>
                )}
              </div>
              {ghError && (
                <Caption1 style={{ color: tokens.colorPaletteRedForeground1 }}>{ghError}</Caption1>
              )}
              {ghAuth ? (
                <div style={rowStyle}>
                  <Avatar
                    image={ghUser?.avatar_url ? { src: ghUser.avatar_url } : undefined}
                    name={ghUser?.login ?? 'GitHub User'}
                    size={24}
                  />
                  <Caption1>{ghUser?.login ?? 'GitHub User'}</Caption1>
                  <Button appearance="subtle" size="small" onClick={handleGitHubSignOut} style={{ marginLeft: 'auto' }}>
                    Sign out
                  </Button>
                </div>
              ) : ghLoading && deviceCode ? (
                <div style={{ textAlign: 'center', padding: '8px', background: tokens.colorNeutralBackground3, borderRadius: '6px' }}>
                  <Caption1>
                    Go to{' '}
                    <a href={deviceCode.verificationUri} target="_blank" rel="noopener noreferrer"
                      style={{ color: tokens.colorBrandForeground1 }}>
                      {deviceCode.verificationUri}
                    </a>
                  </Caption1>
                  <div style={{
                    fontFamily: 'monospace', fontSize: '20px', fontWeight: 700,
                    letterSpacing: '0.15em', color: tokens.colorBrandForeground1,
                    padding: '6px 0', userSelect: 'all',
                  }}>
                    {deviceCode.userCode}
                  </div>
                  <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                    Enter this code, then wait…
                  </Caption1>
                  <div style={{ marginTop: '6px' }}>
                    <Spinner size="tiny" />
                  </div>
                </div>
              ) : (
                <>
                  <Button
                    appearance="primary"
                    size="small"
                    onClick={handleGitHubSignIn}
                    disabled={ghLoading}
                    icon={ghLoading ? <Spinner size="tiny" /> : undefined}
                  >
                    {ghLoading ? 'Requesting code…' : 'Sign in with GitHub'}
                  </Button>
                  {!githubConnector && (
                    <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                      Offline mode — will use stub data
                    </Caption1>
                  )}
                  {githubConnector && !isGitHubOAuthConfigured() && (
                    <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
                      Set VITE_GITHUB_CLIENT_ID to enable
                    </Caption1>
                  )}
                </>
              )}
            </div>
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

// ---- Topbar ----

export function Topbar({ onToggleSidebar, showSessionsToggle }: TopbarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const { configId } = useLLMConfig();

  const azureConnector = useAPIConnector('azure-arm') as AzureARMConnector | undefined;
  const githubConnector = useAPIConnector('github') as GitHubConnector | undefined;

  const [authState, setAuthState] = useState<{
    azure: boolean;
    github: boolean;
    ghUser: GitHubUser | null;
  }>({
    azure: azureConnector?.isAuthenticated() ?? false,
    github: githubConnector?.isAuthenticated() ?? false,
    ghUser: null,
  });

  const refreshAuth = useCallback(() => {
    const azure = azureConnector?.isAuthenticated() ?? false;
    const github = githubConnector?.isAuthenticated() ?? false;
    setAuthState((prev) => ({ ...prev, azure, github }));
    if (github && githubConnector) {
      githubConnector.getAuthenticatedUser().then((u) => {
        setAuthState((prev) => ({ ...prev, ghUser: u }));
      }).catch(() => {});
    }
  }, [azureConnector, githubConnector]);

  const mountedRef = useRef(false);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      refreshAuth();
    }
  }, [refreshAuth]);

  const isSignedIn = authState.azure || authState.github;
  const avatarName = authState.ghUser?.login ?? (authState.azure ? 'Azure User' : undefined);
  const avatarSrc = authState.ghUser?.avatar_url || undefined;

  return (
    <header className="topbar" role="banner">
      <a className="topbar-brand" href="#/" aria-label="Kickstart — home">
        <span>Kickstart your app ideas on Azure</span>
      </a>
      <div className="topbar-actions">
        {showSessionsToggle && (
          <button
            id="topbar-sessions-toggle"
            className="topbar-btn"
            aria-label="Toggle sessions"
            title="Sessions"
            onClick={onToggleSidebar}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
              <path d="M3 4h14v1.5H3V4zm0 4h14v1.5H3V8zm0 4h10v1.5H3V12z" />
            </svg>
          </button>
        )}
        <button
          className="topbar-btn"
          aria-label="LLM Settings"
          title="LLM Settings"
          onClick={() => setSettingsOpen(true)}
          style={{ position: 'relative' }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
            <path d="M11.03 2.59a1.5 1.5 0 0 0-2.06 0L3.59 7.97A1.5 1.5 0 0 0 3 9.12V16.5A1.5 1.5 0 0 0 4.5 18h4a.5.5 0 0 0 .5-.5V14a1 1 0 0 1 1-1h0a1 1 0 0 1 1 1v3.5a.5.5 0 0 0 .5.5h4a1.5 1.5 0 0 0 1.5-1.5V9.12a1.5 1.5 0 0 0-.59-1.15l-5.38-5.38z" />
          </svg>
          {configId && (
            <span style={{
              position: 'absolute',
              top: '4px',
              right: '4px',
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              backgroundColor: '#0ea00e',
            }} />
          )}
        </button>
        <ThemeToggle />
        <button
          className="topbar-user"
          aria-label={isSignedIn ? 'Account' : 'Sign in'}
          onClick={() => setAuthOpen(true)}
        >
          {isSignedIn ? (
            <>
              {avatarSrc ? (
                <img className="topbar-avatar-img" src={avatarSrc} alt="" />
              ) : (
                <span className="topbar-avatar" style={{ backgroundColor: tokens.colorBrandBackground }}>
                  {(avatarName ?? '?')[0].toUpperCase()}
                </span>
              )}
              <span className="topbar-user-name">{avatarName}</span>
            </>
          ) : (
            <>
              <span className="topbar-avatar">?</span>
              <span>Sign in</span>
            </>
          )}
        </button>
      </div>

      <Dialog open={settingsOpen} onOpenChange={(_, data) => setSettingsOpen(data.open)}>
        <DialogSurface style={{ maxWidth: '480px' }}>
          <DialogBody>
            <DialogTitle>LLM Settings</DialogTitle>
            <DialogContent>
              <LLMConfigCardContent />
            </DialogContent>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <AuthDialog
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthChange={refreshAuth}
      />
    </header>
  );
}
