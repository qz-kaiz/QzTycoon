import type { OreId } from './economy';
/** Client → server and server → client message names and payloads. */

export const C2S = {
  /** Client movement update, sent at CLIENT_SEND_HZ. */
  MOVE: 'move',
  /** Claim a free plot. Payload: ClaimPlotMessage. Must be within BUTTON_RANGE of its button. */
  CLAIM_PLOT: 'claimPlot',
  /** Say something in island chat. Payload: ChatSendMessage. */
  CHAT: 'chat',
  /** Swing at an ore rock. Payload: MineMessage. Within MINE_RANGE, at most one per MINE_SWING_MS. */
  MINE: 'mine',
  /** Empty your backpack into your furnace. Payload: none. Within BUTTON_RANGE of your furnace. */
  DEPOSIT: 'deposit',
  /** Turn your vault into cash. Payload: none. Within BUTTON_RANGE of your vault. */
  COLLECT: 'collect',
  /** Buy an upgrade. Payload: BuyMessage. Within BUTTON_RANGE of its slot on your own plot. */
  BUY: 'buy',
  /** Revive one dino from a full fossil set. Payload: DinoIdMessage. Within BUTTON_RANGE of your Fossil Lab. */
  REVIVE: 'revive',
  /** Craft one fossil piece with bone dust. Payload: DinoIdMessage. Within BUTTON_RANGE of your Fossil Lab. */
  CRAFT_PIECE: 'craftPiece',
  /** Buy a dino from today's shop. Payload: DinoIdMessage. Within BUTTON_RANGE of DINO_SHOP_POS. */
  BUY_DINO: 'buyDino',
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
  /** Your swing landed (for hit effects and floating "+2 Copper"). Payload: MinedMessage. Sent to the miner only. */
  MINED: 'mined',
  /** A purchase succeeded (build pop-in + coin effect). Payload: BoughtMessage. Broadcast. */
  BOUGHT: 'bought',
  /** Cash went into your pocket from the vault (flying coins). Payload: CollectedMessage. Sent to the owner. */
  COLLECTED: 'collected',
  /** You dug up a fossil piece. Payload: FossilFoundMessage. Sent to the finder. */
  FOSSIL_FOUND: 'fossilFound',
  /** Someone revived or bought a dino (celebration + chat line). Payload: DinoGainedMessage. Broadcast. */
  DINO_GAINED: 'dinoGained',
} as const;

export interface DinoIdMessage {
  id: string;
}

export interface FossilFoundMessage {
  id: string;
  /** Pieces of this species now waiting at the Fossil Lab. */
  pieces: number;
  /** Pieces a full set needs. */
  need: number;
  /** Bone dust gained with it. */
  dust: number;
  /** True if this was the first piece ever of this species for the player (new Dino-dex entry). */
  firstFind: boolean;
}

export interface DinoGainedMessage {
  /** Session id of the player who got it. */
  player: string;
  id: string;
  /** Level after gaining it (1 = new dino). */
  level: number;
  how: 'revived' | 'bought';
}

export interface MineMessage {
  rock: number;
}

export interface MinedMessage {
  rock: number;
  /** Damage dealt by this swing. */
  damage: number;
  /** True if the rock broke on this swing. */
  broke: boolean;
  ore: OreId;
  /** Ore added to the backpack (0 if it was full or the rock did not break). */
  gained: number;
}

export interface BuyMessage {
  id: string;
}

export interface BoughtMessage {
  plot: number;
  id: string;
}

export interface CollectedMessage {
  amount: number;
  /** True when the Auto-Collector did it. */
  auto: boolean;
}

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
  | 'chat_slow'
  | 'mine_too_far'
  | 'mine_weak_pickaxe'
  | 'backpack_full'
  | 'need_plot'
  | 'station_too_far'
  | 'nothing_to_deposit'
  | 'furnace_full'
  | 'vault_empty'
  | 'buy_locked'
  | 'buy_not_discovered'
  | 'buy_too_poor'
  | 'buy_owned'
  | 'progress_loaded'
  | 'dino_not_enough_pieces'
  | 'dino_max_level'
  | 'dino_not_found_yet'
  | 'dino_too_little_dust'
  | 'shop_not_in_shop'
  | 'shop_already_bought'
  | 'shop_too_poor';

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
