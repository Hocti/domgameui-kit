// One key, two gestures, and the lifetime of everything else in this library.
//
// `info` **tapped** opens and closes the panel. `info` **held** turns your microphone on and off
// without opening anything — because the moment you actually want that is mid-rally, when opening
// a panel over the match is the last thing you want. Two gestures on one key, rather than a
// second key nobody would find.
//
// That forces the reading to happen here, on the raw system channel, rather than in the panel's
// own `captureInput`: a UI input arrives as a *tap*, and controlwrap raises a tap on the frame the
// key goes **down** (`getUITap`), which is before anybody knows whether it is going to be held. So
// this counts frames of `ui_pressing` itself and decides on release. It also means the gesture
// works identically with the panel open, closed, or with a match holding every other input —
// nothing here consults a cursor.
//
// The keyboard reaches `info` through CapsLock, or `` ` `` where a hold is needed (macOS cannot
// hold a lock key — see controlwrap's KEYBOARD_HARDCODE_UI_ALIAS); a gamepad reaches it through
// Back. None of that is visible from here: this reads one action name.

import { UIMaster } from 'domgameui';
import type { RoomPanelOpts, RoomPort, Translate } from './types';
import { RoomPanel } from './RoomPanel';
import { MicBadge } from './MicBadge';
import { VoiceChat } from './voice/VoiceChat';

const INFO = 'info';
const DEFAULT_HOLD_FRAMES = 24;

/** The shape of controlwrap's system channel that matters here. Structural, so `Input` fits. */
export type SystemInputLike = { ui_pressing: readonly string[] };

export class RoomPanelController {
	readonly voice: VoiceChat | null;
	private readonly port: RoomPort;
	private readonly t: Translate;
	private readonly holdFrames: number;
	private readonly offChange: () => void;

	private panel: RoomPanel | undefined;
	private badge: MicBadge | undefined;
	private heldFrames = 0;
	private holdFired = false;
	private knownPeers = new Set<string>();

	constructor(opts: RoomPanelOpts) {
		this.port = opts.room;
		this.t = opts.t ?? ((s) => s);
		this.holdFrames = opts.holdFrames ?? DEFAULT_HOLD_FRAMES;
		this.voice = opts.voice ? new VoiceChat(opts.voice, opts.voiceBackend) : null;
		this.offChange = this.port.onChange(() => this.sync());
		this.sync();
	}

	get isOpen(): boolean {
		return !!this.panel?.isConnected;
	}

	/**
	 * Call once per rendered frame with controlwrap's system channel.
	 *
	 * Cheap by construction: everything below is a set membership test and an integer, except on
	 * the frames a gesture actually completes.
	 */
	frame(system: SystemInputLike | undefined): void {
		if (this.panel && !this.panel.isConnected) this.panel = undefined;
		if (!this.port.inRoom()) {
			// Left the room — with the mic still open, if nothing did this. A microphone that
			// outlives the room it was for is the one failure of a voice feature nobody forgives.
			if (this.isOpen) void this.panel?.close();
			void this.voice?.setMic(false);
			this.showBadge(false);
			this.heldFrames = 0;
			return;
		}
		this.showBadge(!!this.voice && this.port.powers().voice);
		this.badge?.update(!!this.voice?.micOn, this.voice?.level ?? 0);

		const held = !!system?.ui_pressing.includes(INFO);
		if (held) {
			this.heldFrames++;
			if (this.heldFrames >= this.holdFrames && !this.holdFired && this.voice) {
				this.holdFired = true;
				this.voice.toggleMic();
			}
			return;
		}
		// Released. A press that never became a hold — or one whose hold had nothing to do,
		// because this game has no voice — is a tap, and a tap is the panel.
		if (this.heldFrames > 0 && !this.holdFired) this.toggle();
		this.heldFrames = 0;
		this.holdFired = false;
	}

	open(): void {
		if (this.isOpen || !this.port.inRoom()) return;
		const panel = document.createElement(RoomPanel.tag) as RoomPanel;
		panel.port = this.port;
		if (this.voice) panel.voice = this.voice;
		panel.t = this.t;
		this.panel = panel;
		void UIMaster.instance.showPanel(panel);
	}

	close(): void {
		if (this.isOpen) void this.panel!.close();
		this.panel = undefined;
	}

	toggle(): void {
		if (this.isOpen) this.close();
		else this.open();
	}

	dispose(): void {
		this.offChange();
		this.close();
		this.showBadge(false);
		this.voice?.dispose();
	}

	//internals=======================================================================

	/**
	 * Mirror the port's replicated state onto the voice engine, and drop peers who have gone.
	 *
	 * The host's switch is *pulled* from the room rather than pushed by whoever flipped it: it is
	 * replicated room data, so everybody including the host learns about it the same way, and a
	 * host whose own write has not round-tripped yet is not a special case anybody has to write.
	 */
	private sync(): void {
		if (this.voice) this.voice.setAllowed(this.port.voiceAllowed());
		const now = new Set(this.port.members().map((m) => m.id));
		for (const id of this.knownPeers) if (!now.has(id)) this.voice?.forget(id);
		this.knownPeers = now;
	}

	private showBadge(want: boolean): void {
		if (want === !!this.badge) return;
		if (want) {
			this.badge = document.createElement(MicBadge.tag) as MicBadge;
			document.body.appendChild(this.badge);
		} else {
			this.badge?.remove();
			this.badge = undefined;
		}
	}
}

/** Build the panel, its voice engine and its badge. Call once, when the game boots. */
export function initRoomPanel(opts: RoomPanelOpts): RoomPanelController {
	return new RoomPanelController(opts);
}
