import React, { useState, useEffect } from 'react';
import { Server, Play, Square, Activity } from 'lucide-react';

interface ServiceStatus {
  ollama: 'online' | 'offline' | 'starting' | 'error';
  apfel: 'online' | 'offline' | 'starting' | 'error';
}

interface ServiceManagerProps {
  onServiceOnline?: (service: string) => void;
}

export const ServiceManager: React.FC<ServiceManagerProps> = ({ onServiceOnline }) => {
  const [status, setStatus] = useState<ServiceStatus>({ ollama: 'offline', apfel: 'offline' });
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const prevOllama = React.useRef(status.ollama);
  const prevApfel = React.useRef(status.apfel);

  useEffect(() => {
    if (prevOllama.current !== 'online' && status.ollama === 'online') {
      if (onServiceOnline) onServiceOnline('ollama');
    }
    prevOllama.current = status.ollama;
  }, [status.ollama, onServiceOnline]);

  useEffect(() => {
    if (prevApfel.current !== 'online' && status.apfel === 'online') {
      if (onServiceOnline) onServiceOnline('apfel');
    }
    prevApfel.current = status.apfel;
  }, [status.apfel, onServiceOnline]);

  const fetchStatus = async () => {
    try {
      const response = await fetch('http://localhost:3001/api/services');
      if (response.ok) {
        const data = await response.json();
        setStatus(data);
      }
    } catch (error) {
      console.error('Failed to fetch service status', error);
      // If backend is down, we might not want to set offline immediately if it's just a network blip,
      // but for now setting them offline is safest.
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleAction = async (service: 'ollama' | 'apfel', action: 'start' | 'stop') => {
    if (isLoading) return;
    setIsLoading(true);
    
    // Optimistic UI update
    setStatus(prev => ({ ...prev, [service]: action === 'start' ? 'starting' : 'offline' }));

    try {
      const response = await fetch(`http://localhost:3001/api/services/${service}/${action}`, {
        method: 'POST'
      });
      if (response.ok) {
        const data = await response.json();
        setStatus(prev => ({ ...prev, [service]: data.status }));
      }
    } catch (error) {
      console.error(`Failed to ${action} ${service}`, error);
      setStatus(prev => ({ ...prev, [service]: 'error' }));
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusColor = (state: string) => {
    switch (state) {
      case 'online': return 'var(--accent-green)';
      case 'starting': return 'var(--accent-purple)';
      case 'error': return 'var(--accent-red)';
      default: return 'var(--text-secondary)';
    }
  };

  const renderServiceRow = (name: string, id: 'ollama' | 'apfel') => {
    const currentState = status[id];
    const isOnline = currentState === 'online';
    const isStarting = currentState === 'starting';

    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Activity size={14} color={getStatusColor(currentState)} />
          <span style={{ fontSize: '14px', fontWeight: 500 }}>{name}</span>
          <span style={{ 
            fontSize: '11px', 
            color: getStatusColor(currentState),
            backgroundColor: `${getStatusColor(currentState)}20`,
            padding: '2px 6px',
            borderRadius: '10px',
            textTransform: 'uppercase'
          }}>
            {currentState}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {isOnline ? (
            <button 
              className="btn btn-secondary" 
              style={{ padding: '4px 8px', fontSize: '12px', minWidth: '0' }}
              onClick={() => handleAction(id, 'stop')}
              disabled={isLoading}
            >
              <Square size={12} fill="currentColor" /> Stop
            </button>
          ) : (
            <button 
              className="btn btn-primary" 
              style={{ padding: '4px 8px', fontSize: '12px', minWidth: '0', background: 'var(--accent-green)', borderColor: 'var(--accent-green)' }}
              onClick={() => handleAction(id, 'start')}
              disabled={isLoading || isStarting}
            >
              <Play size={12} fill="currentColor" /> {isStarting ? 'Starting...' : 'Start'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="glass-panel" style={{ marginBottom: '20px' }}>
      <div className="panel-header">
        <div className="panel-title">
          <Server size={18} />
          Local Services
        </div>
      </div>
      <div style={{ marginTop: '16px' }}>
        {renderServiceRow('Ollama', 'ollama')}
        {renderServiceRow('Apfel', 'apfel')}
      </div>
      <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '12px', lineHeight: '1.4' }}>
        Start these local AI servers to use them as agents.
      </div>
    </div>
  );
};
