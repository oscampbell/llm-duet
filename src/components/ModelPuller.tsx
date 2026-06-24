import React, { useState } from 'react';
import { Download, CheckCircle, AlertCircle } from 'lucide-react';

interface ModelPullerProps {
  onDownloadComplete: () => void;
}

const SUGGESTED_MODELS = [
  { id: 'llama3', name: 'Llama 3 (8B)', size: '4.7GB', desc: 'Fast, highly capable model by Meta.' },
  { id: 'mistral', name: 'Mistral (7B)', size: '4.1GB', desc: 'Strong reasoning and general knowledge.' },
  { id: 'gemma2', name: 'Gemma 2 (9B)', size: '5.5GB', desc: 'Google’s state-of-the-art open model.' },
  { id: 'phi3', name: 'Phi-3 (3.8B)', size: '2.3GB', desc: 'Microsoft’s highly efficient lightweight model.' },
  { id: 'qwen2', name: 'Qwen 2 (7B)', size: '4.4GB', desc: 'Excellent multilingual capability.' },
  { id: 'tinyllama', name: 'TinyLlama (1B)', size: '637MB', desc: 'Extremely fast, low RAM usage.' },
];

export const ModelPuller: React.FC<ModelPullerProps> = ({ onDownloadComplete }) => {
  const [modelName, setModelName] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState(0); // 0 to 100
  const [statusText, setStatusText] = useState('');
  const [errorText, setErrorText] = useState('');
  const [showStartPrompt, setShowStartPrompt] = useState(false);

  const handleStartOllama = async () => {
    setStatusText('Starting Ollama...');
    setErrorText('');
    setShowStartPrompt(false);
    try {
      const response = await fetch('http://localhost:3001/api/services/ollama/start', { method: 'POST' });
      if (response.ok) {
        setTimeout(() => {
           handlePull();
        }, 1500);
      } else {
        setErrorText('Failed to start Ollama.');
      }
    } catch (e) {
       setErrorText('Failed to start Ollama.');
    }
  };

  const handlePull = async () => {
    if (!modelName.trim() || isDownloading) return;
    
    // Pre-check if Ollama is running
    try {
      const statusRes = await fetch('http://localhost:3001/api/services');
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        if (statusData.ollama !== 'online') {
          setErrorText('Ollama is not running. Please start it first.');
          setShowStartPrompt(true);
          return;
        }
      }
    } catch (e) {
      // Ignore network errors here and let it fail in the actual pull
    }

    setShowStartPrompt(false);
    setIsDownloading(true);
    setProgress(0);
    setStatusText('Starting download...');
    setErrorText('');

    try {
      const response = await fetch('http://localhost:3001/api/models/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelName.trim() })
      });

      if (!response.body) throw new Error('No response body');

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let done = false;

      while (!done) {
        const { value, done: readerDone } = await reader.read();
        done = readerDone;
        if (value) {
          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const dataStr = line.slice(6).trim();
              try {
                const parsed = JSON.parse(dataStr);
                
                if (parsed.status === 'error') {
                  throw new Error(parsed.error);
                } else if (parsed.status === 'success') {
                  setProgress(100);
                  setStatusText('Download complete!');
                  done = true;
                  setTimeout(() => {
                    setIsDownloading(false);
                    setModelName('');
                    setStatusText('');
                    onDownloadComplete();
                  }, 2000);
                } else {
                  // Usually Ollama sends status string and sometimes total/completed bytes
                  if (parsed.total && parsed.completed) {
                    const percent = Math.round((parsed.completed / parsed.total) * 100);
                    setProgress(percent);
                    setStatusText(`Downloading: ${percent}%`);
                  } else if (parsed.status) {
                    setStatusText(parsed.status);
                  }
                }
              } catch (e) {
                // Ignore parse errors on partial chunks
              }
            }
          }
        }
      }
    } catch (err: any) {
      console.error('Download error:', err);
      setErrorText(err.message || 'Failed to download model');
      setIsDownloading(false);
      setStatusText('');
    }
  };

  return (
    <div className="glass-panel" style={{ marginBottom: '20px' }}>
      <div className="panel-header">
        <div className="panel-title">
          <Download size={18} />
          Pull Ollama Model
        </div>
      </div>
      
      <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            placeholder="e.g. llama3, mistral..."
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
            disabled={isDownloading}
            style={{ flex: 1, fontSize: '13px', padding: '6px 10px', height: '32px' }}
          />
          <button 
            className="btn btn-primary" 
            onClick={handlePull} 
            disabled={!modelName.trim() || isDownloading}
            style={{ height: '32px', padding: '0 12px' }}
          >
            Pull
          </button>
        </div>

        {/* Suggested Models */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '-4px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', width: '100%', marginBottom: '2px' }}>Recommended for typical laptops:</span>
          {SUGGESTED_MODELS.map(m => (
            <button
              key={m.id}
              onClick={() => setModelName(m.id)}
              disabled={isDownloading}
              title={m.desc}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '4px',
                padding: '4px 8px',
                fontSize: '11px',
                color: 'var(--text-secondary)',
                cursor: isDownloading ? 'default' : 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: '2px',
                minWidth: '110px'
              }}
            >
              <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{m.name}</span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{m.size}</span>
            </button>
          ))}
        </div>

        {isDownloading && (
          <div>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              fontSize: '12px', 
              marginBottom: '4px',
              color: 'var(--text-secondary)' 
            }}>
              <span>{statusText}</span>
              <span>{progress}%</span>
            </div>
            <div style={{ 
              width: '100%', 
              height: '6px', 
              background: 'var(--panel-bg)', 
              borderRadius: '3px',
              overflow: 'hidden'
            }}>
              <div style={{
                width: `${progress}%`,
                height: '100%',
                background: 'var(--alpha-primary)',
                transition: 'width 0.2s ease-out'
              }} />
            </div>
          </div>
        )}

        {errorText && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', color: 'var(--accent-red)', fontSize: '12px' }}>
            <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{errorText}</span>
          </div>
        )}

        {showStartPrompt && (
          <button 
            className="btn btn-primary" 
            onClick={handleStartOllama}
            style={{ fontSize: '11px', padding: '4px 8px', alignSelf: 'flex-start', marginTop: '-4px' }}
          >
            Start Ollama Now
          </button>
        )}

        {statusText === 'Download complete!' && !errorText && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-green)', fontSize: '12px' }}>
            <CheckCircle size={14} />
            <span>Success! Model is now available.</span>
          </div>
        )}
      </div>
    </div>
  );
};
