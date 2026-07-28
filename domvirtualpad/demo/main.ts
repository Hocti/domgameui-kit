import { ControlWrap, ControllerId, InputSource } from 'controlwrap';
import type { Input, mappingRequirement } from 'controlwrap';
import { VirtualPad, PRESETS, clonePadLayout } from '../src/index';
import { setupEditor } from './editor';
import { InputLogger } from './logger';

//controlwrap================================================================

const requirement: mappingRequirement = {
	direction: { dpad: true, analog: 1 },
	button: ['attack', 'jump', 'dash', 'kick'],
	ui_pair: { confirm: 'jump', cancel: 'dash' },
};

const cw = ControlWrap.getInstance();
cw.wrappedInit({
	requirement,
	// the virtual pad shares the gamepad mapping: 打=x 跳=a 衝=b
	defaultGamePadmapping: { attack: 'x', jump: 'a', dash: 'b', kick: 'y' },
	defaultKeyboardmappings: [
		{
			up: 'KeyW',
			down: 'KeyS',
			left: 'KeyA',
			right: 'KeyD',
			attack: 'KeyJ',
			jump: 'KeyK',
			dash: 'KeyL',
			kick: 'KeyI',
		},
	],
	virtual: true,
});

//pad================================================================

const stage = document.getElementById('stage') as HTMLDivElement;
const pad = new VirtualPad();
pad.setLayout(clonePadLayout(PRESETS.action));
stage.append(pad);

// extra colour for the log: things only the pad knows, like a press that came from a
// finger sliding into an overlap rather than a fresh touch-down
const notes: string[] = [];
pad.onEvent = (e) => {
	if (e.type === 'button' && e.pressed && e.moveIn) notes.push(`${e.id} move-in`);
	else if (e.type === 'double') notes.push(`${e.id} 連按`);
};

const logger = new InputLogger(
	document.getElementById('log') as HTMLElement,
	document.getElementById('status') as HTMLElement,
	pad
);
(document.getElementById('log-clear') as HTMLButtonElement).onclick = () => logger.clear();

setupEditor(pad);

//solo mode================================================================
// Strip everything but the stage, so a phone can be used to actually try the pad
// instead of reading tables. The log keeps running underneath — switching back shows
// everything that happened while it was hidden.

const solo = document.getElementById('solo') as HTMLInputElement;
const soloExit = document.getElementById('solo-exit') as HTMLButtonElement;

function setSolo(on: boolean): void {
	document.body.classList.toggle('solo', on);
	solo.checked = on;
	soloExit.hidden = !on;
	pad.releaseAll(); // the stage resizes under the finger; don't leave anything held
	pad.refresh();
	if (on) document.documentElement.requestFullscreen?.().catch(() => {});
	else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

solo.onchange = () => setSolo(solo.checked);
soloExit.onclick = () => setSolo(false);
// leaving fullscreen by Esc / the system gesture should drop back to the full demo too
document.addEventListener('fullscreenchange', () => {
	if (!document.fullscreenElement && solo.checked) setSolo(false);
});

//loop================================================================

const fpsEl = document.getElementById('fps') as HTMLElement;
let frame = 0;
let fpsMark = performance.now();
let fpsFrames = 0;

function tick(): void {
	requestAnimationFrame(tick);
	frame++;

	const ips = cw.update();
	const ip: Input | undefined = ips[InputSource.player][ControllerId.VIRTUAL_1];
	logger.frame(frame, ip, notes.splice(0));

	fpsFrames++;
	const now = performance.now();
	if (now - fpsMark >= 500) {
		fpsEl.textContent = `frame ${frame} · ${Math.round((fpsFrames * 1000) / (now - fpsMark))} fps · virtual pad #${ControllerId.VIRTUAL_1}`;
		fpsMark = now;
		fpsFrames = 0;
	}
}
requestAnimationFrame(tick);
