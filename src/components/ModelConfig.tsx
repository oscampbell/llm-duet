import React, { useEffect } from 'react';
import { Volume2, Key, Bot } from 'lucide-react';

export interface AgentConfig {
  provider: 'ollama' | 'openai' | 'gemini' | 'apfel';
  model: string;
  temperature: number;
  systemInstruction: string;
  voiceURI: string; // SpeechSynthesis voiceURI
}

interface ModelConfigProps {
  title: string;
  themeClass: 'alpha' | 'beta';
  config: AgentConfig;
  onChange: (config: AgentConfig) => void;
  ollamaModels: string[];
  customApiKey: string;
  onApiKeyChange: (key: string) => void;
  availableVoices: SpeechSynthesisVoice[];
}

const PROVIDERS = [
  { id: 'ollama', name: 'Ollama (Local)' },
  { id: 'apfel', name: 'Apfel (Apple Intelligence)' },
  { id: 'gemini', name: 'Gemini (Google)' },
  { id: 'openai', name: 'OpenAI' },
];

const GEMINI_MODELS = [
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash-exp',
  'gemini-2.5-flash',
];

const OPENAI_MODELS = [
  'gpt-4o-mini',
  'gpt-4o',
  'gpt-4-turbo',
  'gpt-3.5-turbo',
];

const APFEL_MODELS = [
  'apple-foundationmodel',
];

export const ModelConfig: React.FC<ModelConfigProps> = ({
  title,
  themeClass,
  config,
  onChange,
  ollamaModels,
  customApiKey,
  onApiKeyChange,
  availableVoices,
}) => {
  const { provider, model, temperature, systemInstruction, voiceURI } = config;

  // Set default model when provider changes
  useEffect(() => {
    let defaultModel = '';
    if (provider === 'ollama') {
      defaultModel = ollamaModels.length > 0 ? ollamaModels[0] : 'llama3';
    } else if (provider === 'gemini') {
      defaultModel = GEMINI_MODELS[0];
    } else if (provider === 'openai') {
      defaultModel = OPENAI_MODELS[0];
    } else if (provider === 'apfel') {
      defaultModel = APFEL_MODELS[0];
    }

    if (defaultModel && defaultModel !== model) {
      onChange({ ...config, model: defaultModel });
    }
  }, [provider, ollamaModels]);

  const handleFieldChange = (field: keyof AgentConfig, value: any) => {
    onChange({ ...config, [field]: value });
  };

  const getModelOptions = () => {
    if (provider === 'ollama') {
      return ollamaModels.length > 0 ? ollamaModels : ['llama3', 'mistral', 'gemma2', 'phi3'];
    }
    if (provider === 'gemini') {
      return GEMINI_MODELS;
    }
    if (provider === 'openai') {
      return OPENAI_MODELS;
    }
    if (provider === 'apfel') {
      return APFEL_MODELS;
    }
    return [];
  };

  return (
    <div className={`glass-panel agent-card ${themeClass}`}>
      <div className={`agent-title ${themeClass}`}>
        <Bot size={20} />
        <span>{title}</span>
      </div>

      {/* Provider Selector */}
      <div className="form-group">
        <label htmlFor={`${themeClass}-provider`}>LLM Provider</label>
        <select
          id={`${themeClass}-provider`}
          value={provider}
          onChange={(e) => handleFieldChange('provider', e.target.value as any)}
        >
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Model Selector */}
      <div className="form-group">
        <label htmlFor={`${themeClass}-model`}>Model</label>
        <select
          id={`${themeClass}-model`}
          value={model}
          onChange={(e) => handleFieldChange('model', e.target.value)}
        >
          {getModelOptions().map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        {provider === 'ollama' && ollamaModels.length === 0 && (
          <span style={{ fontSize: '11px', color: 'var(--accent-red)', marginTop: '4px', display: 'block' }}>
            Ollama offline or no local models found. Showing standard fallbacks.
          </span>
        )}
      </div>

      {/* API Key Input (if provider is not Ollama and not Apfel) */}
      {provider !== 'ollama' && provider !== 'apfel' && (
        <div className="form-group">
          <label htmlFor={`${themeClass}-apikey`} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Key size={12} /> API Key Override
          </label>
          <input
            id={`${themeClass}-apikey`}
            type="password"
            placeholder={
              provider === 'gemini' 
                ? 'Using server GEMINI_API_KEY...' 
                : 'Using server OPENAI_API_KEY...'
            }
            value={customApiKey}
            onChange={(e) => onApiKeyChange(e.target.value)}
          />
        </div>
      )}

      {/* Temperature Slider */}
      <div className="form-group slider-group">
        <div className="slider-header">
          <label htmlFor={`${themeClass}-temperature`}>Temperature</label>
          <span className="slider-value">{temperature.toFixed(2)}</span>
        </div>
        <input
          id={`${themeClass}-temperature`}
          type="range"
          min="0"
          max="2"
          step="0.05"
          value={temperature}
          onChange={(e) => handleFieldChange('temperature', parseFloat(e.target.value))}
        />
      </div>

      {/* System Instructions */}
      <div className="form-group">
        <label htmlFor={`${themeClass}-system`}>System Instructions</label>
        <textarea
          id={`${themeClass}-system`}
          placeholder="Enter system instructions to guide this agent's persona, knowledge base, or formatting style..."
          value={systemInstruction}
          onChange={(e) => handleFieldChange('systemInstruction', e.target.value)}
        />
      </div>

      {/* TTS voice selection */}
      <div className="form-group">
        <label htmlFor={`${themeClass}-voice`} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <Volume2 size={12} /> Text-to-Speech Voice
        </label>
        <select
          id={`${themeClass}-voice`}
          value={voiceURI}
          onChange={(e) => handleFieldChange('voiceURI', e.target.value)}
        >
          <option value="">(Muted / Disable Voice)</option>
          {availableVoices.map((voice) => (
            <option key={voice.voiceURI} value={voice.voiceURI}>
              {voice.name} ({voice.lang})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
