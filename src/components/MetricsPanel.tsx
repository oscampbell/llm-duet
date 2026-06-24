import React from 'react';
import { Activity } from 'lucide-react';
import type { ChatMessage } from './ChatArena';

interface MetricsPanelProps {
  messages: ChatMessage[];
  stats: {
    totalTokens: number;
    estimatedCost: number;
  };
}

export const MetricsPanel: React.FC<MetricsPanelProps> = ({ messages, stats }) => {
  const alphaMessages = messages.filter((m) => m.sender === 'alpha');
  const betaMessages = messages.filter((m) => m.sender === 'beta');

  // Compute speed stats (Tokens/sec)
  const getAvgSpeed = (agentMessages: ChatMessage[]) => {
    const valid = agentMessages.filter((m) => m.tokensPerSec && m.tokensPerSec > 0);
    if (valid.length === 0) return 0;
    const sum = valid.reduce((acc, m) => acc + (m.tokensPerSec || 0), 0);
    return sum / valid.length;
  };

  // Compute latency stats (response duration in ms)
  const getAvgLatency = (agentMessages: ChatMessage[]) => {
    const valid = agentMessages.filter((m) => m.durationMs && m.durationMs > 0);
    if (valid.length === 0) return 0;
    const sum = valid.reduce((acc, m) => acc + (m.durationMs || 0), 0);
    return sum / 1000 / valid.length; // return in seconds
  };

  const alphaSpeed = getAvgSpeed(alphaMessages);
  const betaSpeed = getAvgSpeed(betaMessages);
  const alphaLatency = getAvgLatency(alphaMessages);
  const betaLatency = getAvgLatency(betaMessages);

  // Compile data for SVG line chart (last 10 turns)
  const chartWidth = 500;
  const chartHeight = 80;
  const padding = 10;

  const makeChartPath = (agentMessages: ChatMessage[]) => {
    const data = agentMessages
      .filter((m) => m.tokensPerSec && m.tokensPerSec > 0)
      .slice(-8) // last 8 points
      .map((m) => m.tokensPerSec || 0);

    if (data.length < 2) return '';

    const maxVal = Math.max(...data, 20); // standard scale min
    const minVal = 0;
    const valRange = maxVal - minVal;

    const points = data.map((val, idx) => {
      const x = padding + (idx * (chartWidth - padding * 2)) / (data.length - 1);
      const y = chartHeight - padding - ((val - minVal) * (chartHeight - padding * 2)) / valRange;
      return `${x},${y}`;
    });

    return `M ${points.join(' L ')}`;
  };

  const alphaPath = makeChartPath(alphaMessages);
  const betaPath = makeChartPath(betaMessages);

  return (
    <div className="glass-panel metrics-panel">
      <h3 style={{ fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
        <Activity size={16} /> Live Performance Diagnostics
      </h3>

      <div className="metrics-grid">
        {/* Token Speed Alpha */}
        <div className="metric-card">
          <div className="metric-title">Alpha Speed</div>
          <div className="metric-value alpha">{alphaSpeed > 0 ? `${alphaSpeed.toFixed(1)}` : '0.0'}</div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>tokens / sec</div>
        </div>

        {/* Token Speed Beta */}
        <div className="metric-card">
          <div className="metric-title">Beta Speed</div>
          <div className="metric-value beta">{betaSpeed > 0 ? `${betaSpeed.toFixed(1)}` : '0.0'}</div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>tokens / sec</div>
        </div>

        {/* Latency (Avg Response time) */}
        <div className="metric-card">
          <div className="metric-title">Avg Latency (A / B)</div>
          <div className="metric-value" style={{ fontSize: '20px', marginTop: '4px' }}>
            <span style={{ color: 'var(--alpha-primary)' }}>{alphaLatency > 0 ? `${alphaLatency.toFixed(1)}s` : '-'}</span>
            <span style={{ color: 'var(--text-muted)', margin: '0 6px' }}>/</span>
            <span style={{ color: 'var(--beta-primary)' }}>{betaLatency > 0 ? `${betaLatency.toFixed(1)}s` : '-'}</span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>First token speed</div>
        </div>

        {/* Total Cost / Volume */}
        <div className="metric-card">
          <div className="metric-title">Tokens / Cost</div>
          <div className="metric-value" style={{ color: 'var(--accent-green)' }}>
            ${stats.estimatedCost.toFixed(5)}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
            {stats.totalTokens.toLocaleString()} total tokens
          </div>
        </div>
      </div>

      {/* SVG Real-time Speed Chart */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <div className="chart-container">
          <span className="chart-title" style={{ color: 'var(--alpha-primary)' }}>Agent Alpha Speed Trend</span>
          {alphaPath ? (
            <svg className="chart-svg" viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
              <path
                d={alphaPath}
                fill="none"
                stroke="var(--alpha-primary)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Reference Gridlines */}
              <line x1="0" y1={chartHeight - padding} x2={chartWidth} y2={chartHeight - padding} stroke="rgba(255,255,255,0.05)" strokeDasharray="3" />
            </svg>
          ) : (
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', margin: 'auto' }}>
              Waiting for data...
            </div>
          )}
        </div>

        <div className="chart-container">
          <span className="chart-title" style={{ color: 'var(--beta-primary)' }}>Agent Beta Speed Trend</span>
          {betaPath ? (
            <svg className="chart-svg" viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
              <path
                d={betaPath}
                fill="none"
                stroke="var(--beta-primary)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Reference Gridlines */}
              <line x1="0" y1={chartHeight - padding} x2={chartWidth} y2={chartHeight - padding} stroke="rgba(255,255,255,0.05)" strokeDasharray="3" />
            </svg>
          ) : (
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', margin: 'auto' }}>
              Waiting for data...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
