import { DguPanel } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import type { CpField } from './controls';
import { ensureStyle } from './style';
import type { Translate } from './types';

/** What every panel here shares: its looks, its language, and cancel closing it. */
export abstract class ConnectPanelBase extends DguPanel {
	static suspendOnExit = false;

	t: Translate = (s) => s;

	connectedCallback(): void {
		ensureStyle();
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			void this.close();
			return true;
		}
		return super.captureInput(ip);
	}

	protected field(name: string): string {
		return this.querySelector<CpField>(`cp-field[name=${name}]`)?.value.trim() ?? '';
	}

	protected setField(name: string, value: string): void {
		const el = this.querySelector<CpField>(`cp-field[name=${name}]`);
		if (el) el.value = value;
	}
}
