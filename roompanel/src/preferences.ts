import type { VoiceChat } from './voice/VoiceChat';
import type { Activity } from './Activity';

/** Deliberately omit live mic state, peers, routes and room activity. */
export function preferences(key: string | undefined, v: VoiceChat | null, a: Activity) {
	if (!key || !v) return;
	try {
		const p = JSON.parse(window.localStorage.getItem(key) ?? '{}');
		if (['activation', 'toggle', 'hold', 'disabled'].includes(p.mode)) v.mode = p.mode;
		if (Number.isInteger(p.threshold) && p.threshold >= 1 && p.threshold <= 30) v.threshold = p.threshold;
		a.dnd = p.dnd === true;
		if (v.input && p.input) {
			for (const flag of ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const)
				if (typeof p.input[flag] === 'boolean') v.input[flag] = p.input[flag];
			if (typeof p.input.deviceId === 'string') v.input.deviceId = p.input.deviceId;
		}
		if (v.outputAvailable && typeof p.output === 'string' && p.output) void v.setOutput(p.output).catch(() => {});
	} catch {
		// Denied storage and corrupt settings do not prevent joining.
	}
	return () => {
		try {
			window.localStorage.setItem(
				key,
				JSON.stringify({ mode: v.mode, threshold: v.threshold, input: v.input, output: v.output, dnd: a.dnd })
			);
		} catch {
			// Settings still apply for the current session.
		}
	};
}
