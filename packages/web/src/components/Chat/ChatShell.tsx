import React, { useRef, useEffect } from 'react';
import { MessageList } from './MessageList';
import { ChatInput } from './ChatInput';
import type { ChatMessage } from '../../types';
import type { SurfaceModel } from '../../vendor/a2ui/web_core/index';
import type { ReactComponentImplementation } from '../../vendor/a2ui/react/adapter';

const PHASES = [
  { id: 'discover', label: 'Discover' },
  { id: 'design', label: 'Design' },
  { id: 'generate', label: 'Generate' },
  { id: 'review', label: 'Review' },
  { id: 'handoff', label: 'Handoff' },
  { id: 'deploy', label: 'Deploy' },
];

interface ChatShellProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  streamingText: string;
  streamingSurfaceIds?: string[];
  onSend: (text: string) => void;
  getSurface: (id: string) => SurfaceModel<ReactComponentImplementation> | undefined;
  currentPhase?: string;
}

export function ChatShell({ messages, isStreaming, streamingText, streamingSurfaceIds, onSend, getSurface, currentPhase = 'discover' }: ChatShellProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeIdx = PHASES.findIndex(p => p.id === currentPhase);

  // Auto-scroll to bottom on new messages or streaming updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, streamingSurfaceIds]);

  return (
    <div id="chat-ui" className="chat-container">
      <div className="chat-phase">
        {PHASES.map((phase, i) => {
          const status = i < activeIdx ? 'completed' : i === activeIdx ? 'active' : '';
          return (
            <React.Fragment key={phase.id}>
              {i > 0 && <span className={`chat-phase-connector${i <= activeIdx ? ' completed' : ''}`} />}
              <span className="chat-phase-step">
                <span className={`chat-phase-dot ${status}`} />
                <span>{phase.label}</span>
              </span>
            </React.Fragment>
          );
        })}
      </div>
      <div className="chat-messages">
        <div className="chat-messages-inner">
          <MessageList
            messages={messages}
            isStreaming={isStreaming}
            streamingText={streamingText}
            streamingSurfaceIds={streamingSurfaceIds}
            getSurface={getSurface}
          />
          <div ref={messagesEndRef} />
        </div>
      </div>
      <ChatInput onSend={onSend} disabled={isStreaming} />
    </div>
  );
}
