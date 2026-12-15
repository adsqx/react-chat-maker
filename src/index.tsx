import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { DEFAULT_MESSAGE_PATH, ChatEngine, FieldRenderer, messageFieldTag, metadataKey, pickPath, type ChatEngineOptions } from '@adsq/chat-maker-core';

export interface ChatMakerHandle {
  feed: (chunk: any | any[]) => void;     // push streamed chunk(s) — the "API"
  reset: () => void;
  getMessages: () => any[];               // serialize-friendly plain objects (persist to DB/localStorage)
  setMessages: (msgs: any[]) => void;     // restore a saved conversation
}

export interface ChatMakerProps extends ChatEngineOptions {
  initialMessages?: any[];
  /** Render-prop "template": receives each message, returns its UI (any layout). */
  children?: (message: any) => React.ReactNode;
  className?: string;
  messageKey?: (m: any) => string | number;
}

export const ChatMaker = forwardRef<ChatMakerHandle, ChatMakerProps>(function ChatMaker(props, ref) {
  const { initialMessages, children, className, messageKey, ...engineOpts } = props;

  const engineRef = useRef<ChatEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ChatEngine(engineOpts);
    if (initialMessages && initialMessages.length) engineRef.current.setMessages(initialMessages);
  }
  const [messages, setMessages] = useState<any[]>(() => engineRef.current!.getMessages());

  useImperativeHandle(ref, () => ({
    feed: (chunk) => setMessages(engineRef.current!.feed(chunk)),
    reset: () => { engineRef.current!.reset(); setMessages([]); },
    getMessages: () => engineRef.current!.getMessages(),
    setMessages: (msgs) => { engineRef.current!.setMessages(msgs); setMessages(engineRef.current!.getMessages()); },
  }), []);

  const roleField = engineOpts.roleField ?? 'role';
  const idField = engineOpts.idField ?? 'message.message_id';

  return (
    <div className={className}>
      {messages.map((m, index) => (
        <div
          key={messageKey ? messageKey(m) : JSON.stringify([
            m.id ?? metadataKey(pickPath(m, idField)) ?? index,
            engineOpts.splitOnRoleChange ? m.role : null
          ])}
          className="chat-message"
          data-role={metadataKey(pickPath(m, roleField)) ?? m.role}
        >
          {children ? children(m) : (
            <MessageField message={m} path={engineOpts.contentField || DEFAULT_MESSAGE_PATH}
              className="chat-answer" role="article" aria-label={metadataKey(pickPath(m, roleField)) ?? m.role} />
          )}
        </div>
      ))}
    </div>
  );
});

export interface MessageFieldProps {
  message: any;
  /** dot/bracket path with || fallbacks, e.g. "content || choices[0].delta.content". */
  path: string;
  complete?: boolean;
  className?: string;
  /** host tag, default 'div'. */
  as?: string;
  role?: React.AriaRole;
  'aria-label'?: string;
}

/** Incremental safe DOM rendering for one Markdown field. */
export function MessageField({ message, path, complete, className, as, role, 'aria-label': label }: MessageFieldProps) {
  const hostRef = useRef<HTMLElement | null>(null);
  const boundHost = useRef<HTMLElement | null>(null);
  const rendererRef = useRef<FieldRenderer | null>(null);
  const Tag = messageFieldTag(as) as any;

  useEffect(() => {
    if (hostRef.current !== boundHost.current) {
      boundHost.current = hostRef.current;
      rendererRef.current = hostRef.current ? new FieldRenderer(hostRef.current) : null;
    }
    rendererRef.current?.project(message, path, complete ?? !!message?.complete);
  }, [message, path, complete, Tag]);
  return <Tag ref={hostRef} className={className} role={role} aria-label={label} />;
}
