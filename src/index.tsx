import React, { memo, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  DEFAULT_MESSAGE_PATH, FieldRenderer, messageFieldTag, metadataKey, pickPath, rowKey,
  type ChatEngineOptions, type ChatMakerHandle, type ChatMessage
} from '@adsq/chat-maker-core';
import { createHistory, type Row } from './history.js';

export type { ChatMakerHandle, ChatMakerHandle as ChatController, ChatMessage, ChatEngineOptions, FieldModes } from '@adsq/chat-maker-core';

export interface ChatMakerProps<T extends object = ChatMessage> extends ChatEngineOptions {
  ref?: React.Ref<ChatMakerHandle<T>>;
  initialMessages?: readonly T[];
  /** A custom template replaces the default body, even when it returns null. */
  template?: (message: T) => React.ReactNode;
  /** JSX shorthand for template. An explicit template takes precedence. */
  children?: (message: T) => React.ReactNode;
  className?: string;
  messageKey?: (message: T) => string | number;
}

function defaultKey(message: object, index: number, idField: string, split: boolean) {
  const id = metadataKey(pickPath(message, 'id')) ?? metadataKey(pickPath(message, idField));
  return id === undefined ? 'anonymous:' + index :
    'id:' + rowKey(id, metadataKey(pickPath(message, 'role')), split);
}

export function ChatMaker<T extends object = ChatMessage>(props: ChatMakerProps<T>) {
  const { ref, initialMessages, template, children, className, messageKey, ...options } = props;
  const [history] = useState(() => createHistory<T>(options, initialMessages));
  const rows = useSyncExternalStore(history.rows.subscribe, history.rows.read, history.rows.read);
  useLayoutEffect(() => history.setCustomKey(messageKey), [history, messageKey]);
  useImperativeHandle(ref, () => history.api, [history]);

  return (
    <div className={className}>
      {rows.map((row, index) => (
        <MessageRow
          key={messageKey ? messageKey(row.read()) : defaultKey(row.read(), index,
            options.idField ?? 'message.message_id', !!options.splitOnRoleChange)}
          row={row}
          template={template ?? children}
          roleField={options.roleField ?? 'role'}
          path={options.contentField || DEFAULT_MESSAGE_PATH}
        />
      ))}
    </div>
  );
}

interface RowProps<T extends object> {
  row: Row<T>;
  template?: ChatMakerProps<T>['template'];
  roleField: string;
  path: string;
}

function RowView<T extends object>({ row, roleField, template, path }: RowProps<T>) {
  const message = useSyncExternalStore(row.subscribe, row.read, row.read);
  const role = metadataKey(pickPath(message, roleField)) ?? metadataKey(pickPath(message, 'role'));
  return (
    <div className="chat-message" data-role={role}>
      {template ? template(message) : (
        <MessageField message={message} path={path} className="chat-answer" role="article" aria-label={role} />
      )}
    </div>
  );
}

// Preserve the generic call signature through React.memo.
const MessageRow = memo(RowView) as typeof RowView;

export interface MessageFieldProps<T = unknown> {
  message: T;
  /** Dot/bracket path with || fallbacks, e.g. "content || choices[0].delta.content". */
  path: string;
  complete?: boolean;
  className?: string;
  /** Safe HTML container, default 'div'. */
  as?: string;
  role?: React.AriaRole;
  'aria-label'?: string;
}

/** Incremental safe DOM rendering for one Markdown field. */
export function MessageField<T>({ message, path, complete, className, as, role, 'aria-label': label }: MessageFieldProps<T>): React.JSX.Element {
  const hostRef = useRef<HTMLElement | null>(null);
  const binding = useRef<{ host: HTMLElement; renderer: FieldRenderer } | null>(null);
  const tag = messageFieldTag(as);
  const selected: unknown = pickPath(message, path);
  const done = complete ?? !!pickPath(message, 'complete');

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (binding.current?.host !== host) {
      binding.current = { host, renderer: new FieldRenderer(host) };
    }
    binding.current.renderer.projectValue(selected, path, done);
  }, [selected, done, path, tag]);
  return React.createElement(tag, { ref: hostRef, className, role, 'aria-label': label });
}
