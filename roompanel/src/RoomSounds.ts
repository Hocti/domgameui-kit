const tones = {
	join: [523, 784],
	leave: [784, 392],
	attention: [880, 660, 880],
} as const;

export class RoomSounds {
	private context?: AudioContext;

	constructor(private readonly volume: () => number) {
		window.addEventListener('pointerdown', this.unlock, true);
		window.addEventListener('pointerup', this.unlock, true);
		window.addEventListener('keydown', this.unlock, true);
	}

	// Keep this context independent of game audio, which may suspend on blur.
	unlock = (): void => {
		if (typeof AudioContext === 'undefined') return;
		this.context ??= new AudioContext();
		if (this.context.state !== 'running') void this.context.resume().catch(() => {});
	};

	play(kind: keyof typeof tones): void {
		const context = this.context;
		const volume = this.volume();
		if (!context || context.state !== 'running' || volume <= 0) return;
		for (const [index, frequency] of tones[kind].entries()) {
			const start = context.currentTime + index * 0.115;
			const tone = context.createOscillator();
			const gain = context.createGain();
			tone.frequency.value = frequency;
			gain.gain.setValueAtTime(0, start);
			gain.gain.linearRampToValueAtTime(volume * 0.16, start + 0.012);
			gain.gain.exponentialRampToValueAtTime(0.001, start + 0.105);
			tone.connect(gain).connect(context.destination);
			tone.start(start);
			tone.stop(start + 0.11);
		}
	}

	dispose(): void {
		window.removeEventListener('pointerdown', this.unlock, true);
		window.removeEventListener('pointerup', this.unlock, true);
		window.removeEventListener('keydown', this.unlock, true);
		void this.context?.close().catch(() => {});
	}
}
