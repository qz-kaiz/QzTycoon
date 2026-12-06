import { MapSchema, Schema, type } from '@colyseus/schema';
import type { IslandStateShape, PlayerStateShape } from '@forgefall/shared';

/** Field names/types mirror PlayerStateShape in @forgefall/shared exactly. */
export class PlayerState extends Schema implements PlayerStateShape {
  @type('string') id = '';
  @type('string') name = '';
  @type('uint32') color = 0;
  @type('float32') x = 0;
  @type('float32') y = 0;
  @type('float32') z = 0;
  @type('float32') rotY = 0;
}

export class IslandState extends Schema implements IslandStateShape {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type('float64') serverTime = 0;
}
