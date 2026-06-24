import React, { useState, useEffect, useRef } from 'react';
import { Edit2, Trash2, Volume2, Save, X } from 'lucide-react';
import type { AgentConfig } from './ModelConfig';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  sender: 'alpha' | 'beta' | 'user' | 'system';
  content: string;
  timestamp: string;
  // Metrics for individual responses
  tokensPerSec?: number;
  totalTokens?: number;
  durationMs?: number;
}

interface ChatArenaProps {
  messages: ChatMessage[];
  streamingAgent: 'alpha' | 'beta' | null;
  streamingText: string;
  agentAlpha: AgentConfig;
  agentBeta: AgentConfig;
  availableVoices: SpeechSynthesisVoice[];
  onEditMessage: (index: number, newContent: string) => void;
  onDeleteFromIndex: (index: number) => void;
  onInsertIntervention: (sender: 'alpha' | 'beta' | 'user', content: string) => void;
  isPaused: boolean;
  isPlaying: boolean;
}

export const ChatArena: React.FC<ChatArenaProps> = ({
  messages,
  streamingAgent,
  streamingText,
  agentAlpha,
  agentBeta,
  availableVoices,
  onEditMessage,
  onDeleteFromIndex,
  onInsertIntervention,
  isPaused,
  isPlaying,
}) => {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [interventionText, setInterventionText] = useState('');
  const [interventionSender, setInterventionSender] = useState<'alpha' | 'beta' | 'user'>('user');
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, streamingAgent]);

  const speak = (text: string, sender: 'alpha' | 'beta' | 'user' | 'system', index: number) => {
    if (!window.speechSynthesis) return;

    if (speakingIndex === index) {
      window.speechSynthesis.cancel();
      setSpeakingIndex(null);
      return;
    }

    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[\*`#]/g, ''); // strip markdown
    const utterance = new SpeechSynthesisUtterance(cleanText);
    
    // Choose appropriate voice
    let voiceURI = '';
    if (sender === 'alpha') voiceURI = agentAlpha.voiceURI;
    else if (sender === 'beta') voiceURI = agentBeta.voiceURI;

    if (voiceURI) {
      const voice = availableVoices.find(v => v.voiceURI === voiceURI);
      if (voice) utterance.voice = voice;
    }

    utterance.onend = () => {
      setSpeakingIndex(null);
    };

    setSpeakingIndex(index);
    window.speechSynthesis.speak(utterance);
  };

  const handleStartEdit = (index: number, content: string) => {
    setEditingIndex(index);
    setEditText(content);
  };

  const handleSaveEdit = (index: number) => {
    if (editText.trim() !== '') {
      onEditMessage(index, editText);
    }
    setEditingIndex(null);
  };

  const handleCancelEdit = () => {
    setEditingIndex(null);
  };

  const handleInterventionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (interventionText.trim() === '') return;
    onInsertIntervention(interventionSender, interventionText);
    setInterventionText('');
  };

  const renderInlineStyles = (text: string) => {
    const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={index}>{part.slice(1, -1)}</code>;
      }
      return part;
    });
  };

  const renderMarkdown = (text: string) => {
    if (!text) return null;
    const lines = text.split('\n');
    const elements: React.ReactNode[] = [];
    let inCodeBlock = false;
    let codeBlockContent: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (line.startsWith('```')) {
        if (inCodeBlock) {
          elements.push(
            <pre key={`code-${i}`}>
              <code>{codeBlockContent.join('\n')}</code>
            </pre>
          );
          codeBlockContent = [];
          inCodeBlock = false;
        } else {
          inCodeBlock = true;
        }
        continue;
      }

      if (inCodeBlock) {
        codeBlockContent.push(line);
        continue;
      }

      if (line.startsWith('- ') || line.startsWith('* ')) {
        elements.push(
          <ul key={`ul-${i}`}>
            <li>{renderInlineStyles(line.slice(2))}</li>
          </ul>
        );
        continue;
      }

      if (/^\d+\.\s/.test(line)) {
        const content = line.replace(/^\d+\.\s/, '');
        elements.push(
          <ol key={`ol-${i}`}>
            <li>{renderInlineStyles(content)}</li>
          </ol>
        );
        continue;
      }

      if (line.trim() !== '') {
        elements.push(<p key={`p-${i}`}>{renderInlineStyles(line)}</p>);
      }
    }

    return <>{elements}</>;
  };

  return (
    <div className="glass-panel chat-arena-container">
      <div className="chat-messages" ref={chatContainerRef}>
        {messages.length === 0 && !streamingAgent && (
          <div className="arena-empty">
            <div className="arena-empty-icon">⚔️</div>
            <h3>LLM Battle Arena</h3>
            <p>Configure Agent Alpha and Agent Beta, then press <strong>Start Duet</strong> to begin the exchange!</p>
          </div>
        )}

        {messages.map((msg, index) => {
          const isAlpha = msg.sender === 'alpha';
          const isBeta = msg.sender === 'beta';
          const isSystem = msg.sender === 'system' || msg.role === 'system';
          const senderClass = isAlpha ? 'alpha' : isBeta ? 'beta' : isSystem ? 'system' : 'user';

          return (
            <div key={index} className={`chat-bubble-wrapper ${senderClass}`}>
              <div className="bubble-meta">
                <span className={`sender-name ${senderClass}`}>
                  {isAlpha ? 'Agent Alpha' : isBeta ? 'Agent Beta' : msg.sender === 'user' ? 'Intervention (User)' : 'System'}
                </span>
                {!isSystem && (
                  <>
                    <span className="model-badge">{msg.tokensPerSec ? `${msg.tokensPerSec.toFixed(1)} t/s` : msg.sender}</span>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{msg.timestamp}</span>
                  </>
                )}
              </div>

              <div className="chat-bubble">
                {editingIndex === index ? (
                  <div>
                    <textarea
                      className="bubble-edit-textarea"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      rows={5}
                    />
                    <div className="edit-actions">
                      <button className="btn btn-sm btn-secondary" onClick={handleCancelEdit}>
                        <X size={14} /> Cancel
                      </button>
                      <button className="btn btn-sm btn-primary" onClick={() => handleSaveEdit(index)}>
                        <Save size={14} /> Save Changes
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {renderMarkdown(msg.content)}
                    
                    {/* Hover controls for message */}
                    {!isSystem && (
                      <div className="bubble-controls">
                        <button 
                          className="control-btn" 
                          onClick={() => handleStartEdit(index, msg.content)}
                          title="Edit message"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button 
                          className={`control-btn ${speakingIndex === index ? 'active' : ''}`}
                          onClick={() => speak(msg.content, msg.sender, index)}
                          title="Read out loud"
                        >
                          <Volume2 size={12} /> {speakingIndex === index ? 'Stop' : 'Speak'}
                        </button>
                        <button 
                          className="control-btn" 
                          onClick={() => onDeleteFromIndex(index)}
                          title="Delete from here (Rewind)"
                        >
                          <Trash2 size={12} /> Cut Here
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Streaming Placeholder */}
        {streamingAgent && (
          <div className={`chat-bubble-wrapper ${streamingAgent}`}>
            <div className="bubble-meta">
              <span className={`sender-name ${streamingAgent}`}>
                {streamingAgent === 'alpha' ? 'Agent Alpha' : 'Agent Beta'}
              </span>
              <span className="model-badge">
                {streamingAgent === 'alpha' ? agentAlpha.model : agentBeta.model}
              </span>
              <span className="typing-indicator" style={{ marginLeft: '8px' }}>
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </span>
            </div>
            <div className="chat-bubble">
              {streamingText ? (
                renderMarkdown(streamingText)
              ) : (
                <div style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>Thinking...</div>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Intervention Overlay / Input Box */}
      {(isPlaying || isPaused || messages.length > 0) && (
        <form onSubmit={handleInterventionSubmit} className="intervention-box" style={{ borderTop: '1px solid var(--panel-border)' }}>
          <select
            style={{ width: '130px', flexShrink: 0 }}
            value={interventionSender}
            onChange={(e) => setInterventionSender(e.target.value as any)}
          >
            <option value="user">Moderator (User)</option>
            <option value="alpha">Inject on Alpha's behalf</option>
            <option value="beta">Inject on Beta's behalf</option>
          </select>
          <input
            className="intervention-input"
            type="text"
            placeholder="Steer the conversation by injecting a message..."
            value={interventionText}
            onChange={(e) => setInterventionText(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Inject
          </button>
        </form>
      )}
    </div>
  );
};
