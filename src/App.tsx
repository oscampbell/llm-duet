import { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Plus, Trash2, Cpu } from 'lucide-react';
import { ModelConfig, type AgentConfig } from './components/ModelConfig';
import { ChatArena, type ChatMessage } from './components/ChatArena';
import { MetricsPanel } from './components/MetricsPanel';
import { ServiceManager } from './components/ServiceManager';
import { ModelPuller } from './components/ModelPuller';

const API_BASE_URL = 'http://localhost:3001/api';

const DEFAULT_AGENT_ALPHA: AgentConfig = {
  provider: 'ollama',
  model: 'llama3',
  temperature: 0.7,
  systemInstruction: 'You are Agent Alpha, a logical and analytical AI assistant. Keep responses relatively concise (1-3 paragraphs) and engaging. Challenge or expand upon the other agent\'s ideas with logic.',
  voiceURI: '',
};

const DEFAULT_AGENT_BETA: AgentConfig = {
  provider: 'ollama',
  model: 'llama3',
  temperature: 0.8,
  systemInstruction: 'You are Agent Beta, a creative and expressive AI assistant. Keep responses relatively concise (1-3 paragraphs) and engaging. Offer out-of-the-box ideas, and reply in a slightly warmer, conversational tone.',
  voiceURI: '',
};

interface SessionSummary {
  id: string;
  name: string;
  updatedAt: string;
  agentAlpha: { provider: string; model: string };
  agentBeta: { provider: string; model: string };
  messageCount: number;
}

function App() {
  // Agent Config States
  const [agentAlpha, setAgentAlpha] = useState<AgentConfig>(DEFAULT_AGENT_ALPHA);
  const [agentBeta, setAgentBeta] = useState<AgentConfig>(DEFAULT_AGENT_BETA);

  // API Keys Overrides
  const [openaiKey, setOpenaiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');

  // Sessions Management
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [sessionName, setSessionName] = useState('New Duet Session');

  // Conversation/Arena States
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingAgent, setStreamingAgent] = useState<'alpha' | 'beta' | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  // Loop Controls
  const [nextSpeaker, setNextSpeaker] = useState<'alpha' | 'beta'>('alpha');
  const [turnDelay, setTurnDelay] = useState(2); // delay in seconds between turns
  const [turnLimit, setTurnLimit] = useState(10); // limit total messages in duet
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Stats Summary
  const [totalTokens, setTotalTokens] = useState(0);
  const [estimatedCost, setEstimatedCost] = useState(0);

  // Refs for tracking mutable states in async loops
  const isPlayingRef = useRef(isPlaying);
  const isPausedRef = useRef(isPaused);
  const messagesRef = useRef(messages);
  const nextSpeakerRef = useRef(nextSpeaker);
  const turnLimitRef = useRef(turnLimit);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync refs with state
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { isPausedRef.current = isPaused; }, [isPaused]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { nextSpeakerRef.current = nextSpeaker; }, [nextSpeaker]);
  useEffect(() => { turnLimitRef.current = turnLimit; }, [turnLimit]);

  // Load Ollama models and speech voices on mount
  useEffect(() => {
    fetchOllamaModels();
    loadVoices();
    loadSessionsList();

    // Chrome/Safari voice loading handling
    if (window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    return () => {
      if (delayTimerRef.current) clearTimeout(delayTimerRef.current);
    };
  }, []);

  // Recalculate token metrics whenever messages change
  useEffect(() => {
    let tokens = 0;
    let cost = 0;

    messages.forEach((msg) => {
      if (msg.sender === 'system') return;
      
      const textLen = msg.content.length;
      const calculatedTokens = Math.ceil(textLen / 4.1); // Estimate: 4.1 chars per token
      tokens += calculatedTokens;

      // Estimate Cost
      const provider = msg.sender === 'alpha' ? agentAlpha.provider : agentBeta.provider;
      const model = msg.sender === 'alpha' ? agentAlpha.model : agentBeta.model;

      if (provider === 'openai') {
        if (model.includes('mini')) {
          cost += (calculatedTokens / 1_000_000) * 0.60;
        } else {
          cost += (calculatedTokens / 1_000_000) * 10.00;
        }
      } else if (provider === 'gemini') {
        if (model.includes('pro')) {
          cost += (calculatedTokens / 1_000_000) * 1.50;
        } else {
          cost += (calculatedTokens / 1_000_000) * 0.30;
        }
      }
      // Ollama is free ($0.00)
    });

    setTotalTokens(tokens);
    setEstimatedCost(cost);
  }, [messages, agentAlpha.provider, agentAlpha.model, agentBeta.provider, agentBeta.model]);

  // Save changes to active session when configs change
  useEffect(() => {
    if (currentSessionId && messages.length > 0) {
      saveSessionState(currentSessionId, messages);
    }
  }, [agentAlpha, agentBeta]);

  const loadVoices = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      setAvailableVoices(window.speechSynthesis.getVoices());
    }
  };

  const fetchOllamaModels = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/models/ollama`);
      if (response.ok) {
        const data = await response.json();
        if (data.models) {
          const names = data.models.map((m: any) => m.name);
          setOllamaModels(names);
        }
      }
    } catch (err) {
      console.warn('Ollama not running locally.');
    }
  };

  const handleServiceOnline = (service: string) => {
    if (service === 'ollama') {
      // Small delay to ensure Ollama is fully ready to respond to tags endpoint
      setTimeout(fetchOllamaModels, 500);
    }
  };

  // Sessions API Calls
  const loadSessionsList = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/sessions`);
      if (response.ok) {
        const data = await response.json();
        setSessions(data);
      }
    } catch (error) {
      console.error('Failed to load sessions:', error);
    }
  };

  const createNewSession = () => {
    // Clear arena state
    const newId = `session_${Date.now()}`;
    setCurrentSessionId(newId);
    setSessionName(`Duet ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    setMessages([]);
    setIsPlaying(false);
    setIsPaused(false);
    setNextSpeaker('alpha');
    if (delayTimerRef.current) clearTimeout(delayTimerRef.current);
  };

  const loadSession = async (id: string) => {
    try {
      if (delayTimerRef.current) clearTimeout(delayTimerRef.current);
      const response = await fetch(`${API_BASE_URL}/sessions/${id}`);
      if (response.ok) {
        const data = await response.json();
        setCurrentSessionId(data.id);
        setSessionName(data.name);
        setAgentAlpha(data.agentAlpha || DEFAULT_AGENT_ALPHA);
        setAgentBeta(data.agentBeta || DEFAULT_AGENT_BETA);
        setMessages(data.messages || []);
        setIsPlaying(false);
        setIsPaused(false);
        
        // Find next speaker based on last speaker
        if (data.messages && data.messages.length > 0) {
          const lastMsg = data.messages[data.messages.length - 1];
          setNextSpeaker(lastMsg.sender === 'alpha' ? 'beta' : 'alpha');
        } else {
          setNextSpeaker('alpha');
        }
      }
    } catch (error) {
      console.error('Error loading session:', error);
    }
  };

  const saveSessionState = async (id: string, currentMessages: ChatMessage[]) => {
    const payload = {
      id,
      name: sessionName,
      agentAlpha,
      agentBeta,
      messages: currentMessages,
      stats: { totalTokens, estimatedCost }
    };

    try {
      const response = await fetch(`${API_BASE_URL}/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        loadSessionsList();
      }
    } catch (error) {
      console.error('Failed to save session:', error);
    }
  };

  const deleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const response = await fetch(`${API_BASE_URL}/sessions/${id}`, {
        method: 'DELETE',
      });
      if (response.ok) {
        if (currentSessionId === id) {
          createNewSession();
        }
        loadSessionsList();
      }
    } catch (error) {
      console.error('Failed to delete session:', error);
    }
  };

  // Main Streaming Generation Call
  const executeAgentTurn = async (speaker: 'alpha' | 'beta', currentMessages: ChatMessage[]) => {
    setStreamingAgent(speaker);
    setStreamingText('');

    const targetAgent = speaker === 'alpha' ? agentAlpha : agentBeta;
    const apiKey = speaker === 'alpha' ? (agentAlpha.provider === 'gemini' ? geminiKey : openaiKey) : (agentBeta.provider === 'gemini' ? geminiKey : openaiKey);
    
    // Prepare conversation history
    const formattedHistory = currentMessages.map((m) => {
      if (m.sender === speaker) {
        return { role: 'assistant' as const, content: m.content };
      } else if (m.sender === 'system') {
        return { role: 'system' as const, content: m.content };
      } else {
        return { role: 'user' as const, content: m.content };
      }
    });

    const startTime = Date.now();

    try {
      const response = await fetch(`${API_BASE_URL}/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: targetAgent.provider,
          model: targetAgent.model,
          messages: formattedHistory,
          temperature: targetAgent.temperature,
          systemInstruction: targetAgent.systemInstruction,
          apiKey: apiKey || undefined,
        }),
      });

      if (!response.body) {
        throw new Error('Unable to read stream body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let done = false;
      let accumulatedText = '';

      while (!done && isPlayingRef.current && !isPausedRef.current) {
        const { value, done: readerDone } = await reader.read();
        done = readerDone;
        if (value) {
          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const dataStr = line.slice(6).trim();
              if (dataStr === '[DONE]') {
                done = true;
                break;
              }
              try {
                const parsed = JSON.parse(dataStr);
                if (parsed.text) {
                  accumulatedText += parsed.text;
                  setStreamingText(accumulatedText);
                } else if (parsed.error) {
                  throw new Error(parsed.error);
                }
              } catch (e) {
                // Ignore parsing errors for incomplete buffer chunks
              }
            }
          }
        }
      }

      // Conclude generation
      if (accumulatedText && isPlayingRef.current && !isPausedRef.current) {
        const endTime = Date.now();
        const durationMs = endTime - startTime;
        const estimatedTokens = Math.ceil(accumulatedText.length / 4.1);
        const tokensPerSec = durationMs > 0 ? (estimatedTokens / (durationMs / 1000)) : 0;

        const newMsg: ChatMessage = {
          role: 'assistant',
          sender: speaker,
          content: accumulatedText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          tokensPerSec,
          totalTokens: estimatedTokens,
          durationMs,
        };

        const updatedMessages = [...currentMessages, newMsg];
        setMessages(updatedMessages);

        // Ensure session ID exists, otherwise create one
        let activeId = currentSessionId;
        if (!activeId) {
          activeId = `session_${Date.now()}`;
          setCurrentSessionId(activeId);
        }

        await saveSessionState(activeId, updatedMessages);

        // Prepare next turn
        const next = speaker === 'alpha' ? 'beta' : 'alpha';
        setNextSpeaker(next);
        setStreamingAgent(null);
        setStreamingText('');

        // Loop check
        if (updatedMessages.length < turnLimitRef.current && isPlayingRef.current && !isPausedRef.current) {
          delayTimerRef.current = setTimeout(() => {
            executeAgentTurn(next, updatedMessages);
          }, turnDelay * 1000);
        } else {
          setIsPlaying(false);
        }
      } else {
        setStreamingAgent(null);
        setStreamingText('');
      }
    } catch (error: any) {
      console.error('Duet turn generation error:', error);
      // Append a system message indicating error
      const errorMsg: ChatMessage = {
        role: 'system',
        sender: 'system',
        content: `Error generating response: ${error.message}`,
        timestamp: new Date().toLocaleTimeString(),
      };
      setMessages((prev) => [...prev, errorMsg]);
      setStreamingAgent(null);
      setStreamingText('');
      setIsPlaying(false);
    }
  };

  const handleStartDuet = () => {
    if (isPlaying) return;
    setIsPlaying(true);
    setIsPaused(false);
    
    // Clear timer reference
    if (delayTimerRef.current) clearTimeout(delayTimerRef.current);

    // Trigger next turn
    executeAgentTurn(nextSpeakerRef.current, messagesRef.current);
  };

  const handlePauseDuet = () => {
    setIsPaused(true);
    setIsPlaying(false);
    if (delayTimerRef.current) clearTimeout(delayTimerRef.current);
  };

  const handleResumeDuet = () => {
    setIsPlaying(true);
    setIsPaused(false);
    executeAgentTurn(nextSpeakerRef.current, messagesRef.current);
  };

  const handleStepTurn = () => {
    if (isPlaying) return;
    executeAgentTurn(nextSpeaker, messages);
  };

  const handleResetDuet = () => {
    setMessages([]);
    setIsPlaying(false);
    setIsPaused(false);
    setNextSpeaker('alpha');
    if (delayTimerRef.current) clearTimeout(delayTimerRef.current);

    if (currentSessionId) {
      saveSessionState(currentSessionId, []);
    }
  };

  // Actions passed to ChatArena
  const handleEditMessage = (index: number, newContent: string) => {
    const updated = [...messages];
    updated[index].content = newContent;
    setMessages(updated);
    if (currentSessionId) {
      saveSessionState(currentSessionId, updated);
    }
  };

  const handleDeleteFromIndex = (index: number) => {
    // Cut history: delete this index and all following messages
    const updated = messages.slice(0, index);
    setMessages(updated);
    
    // Reset next speaker to the deleted speaker so we pick up there
    const deletedSpeaker = messages[index]?.sender;
    if (deletedSpeaker === 'alpha' || deletedSpeaker === 'beta') {
      setNextSpeaker(deletedSpeaker);
    }

    if (currentSessionId) {
      saveSessionState(currentSessionId, updated);
    }
  };

  const handleInsertIntervention = (sender: 'alpha' | 'beta' | 'user', content: string) => {
    const newMsg: ChatMessage = {
      role: sender === 'user' ? 'user' : 'assistant',
      sender,
      content,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    
    const updated = [...messages, newMsg];
    setMessages(updated);

    // Set next speaker to the opposing agent
    if (sender === 'alpha') setNextSpeaker('beta');
    else if (sender === 'beta') setNextSpeaker('alpha');
    // If user intervenes, keep next speaker as is or alternate

    if (currentSessionId) {
      saveSessionState(currentSessionId, updated);
    }
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="glass-panel app-header">
        <div className="header-title-container">
          <div className="header-logo">
            <Cpu size={28} style={{ color: 'var(--alpha-primary)' }} />
            <span>LLM Duet</span>
          </div>
          <span className="header-tagline">Multi-LLM Battle Arena</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <input
            style={{ fontSize: '13px', width: '200px', padding: '6px 10px', height: '36px' }}
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            onBlur={() => currentSessionId && saveSessionState(currentSessionId, messages)}
            placeholder="Rename session..."
          />
          <button className="btn btn-secondary btn-sm" onClick={createNewSession} style={{ height: '36px' }}>
            <Plus size={16} /> New Session
          </button>
        </div>
      </header>

      {/* Column 1: Sessions List & API Keys */}
      <aside className="agent-column">
        {/* Sessions list card */}
        <div className="glass-panel sessions-list-panel">
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-secondary)' }}>Saved Sessions</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', flexGrow: 1 }}>
            {sessions.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', margin: '20px 0' }}>
                No saved sessions
              </div>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className={`session-item ${currentSessionId === s.id ? 'active' : ''}`}
                  onClick={() => loadSession(s.id)}
                >
                  <span className="session-item-name">{s.name}</span>
                  <div className="session-item-details">
                    <span>
                      {s.agentAlpha?.model} vs {s.agentBeta?.model}
                    </span>
                    <span>{s.messageCount} msg</span>
                  </div>
                  <button className="session-delete-btn" onClick={(e) => deleteSession(s.id, e)}>
                    <Trash2 size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Local Service Manager */}
        <ServiceManager onServiceOnline={handleServiceOnline} />

        {/* Ollama Model Puller */}
        <ModelPuller onDownloadComplete={fetchOllamaModels} />

        {/* API keys overrides */}
        <div className="glass-panel api-keys-panel">
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '12px' }}>
            API Configuration
          </h3>
          <div className="form-group" style={{ marginBottom: '12px' }}>
            <label htmlFor="openai-key">OpenAI API Key</label>
            <input
              id="openai-key"
              type="password"
              placeholder="sk-..."
              value={openaiKey}
              onChange={(e) => setOpenaiKey(e.target.value)}
            />
          </div>
          <div className="form-group" style={{ marginBottom: '0px' }}>
            <label htmlFor="gemini-key">Gemini API Key</label>
            <input
              id="gemini-key"
              type="password"
              placeholder="AIzaSy..."
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
          </div>
        </div>
      </aside>

      {/* Column 2: Chat Arena & Controller */}
      <main className="arena-column">
        {/* Central controller panel */}
        <div className="glass-panel controller-panel">
          <div className="controller-row">
            <div className="control-buttons">
              {!isPlaying && !isPaused && (
                <button className="btn btn-primary" onClick={handleStartDuet}>
                  <Play size={16} /> Start Duet
                </button>
              )}
              {isPlaying && (
                <button className="btn btn-secondary" onClick={handlePauseDuet}>
                  <Pause size={16} /> Pause Duet
                </button>
              )}
              {isPaused && (
                <button className="btn btn-primary" onClick={handleResumeDuet}>
                  <Play size={16} /> Resume Duet
                </button>
              )}
              <button className="btn btn-secondary" onClick={handleStepTurn} disabled={isPlaying}>
                Step Turn
              </button>
              <button className="btn btn-danger" onClick={handleResetDuet}>
                <RotateCcw size={16} /> Reset
              </button>
            </div>

            <div className="delay-control">
              <span style={{ whiteSpace: 'nowrap' }}>Delay: {turnDelay}s</span>
              <input
                type="range"
                min="0.5"
                max="10"
                step="0.5"
                value={turnDelay}
                onChange={(e) => setTurnDelay(parseFloat(e.target.value))}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              <span>Limit:</span>
              <select
                style={{ width: '80px', padding: '4px 8px', height: '32px' }}
                value={turnLimit}
                onChange={(e) => setTurnLimit(parseInt(e.target.value))}
              >
                <option value="5">5 turns</option>
                <option value="10">10 turns</option>
                <option value="20">20 turns</option>
                <option value="50">50 turns</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              <span>Next:</span>
              <select
                style={{ width: '90px', padding: '4px 8px', height: '32px' }}
                value={nextSpeaker}
                onChange={(e) => setNextSpeaker(e.target.value as any)}
                disabled={isPlaying}
              >
                <option value="alpha">Alpha</option>
                <option value="beta">Beta</option>
              </select>
            </div>
          </div>
        </div>

        {/* Chat feeds & history */}
        <ChatArena
          messages={messages}
          streamingAgent={streamingAgent}
          streamingText={streamingText}
          agentAlpha={agentAlpha}
          agentBeta={agentBeta}
          availableVoices={availableVoices}
          onEditMessage={handleEditMessage}
          onDeleteFromIndex={handleDeleteFromIndex}
          onInsertIntervention={handleInsertIntervention}
          isPaused={isPaused}
          isPlaying={isPlaying}
        />
      </main>

      {/* Column 3: Stacked Agent Configs & Metrics */}
      <aside className="agent-column">
        {/* Agent Alpha Configuration */}
        <ModelConfig
          title="Agent Alpha (Violet)"
          themeClass="alpha"
          config={agentAlpha}
          onChange={setAgentAlpha}
          ollamaModels={ollamaModels}
          customApiKey={openaiKey || geminiKey} // placeholder
          onApiKeyChange={agentAlpha.provider === 'gemini' ? setGeminiKey : setOpenaiKey}
          availableVoices={availableVoices}
        />

        {/* Agent Beta Configuration */}
        <ModelConfig
          title="Agent Beta (Teal)"
          themeClass="beta"
          config={agentBeta}
          onChange={setAgentBeta}
          ollamaModels={ollamaModels}
          customApiKey={agentBeta.provider === 'gemini' ? geminiKey : openaiKey}
          onApiKeyChange={agentBeta.provider === 'gemini' ? setGeminiKey : setOpenaiKey}
          availableVoices={availableVoices}
        />

        {/* Performance metrics dashboard */}
        <MetricsPanel messages={messages} stats={{ totalTokens, estimatedCost }} />
      </aside>
    </div>
  );
}

export default App;
