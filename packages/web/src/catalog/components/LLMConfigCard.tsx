import React, { useState } from 'react';
import { createReactComponent } from '../../vendor/a2ui/react/adapter';
import { z } from 'zod';
import { ActionSchema } from '../../vendor/a2ui/web_core/schema/common-types';
import {
  Body1Strong,
  Body2,
  Button,
  Card,
  CardHeader,
  Caption1,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useLLMConfig } from '../../contexts/LLMConfigContext';
import { createLLMConfig } from '../../services/api-client';

type ProviderType = 'azure-openai' | 'azure-foundry' | 'azure-serverless' | 'openai-compatible';

const PROVIDER_LABELS: Record<ProviderType, string> = {
  'azure-openai': 'Azure OpenAI',
  'azure-foundry': 'Azure AI Foundry',
  'azure-serverless': 'AI Foundry Serverless',
  'openai-compatible': 'OpenAI-Compatible',
};

const ENDPOINT_HINTS: Record<ProviderType, string> = {
  'azure-openai': 'https://your-resource.openai.azure.com',
  'azure-foundry': 'https://your-project.services.ai.azure.com',
  'azure-serverless': 'https://your-model.inference.ai.azure.com',
  'openai-compatible': 'http://localhost:4000/v1',
};

const DEPLOYMENT_HINTS: Record<ProviderType, string> = {
  'azure-openai': 'e.g. gpt-4o',
  'azure-foundry': 'e.g. gpt-4o (model name)',
  'azure-serverless': 'Not required',
  'openai-compatible': 'e.g. gpt-4o',
};

const LLMConfigCardApi = {
  name: 'LLMConfigCard',
  schema: z.object({
    onSave: ActionSchema.optional(),
    onClear: ActionSchema.optional(),
  }).strict(),
};

const useStyles = makeStyles({
  root: {
    marginTop: tokens.spacingVerticalS,
    marginBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    width: '100%',
  },
  connectedInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
  },
  infoCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    flex: '1',
  },
  statusDot: {
    width: '8px',
    height: '8px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorPaletteGreenBackground3,
    display: 'inline-block',
    marginRight: tokens.spacingHorizontalXS,
  },
  detailSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    marginTop: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalS,
    borderTopWidth: tokens.strokeWidthThin,
    borderTopStyle: 'solid',
    borderTopColor: tokens.colorNeutralStroke2,
  },
  actions: {
    display: 'flex',
    gap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalS,
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    marginTop: tokens.spacingVerticalS,
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
  },
  input: {
    width: '100%',
    paddingLeft: '8px',
    paddingRight: '8px',
    paddingTop: '6px',
    paddingBottom: '6px',
    borderRadius: tokens.borderRadiusMedium,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: tokens.colorNeutralStroke1,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    outlineStyle: 'none',
    boxSizing: 'border-box',
  },
  providerPicker: {
    display: 'flex',
    gap: tokens.spacingHorizontalXS,
    flexWrap: 'wrap',
  },
});

export function LLMConfigCardContent({ onSave, onClear }: { onSave?: () => void; onClear?: () => void }) {
  const classes = useStyles();
  const llmConfig = useLLMConfig();

  const [providerType, setProviderType] = useState<ProviderType>('azure-openai');
  const [endpoint, setEndpoint] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [chatDeployment, setChatDeployment] = useState('');
  const [codexDeployment, setCodexDeployment] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const handleSave = async () => {
    setLoading(true);
    setError(undefined);
    try {
      const result = await createLLMConfig({
        endpoint: endpoint.trim(),
        apiKey: apiKey.trim(),
        chatDeployment: chatDeployment.trim() || undefined,
        codexDeployment: providerType === 'azure-openai' ? (codexDeployment.trim() || undefined) : undefined,
        model: chatDeployment.trim() || undefined,
      });
      llmConfig.setConfig({
        configId: result.configId,
        provider: result.provider,
        model: result.model,
        endpoint: endpoint.trim(),
      });
      setApiKey('');
      onSave?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    llmConfig.clearConfig();
    setEndpoint('');
    setApiKey('');
    setChatDeployment('');
    setCodexDeployment('');
    setError(undefined);
    onClear?.();
  };

  if (llmConfig.configId) {
    return (
      <Card className={classes.root}>
        <CardHeader
          header={<Body1Strong>LLM Provider</Body1Strong>}
          description={
            <Caption1>
              <span className={classes.statusDot} />
              Connected
            </Caption1>
          }
        />
        <div className={classes.connectedInfo}>
          <div className={classes.infoCol}>
            <Body2 style={{ fontWeight: 600 }}>{llmConfig.provider}</Body2>
            <Caption1>{llmConfig.model}</Caption1>
          </div>
        </div>
        <div className={classes.detailSection}>
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
            {llmConfig.endpoint}
          </Caption1>
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
            Config stored in memory only
          </Caption1>
        </div>
        <div className={classes.actions}>
          <Button appearance="subtle" size="small" onClick={handleClear}>
            Disconnect
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className={classes.root}>
      <CardHeader
        header={<Body1Strong>LLM Provider</Body1Strong>}
        description={<Caption1>Connect your LLM credentials</Caption1>}
      />
      {error && (
        <MessageBar intent="error" style={{ marginTop: tokens.spacingVerticalS }}>
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <div className={classes.form}>
        <div className={classes.field}>
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>Provider</Caption1>
          <div className={classes.providerPicker}>
            {(Object.keys(PROVIDER_LABELS) as ProviderType[]).map((key) => (
              <Button
                key={key}
                size="small"
                appearance={providerType === key ? 'primary' : 'subtle'}
                onClick={() => setProviderType(key)}
              >
                {PROVIDER_LABELS[key]}
              </Button>
            ))}
          </div>
        </div>

        <div className={classes.field}>
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>Endpoint URL</Caption1>
          <input
            className={classes.input}
            type="text"
            placeholder={ENDPOINT_HINTS[providerType]}
            value={endpoint}
            onChange={(e) => setEndpoint(e.target.value)}
          />
        </div>

        <div className={classes.field}>
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>API Key</Caption1>
          <input
            className={classes.input}
            type="password"
            placeholder="Enter your API key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>

        <div className={classes.field}>
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
            Chat Deployment / Model
          </Caption1>
          <input
            className={classes.input}
            type="text"
            placeholder={DEPLOYMENT_HINTS[providerType]}
            value={chatDeployment}
            onChange={(e) => setChatDeployment(e.target.value)}
            disabled={providerType === 'azure-serverless'}
          />
        </div>

        {providerType === 'azure-openai' && (
          <div className={classes.field}>
            <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
              Codex Deployment (optional)
            </Caption1>
            <input
              className={classes.input}
              type="text"
              placeholder="e.g. gpt-5.3-codex"
              value={codexDeployment}
              onChange={(e) => setCodexDeployment(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className={classes.actions}>
        <Button
          appearance="primary"
          onClick={handleSave}
          disabled={loading || !endpoint.trim() || !apiKey.trim()}
          icon={loading ? <Spinner size="tiny" /> : undefined}
        >
          {loading ? 'Connecting\u2026' : 'Connect'}
        </Button>
      </div>
    </Card>
  );
}

export const LLMConfigCard = createReactComponent(LLMConfigCardApi, ({ props }) => {
  return (
    <LLMConfigCardContent
      onSave={props.onSave ? () => (props.onSave as () => void)() : undefined}
      onClear={props.onClear ? () => (props.onClear as () => void)() : undefined}
    />
  );
});
