import { actionLine } from "../lib/chat-state";
import type { ChatAction, ChatMessage } from "../lib/types";

const ACTION_COLOR: Record<ChatAction["status"], string> = {
  executed: "text-up",
  rejected: "text-down",
  skipped: "text-muted",
  pending: "text-muted",
};

/** The user's own text, right-aligned. */
export function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-sm bg-raised px-2 py-1 text-sm">{text}</p>
    </div>
  );
}

/** The thinking line shown while a reply is being worked on. */
export function Thinking() {
  return (
    <p data-testid="chat-thinking" className="text-xs text-muted">
      Thinking
    </p>
  );
}

/** One stored message: user text, or the assistant reply with one status line per action. */
export function ChatMessageItem({ message }: { message: ChatMessage }) {
  if (message.role === "user") return <UserBubble text={message.content} />;
  if (message.status === "running") return <Thinking />;
  return (
    <div data-testid="chat-reply" data-status={message.status} className="text-sm">
      <p className="whitespace-pre-wrap break-words">{message.content}</p>
      {message.actions && message.actions.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {message.actions.map((action) => (
            <li key={action.action_id} data-status={action.status} className={`text-xs ${ACTION_COLOR[action.status]}`}>
              {actionLine(action)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
