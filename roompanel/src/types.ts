// The seam. Everything in this library is written against the two interfaces below and knows
// nothing else about the game that mounts it.
//
// That is not politeness, it is the reason the panel can exist at all. "Who is in this room, what
// is their ping, kick that one, hand the room to this one" is the same panel in every networked
// game ever written, but the *transport* underneath it is different every time — Steam lobbies, a
// WebSocket relay, a WebRTC mesh, a fixture during development. A panel that imported any one of
// them would be a panel for one game. So the host game implements {@link RoomPort} over whatever
// it has, and gets the whole surface — roster, host controls, tuning, voice — for it.
//
// Strings in, strings out: `id` is whatever the transport calls a peer, opaque here.

import type { VoiceBackend } from './voice/backend';

/** Why somebody is not in the room any more: their own doing, their network's, or the host's. */
export type Departure = 'left' | 'timeout' | 'kicked';

/** One person at a machine's controllers. */
export type RoomPlayer = {
	name: string;
	/** Any CSS colour: the one the match draws this player in. */
	color?: string;
	/** Team of this human seat during an active team match. */
	team?: string | number;
	ready?: boolean;
};

export type RoomMember = {
	id: string;
	name: string;
	isSelf: boolean;
	isHost: boolean;
	/** Round trip in ms. Undefined where there is nothing to measure yet, or for yourself. */
	pingMs?: number;
	jitterMs?: number;
	lossPercent?: number;
	/** Voice language flags, in preference order. */
	languages?: readonly string[];
	/** Percent loaded, independently of the member status. */
	progress?: number;
	/** Reached through a TURN server. Marked, because it is what a high ping is made of; the ordinary ways are not. */
	turn?: boolean;
	/** Out of contact, with their place kept: drawn instead of a ping. */
	reconnecting?: boolean;
	/**
	 * Who plays at that machine — one machine may seat several. An empty list is a machine that
	 * watches. Omit where the question has no answer yet.
	 */
	players?: readonly RoomPlayer[];
	/** Where that machine is, when it is not where everybody else is: "Waiting for the next match". */
	status?: string;
};

/**
 * What is possible here, as opposed to what is permitted. A `false` **hides** the control: a
 * transport that cannot kick should not draw a Kick button that rejects, and one with no
 * friend-picker should not offer to open one.
 *
 * Being host is a separate question, asked through {@link RoomPort.isHost}. Both must be true
 * before a host-only control is drawn.
 */
export type RoomPowers = {
	kick: boolean;
	/** Also false for as long as the room cannot change hands, e.g. while a match runs. */
	transferHost: boolean;
	/** Why the room cannot change hands just now, for a host who is leaving it. Translated. */
	transferHostNote?: string;
	invite: boolean;
	/**
	 * Input delay / rollback rows: sliders for the host, one line to read for everyone else. False
	 * for a game that does not run rollback netcode.
	 */
	tuning: boolean;
	/** Whether host management is currently available. Defaults to true when the port provides it. */
	manage?: boolean;
	/** The host's global voice switch. False leaves every voice control out, including the badge. */
	voice: boolean;
};

/** The two numbers a rollback match is tuned by, plus whether the tuner is driving them. */
export type TuningState = {
	inputDelay: number;
	rollbackFrames: number;
	autoDelay: boolean;
	autoRollback: boolean;
	/** Upper bound of both sliders — the game's own, not this library's business to invent. */
	max: number;
};

/** A patch of {@link TuningState}. Only the keys present are changed. */
export type TuningPatch = Partial<Omit<TuningState, 'max'>>;

/**
 * Everything the panel needs from the game, and nothing else.
 *
 * Nothing here may throw synchronously, and only {@link transferHost} is waited on: a button press
 * asks, the room answers by changing, and the change arrives through {@link onChange}. That is what
 * makes the same panel correct on a transport that round-trips a kick through a server and one
 * that applies it locally.
 */
export interface RoomPort {
	/** False outside a room — the panel refuses to open and the mic badge is not drawn. */
	inRoom(): boolean;
	/** This machine's own peer id, or null outside a room. */
	selfId(): string | null;
	isHost(): boolean;
	members(): readonly RoomMember[];
	/** Whether the guest has saved the current host. Undefined hides the action. */
	hostSaved?(id: string): boolean | undefined;
	toggleSavedHost?(id: string): void;
	/** Why this peer, who has just gone, went. Omit where the transport cannot say: they left. */
	departure?(id: string): Departure | undefined;
	powers(): RoomPowers;

	/**
	 * Remove this peer. The host is expected to make it **stick until the room closes** — a kick
	 * a player can undo by pressing Join again is not a kick — but how that is enforced belongs to
	 * the transport, so it is deliberately not modelled here.
	 */
	kick(id: string): void;
	/**
	 * Hand the room over. Resolves once the other member is the host. Rejects when the room stays
	 * where it is, with a `peer` on the error when the next host cannot reach that member.
	 */
	transferHost(id: string): Promise<void>;
	/**
	 * Leave the room and take this player wherever the game goes from there. For the host it closes
	 * the room. The player has already been asked: see {@link RoomPanelController.leave}.
	 */
	leave(): void;
	/** Open the transport's native invite surface, if it has one. */
	invite(): void;
	/** Host-only management overlay. */
	manage?(): void;

	/** Null when this game has no tuning to show ({@link RoomPowers.tuning} false). */
	tuning(): TuningState | null;
	setTuning(patch: TuningPatch): void;

	/**
	 * The host's global voice switch, replicated to everyone. While false, no microphone is
	 * captured and nothing is played anywhere in the room, whatever each player has chosen for
	 * themselves — a room that has to be quiet is quiet.
	 */
	voiceAllowed(): boolean;
	/** Host only. Ignored elsewhere; the panel does not draw the control for anyone else. */
	setVoiceAllowed(on: boolean): void;

	/** Has the host silenced this member for the whole room? Replicated, like the switch above. */
	hostMuted(id: string): boolean;
	/** Host only. */
	setHostMuted(id: string, on: boolean): void;

	/**
	 * Fires when the roster, the host, the powers or the voice switch may have changed.
	 *
	 * Not for pings and not for tuning numbers: those move constantly, and a re-render per change
	 * would repaint the panel many times a second to move one digit. The panel polls those on its
	 * own slow timer while it is open.
	 */
	onChange(cb: () => void): () => void;
}

/**
 * The datagram lane voice rides on: unreliable, unordered, and never retransmitted.
 *
 * Deliberately its own interface rather than a method on {@link RoomPort}. Everything there is
 * room state that changes when somebody does something; this is a steady stream of packets that
 * no UI ever touches, and keeping the two apart is what stops "the panel's seam" from quietly
 * becoming "the network".
 *
 * A late voice packet is worth nothing — the moment it described has passed — so there is no
 * reliable option here at all. Dropping is the correct handling of a drop.
 */
export interface VoiceTransport {
	/** This machine's peer id, as it will appear as `from` on everyone else's side. */
	selfId: string;
	/** Hard cap on one datagram. The encoder packs frames to fit and never exceeds it. */
	maxBytes: number;
	send(to: 'all' | string, data: Uint8Array): void;
	/** Send a room attention signal to one member using reliable delivery. */
	sendAttention?(to: string): void;
	/** Reliable preset message or attention reply. Deliver through onPacket. */
	sendSignal?(to: string, data: Uint8Array): void;
	onPacket(cb: (from: string, data: Uint8Array) => void): () => void;
}

/** i18n hook. Defaults to identity, which is a usable English UI, not a placeholder. */
export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export type RoomPanelOpts = {
	/** Explicit profile preference, sampled once on room entry. Off by default. */
	defaultMic?: () => boolean;
	/** Optional localStorage key for this game’s voice settings. */
	voicePreferencesKey?: string;
	/** Notification volume from 0 to 1. */
	noticeVolume?: () => number;
	room: RoomPort;
	/** Omit to build the panel with no voice chat at all — roster and host controls only. */
	voice?: VoiceTransport;
	/**
	 * Where the audio itself comes from. Defaults to `WebCodecsVoiceBackend` (getUserMedia +
	 * Opus), which works on every platform this library does, Electron included.
	 *
	 * It is a *build-wide* choice, never a per-peer one: a codec is an agreement between two
	 * machines, so a room whose members ran different backends would be a room of people who
	 * cannot hear each other. See `voice/backend.ts`.
	 */
	voiceBackend?: VoiceBackend;
	t?: Translate;
	/**
	 * How long `info` must be held to mean "toggle my microphone" rather than "open the panel",
	 * in rendered frames. Default 24 — about 0.4s at 60fps, long enough not to fire on a press
	 * that was meant as a tap, short enough not to feel like a wait.
	 */
	holdFrames?: number;
	/**
	 * Open the panel on the keyboard's Tab too. Asked at each press: answer false where Tab has
	 * another job, such as walking the tabs of a settings panel.
	 */
	tabKey?: () => boolean;
	/** Give info the same gesture as Tab: tap to toggle, hold to show the panel until release. */
	infoShowsPanel?: boolean;
};
