// The user messages of Counter-Strike 1.6 that the page of a game server shows (spec 15, step 7): the HUD, the kill
// feed, the score board, the chat and the menus. Each reader takes the bytes of one message and gives its fields.
// The layouts are those of ReGameDLL_CS (`player.cpp`, `multiplay_gamerules.cpp`, `weapons.cpp`), read on 2026-12-03.

import { Reader, latin1 } from './bits.js';

const utf8 = new TextDecoder('utf-8');
/** A string of a message: names and chat lines are UTF-8, the game's keys are plain ASCII. */
const text = (r) => utf8.decode(r.string());
const coord = (r) => r.i16() / 8;
/** The rest of the strings of a message, as many as there are. */
function strings(r) {
  const out = [];
  while (!r.done) out.push(text(r));
  return out;
}

/** The weapon ids of CS (weapontype.h), for a weapon that the server's WeaponList did not name yet. */
export const WEAPON_IDS = {
  1: 'p228', 2: 'shield', 3: 'scout', 4: 'hegrenade', 5: 'xm1014', 6: 'c4', 7: 'mac10', 8: 'aug', 9: 'smokegrenade', 10: 'elite', 11: 'fiveseven',
  12: 'ump45', 13: 'sg550', 14: 'galil', 15: 'famas', 16: 'usp', 17: 'glock18', 18: 'awp', 19: 'mp5', 20: 'm249', 21: 'm3', 22: 'm4a1', 23: 'tmp',
  24: 'g3sg1', 25: 'flashbang', 26: 'deagle', 27: 'sg552', 28: 'ak47', 29: 'knife', 30: 'p90',
};

/** CS team names as the page names its sides. */
export const TEAMS = { TERRORIST: 'T', CT: 'CT', SPECTATOR: 'SPECTATOR', UNASSIGNED: 'UNASSIGNED' };

/** "weapon_mp5navy" -> "mp5": the weapon keys of the page (src/shared/weapons.js). */
export function weaponOfClass(name) {
  const key = String(name).replace(/^weapon_/, '');
  return key === 'mp5navy' ? 'mp5' : key === 'shieldgun' ? 'shield' : key;
}

/** "events/ak47.sc" -> "ak47", "events/mp5n.sc" -> "mp5", "events/elite_left.sc" -> "elite"; null for another script. */
export function weaponOfEvent(script) {
  const m = /^events\/(\w+)\.sc$/.exec(script ?? '');
  if (!m) return null;
  const name = m[1];
  if (name === 'mp5n') return 'mp5';
  if (name.startsWith('elite_')) return 'elite';
  return EVENT_WEAPONS.has(name) ? name : null;
}
const EVENT_WEAPONS = new Set(['ak47', 'aug', 'awp', 'deagle', 'famas', 'fiveseven', 'g3sg1', 'galil', 'glock18', 'knife', 'm249', 'm3', 'm4a1', 'mac10',
  'p228', 'p90', 'scout', 'sg550', 'sg552', 'tmp', 'ump45', 'usp', 'xm1014']);

const READERS = {
  Health: (r) => ({ health: r.u8() }),
  Battery: (r) => ({ armor: r.i16() }),
  ArmorType: (r) => ({ helmet: r.u8() === 1 }),
  Money: (r) => ({ money: r.i32(), flash: r.done ? false : r.u8() === 1 }),
  // state 1: the weapon in the hand. A clip of -1 (255): a weapon without one (the knife, a grenade).
  CurWeapon: (r) => ({ active: r.u8() !== 0, id: r.u8(), clip: r.i8() }),
  AmmoX: (r) => ({ ammo: r.u8(), count: r.u8() }),
  WeaponList: (r) => {
    const name = latin1(r.string());
    return { name, key: weaponOfClass(name), ammo: r.i8(), maxAmmo: r.u8(), ammo2: r.i8(), maxAmmo2: r.u8(), slot: r.i8(), position: r.i8(), id: r.u8(), flags: r.u8() };
  },
  DeathMsg: (r) => ({ killer: r.u8(), victim: r.u8(), headshot: r.u8() !== 0, weapon: latin1(r.string()) }),
  ScoreInfo: (r) => ({ slot: r.u8(), frags: r.i16(), deaths: r.i16(), classId: r.i16(), teamId: r.i16() }),
  TeamInfo: (r) => {
    const slot = r.u8();
    const name = latin1(r.string());
    return { slot, name, team: TEAMS[name] ?? name };
  },
  // flags: 1 dead, 2 the bomb, 4 the VIP.
  ScoreAttrib: (r) => {
    const slot = r.u8();
    const flags = r.u8();
    return { slot, dead: (flags & 1) !== 0, bomb: (flags & 2) !== 0, vip: (flags & 4) !== 0 };
  },
  SayText: (r) => {
    const sender = r.u8();
    return { sender, format: text(r), args: strings(r) };
  },
  // dest: 1 notify, 2 console, 3 the chat, 4 the centre of the screen.
  TextMsg: (r) => ({ dest: r.u8(), format: text(r), args: strings(r) }),
  ShowMenu: (r) => ({ keys: r.u16(), time: r.i8(), more: r.u8() !== 0, text: text(r) }),
  StatusIcon: (r) => {
    const status = r.u8();
    const sprite = latin1(r.string());
    return { status, sprite, color: status && !r.done ? [r.u8(), r.u8(), r.u8()] : null };
  },
  // Times in units of 1/4096 s (FFADE): the fade, then the hold at full; flags 1 out, 2 modulate, 4 stay.
  ScreenFade: (r) => ({ duration: r.u16() / 4096, hold: r.u16() / 4096, flags: r.u16(), color: [r.u8(), r.u8(), r.u8()], alpha: r.u8() }),
  // Amplitude in units, the seconds, the new offsets a second.
  ScreenShake: (r) => ({ amplitude: r.u16() / 4096, duration: r.u16() / 4096, frequency: r.u16() / 256 }),
  Damage: (r) => ({ armor: r.u8(), damage: r.u8(), bits: r.i32(), from: [coord(r), coord(r), coord(r)] }),
  SetFOV: (r) => ({ fov: r.u8() }),
  Radar: (r) => ({ slot: r.u8(), origin: [coord(r), coord(r), coord(r)] }),
  BarTime: (r) => ({ seconds: r.i16(), done: 0 }),
  // The bar of one who goes on with a job: `done` is the part that is over.
  BarTime2: (r) => ({ seconds: r.i16(), done: r.i16() / 100 }),
  RoundTime: (r) => ({ seconds: r.i16() }),
  TeamScore: (r) => {
    const name = latin1(r.string());
    return { team: TEAMS[name] ?? name, score: r.i16() };
  },
  HideWeapon: (r) => ({ flags: r.u8() }),
  Crosshair: (r) => ({ on: r.u8() !== 0 }),
  ResetHUD: () => ({}),
  InitHUD: () => ({}),
  // The MOTD comes in parts: more 1 while parts follow.
  MOTD: (r) => ({ more: r.u8() !== 0, text: text(r) }),
  ServerName: (r) => ({ name: text(r) }),
  ReloadSound: (r) => ({ volume: r.u8(), shotgun: r.u8() === 0 }),
  StatusValue: (r) => ({ index: r.u8(), value: r.i16() }),
  StatusText: (r) => ({ index: r.u8(), text: text(r) }),
  NVGToggle: (r) => ({ on: r.u8() !== 0 }),
  // A call of the radio or of the round ("%!MRAD_terwin"), from the player of `sender`, at a pitch (100 normal).
  SendAudio: (r) => ({ sender: r.u8(), code: text(r), pitch: r.done ? 100 : r.i16() }),
  // The bomb lies at `origin`: dropped, or planted with `planted`.
  BombDrop: (r) => ({ origin: [coord(r), coord(r), coord(r)], planted: r.u8() !== 0 }),
  BombPickup: () => ({}),
  // A hostage on the radar of the CTs; `first` is its first message, which makes the mark flash.
  HostagePos: (r) => ({ first: r.u8() === 1, index: r.u8(), origin: [coord(r), coord(r), coord(r)] }),
  HostageK: (r) => ({ index: r.u8() }),
  // The texts of the game in the middle of the screen; `hint` is one of its hints.
  HudText: (r) => ({ format: text(r), hint: false, args: [] }),
  HudTextPro: (r) => ({ format: text(r), hint: r.done ? false : r.u8() !== 0, args: [] }),
  HudTextArgs: (r) => {
    const format = text(r);
    const hint = r.u8() !== 0;
    const count = Math.min(4, r.u8());
    return { format, hint, args: Array.from({ length: count }, () => text(r)) };
  },
};

/**
 * One user message as fields, or null for a message that the page does not read. A message that is shorter than
 * its layout gives null too: a plugin may send a message of the game with other bytes.
 */
export function readUser(name, data) {
  const read = READERS[name];
  if (!read) return null;
  try {
    return read(new Reader(data));
  } catch {
    return null;
  }
}
