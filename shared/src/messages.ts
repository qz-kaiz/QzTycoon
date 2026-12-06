/** Client → server and server → client message names and payloads. */

export const C2S = {
  /** Client movement update, sent at CLIENT_SEND_HZ. */
  MOVE: 'move',
  /** Claim a free plot. Payload: ClaimPlotMessage. Must be within BUTTON_RANGE of its button. */
  CLAIM_PLOT: 'claimPlot',
  /** Say something in island chat. Payload: ChatSendMessage. */
  CHAT: 'chat',
} as const;

export const S2C = {
  /** Server rejected a movement and the client must snap to this position. */
  CORRECT_POSITION: 'correctPosition',
  /** A short message for the player (toast). Payload: NoticeMessage. */
  NOTICE: 'notice',
  /** A chat line for everyone. Payload: ChatMessage. */
  CHAT: 'chat',
  /** Recent chat, sent once on join. Payload: ChatMessage[]. */
  CHAT_HISTORY: 'chatHistory',
} as const;

export interface ChatSendMessage {
  text: string;
}

export interface ChatMessage {
  /** Increasing per room. */
  id: number;
  /** Sender's session id; '' for system lines (joins, claims). */
  from: string;
  name: string;
  color: number;
  /** Already sanitized and filtered by the server. */
  text: string;
  system: boolean;
}

export interface ClaimPlotMessage {
  plot: number;
}

export type NoticeCode =
  | 'plot_claimed'
  | 'plot_restored'
  | 'plot_taken'
  | 'plot_too_far'
  | 'plot_already_own'
  | 'plot_invalid'
  | 'chat_slow';

export interface NoticeMessage {
  code: NoticeCode;
  /** True for refusals, shown in red. */
  error: boolean;
  /** Ready-to-show text. */
  text: string;
}

export interface MoveMessage {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface CorrectPositionMessage {
  x: number;
  y: number;
  z: number;
}

/** WebSocket close codes the server uses when it removes a player on purpose. */
export const CLOSE_CODE = {
  /** The same account joined from another tab or device; this connection should not retry. */
  REPLACED: 4001,
} as const;
