import { ArraySchema, MapSchema, Schema, type } from '@colyseus/schema';
import type {
  IslandStateShape,
  PlayerStateShape,
  MobStateShape,
  PlotStateShape,
  RockStateShape,
} from '@qztycoon/shared';

/** Field names/types mirror PlayerStateShape in @qztycoon/shared exactly. */
export class PlayerState extends Schema implements PlayerStateShape {
  @type('string') id = '';
  @type('string') name = '';
  @type('uint32') color = 0;
  @type('float32') x = 0;
  @type('float32') y = 0;
  @type('float32') z = 0;
  @type('float32') rotY = 0;
  @type('int8') plot = -1;
  @type('float64') cash = 0;
  @type({ map: 'number' }) carried = new MapSchema<number>();
  @type({ map: 'number' }) mined = new MapSchema<number>();
  @type({ map: 'number' }) dinos = new MapSchema<number>();
  @type({ map: 'number' }) fossils = new MapSchema<number>();
  @type('uint32') boneDust = 0;
  @type('uint32') power = 0;
  @type(['string']) shopBought = new ArraySchema<string>();
  @type('string') region = 'volcano';
  @type('float32') hp = 100;
  @type('float32') maxHp = 100;
  @type('boolean') ko = false;
  @type(['string']) squad = new ArraySchema<string>();
  @type('uint32') squadPower = 0;
  @type(['string']) islands = new ArraySchema<string>();
  @type('string') weapon = 'pickaxe';
  @type('uint8') bombs = 0;
  @type('string') mount = '';
  @type(['string']) found = new ArraySchema<string>();
  @type('uint32') embers = 0;
  @type('uint32') embersEarned = 0;
  @type(['string']) emberItems = new ArraySchema<string>();
  @type('uint16') reforges = 0;
  @type('string') hat = '';
  /** Wave 2 (parties): always '' for now. */
  @type('string') party = '';
}

/** Field names/types mirror MobStateShape in @qztycoon/shared exactly. */
export class MobState extends Schema implements MobStateShape {
  @type('string') id = '';
  @type('string') kind = '';
  @type('string') region = 'volcano_mine';
  @type('float32') x = 0;
  @type('float32') z = 0;
  @type('float32') rotY = 0;
  @type('float32') hp = 0;
  @type('float32') maxHp = 0;
  @type('boolean') alive = true;
  @type('string') target = '';
  @type('string') species = '';
}

/** Field names/types mirror RockStateShape in @qztycoon/shared exactly. */
export class RockState extends Schema implements RockStateShape {
  @type('uint8') index = 0;
  @type('string') ore = 'stone';
  @type('float32') hp = 0;
  @type('boolean') alive = true;
}

/** Field names/types mirror PlotStateShape in @qztycoon/shared exactly. */
export class PlotState extends Schema implements PlotStateShape {
  @type('uint8') index = 0;
  @type('string') ownerId = '';
  @type('string') ownerName = '';
  @type('uint32') ownerColor = 0;
  @type('boolean') reserved = false;
  @type(['string']) owned = new ArraySchema<string>();
  @type('float64') vault = 0;
  @type({ map: 'number' }) furnace = new MapSchema<number>();
}

export class IslandState extends Schema implements IslandStateShape {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type([PlotState]) plots = new ArraySchema<PlotState>();
  @type([RockState]) rocks = new ArraySchema<RockState>();
  @type({ map: MobState }) mobs = new MapSchema<MobState>();
  @type('float64') serverTime = 0;
  @type('string') shopDay = '';
  @type('string') eruptionPhase = 'calm';
  @type('float64') eruptionEndsAt = 0;
  @type('uint32') eruptionCycle = 0;
}
