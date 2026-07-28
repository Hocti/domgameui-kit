// The HTML control panel: preset picker, the 方向 (stick) section, the 同按組合 section and the
// pick-an-element-on-the-left / edit-it-on-the-right form. Everything here just mutates the
// PadLayout object and calls pad.refresh() — the pad itself has no editing code.
import { VIRTUAL_BUTTON_NAMES } from 'controlwrap';
import type { VirtualPad } from '../src/index';
import { PRESETS, clonePadLayout } from '../src/index';
import type {
	Anchor,
	AngleMode,
	ButtonConfig,
	CommandConfig,
	DoubleTapConfig,
	StickConfig,
} from '../src/index';

const ANCHORS: Anchor[] = [
	'top-left',
	'top-center',
	'top-right',
	'center-left',
	'center',
	'center-right',
	'bottom-left',
	'bottom-center',
	'bottom-right',
];

/** DOM values are strings; only 'lr'/'ud' stay strings as AngleMode. */
const MODES: { v: string; label: string }[] = [
	{ v: 'lr', label: '2 向（左右）' },
	{ v: 'ud', label: '2 向（上下）' },
	{ v: '4', label: '4 向（揀 UI）' },
	{ v: '8', label: '8 向（格鬥）' },
	{ v: '360', label: '全方向（有 0–1 距離）' },
];
const toMode = (v: string): AngleMode => (v === 'lr' || v === 'ud' ? v : (Number(v) as AngleMode));

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export function setupEditor(pad: VirtualPad): { sync: () => void } {
	let selectedId = '';

	const list = $<HTMLSelectElement>('elem-list');
	const form = $<HTMLDivElement>('elem-form');
	const comboList = $<HTMLDivElement>('combo-list');
	const jsonBox = $<HTMLTextAreaElement>('json');
	const jsonMsg = $<HTMLSpanElement>('json-msg');

	const layout = () => pad.getLayout();
	const stick = () => layout().widgets.find((w) => w.kind === 'stick') as StickConfig | undefined;
	const buttons = () => layout().widgets.filter((w) => w.kind === 'button') as ButtonConfig[];

	function changed(): void {
		pad.refresh();
		renderList();
		renderComboList();
	}

	//preset / global==========================================================

	const presetSel = $<HTMLSelectElement>('preset');
	for (const k of Object.keys(PRESETS)) presetSel.append(new Option(k, k));
	presetSel.value = layout().name;
	presetSel.onchange = () => loadPreset(presetSel.value);

	$<HTMLButtonElement>('reset').onclick = () => loadPreset(presetSel.value);

	function loadPreset(name: string): void {
		pad.setLayout(clonePadLayout(PRESETS[name]));
		selectedId = '';
		sync();
	}

	const padOn = $<HTMLInputElement>('pad-on');
	padOn.onchange = () => (padOn.checked ? pad.show() : pad.hide());

	bindRange('scale', 'scale-o', 2, (v) => {
		layout().scale = v;
		changed();
	});
	bindRange('opacity', 'opacity-o', 2, (v) => {
		layout().opacity = v;
		changed();
	});

	//方向================================================================

	const angleWrap = $<HTMLSpanElement>('angle-radios');
	for (const m of MODES) {
		angleWrap.append(
			radio('angle', m.v, m.label, () => {
				const s = stick();
				if (s) s.angleMode = toMode(m.v);
				changed();
				renderForm();
			})
		);
	}

	const floatWrap = $<HTMLSpanElement>('float-radios');
	for (const [val, text] of [
		['fixed', '固定位置'],
		['floating', '浮動（跟手指落點）'],
	] as const) {
		floatWrap.append(
			radio('float', val, text, () => {
				const s = stick();
				if (s) s.floating = val === 'floating';
				changed();
			})
		);
	}

	bindRange('stick-radius', 'stick-radius-o', 0, (v) => {
		const s = stick();
		if (s) s.radius = v;
		changed();
	});
	bindRange('stick-dead', 'stick-dead-o', 2, (v) => {
		const s = stick();
		if (s) s.deadZone = v;
		changed();
	});
	bindRange('stick-drag', 'stick-drag-o', 2, (v) => {
		const s = stick();
		if (s) s.dragRange = v;
		changed();
	});

	bindRange('sc-radius', 'sc-radius-o', 0, (v) => {
		layout().shortcutRadius = v;
		changed();
	});
	bindRange('sc-gap', 'sc-gap-o', 0, (v) => {
		layout().shortcutGap = v;
		changed();
	});

	const touchDrag = $<HTMLInputElement>('touch-drag');
	touchDrag.onchange = () => {
		layout().touchDragCommand = touchDrag.checked;
		changed();
	};

	const dtUD = $<HTMLInputElement>('dt-ud');
	const dtLR = $<HTMLInputElement>('dt-lr');
	dtUD.onchange = () => togglePair(['up', 'down'], dtUD.checked);
	dtLR.onchange = () => togglePair(['left', 'right'], dtLR.checked);

	function togglePair(dirs: string[], on: boolean): void {
		for (const w of layout().widgets) {
			if (w.kind === 'doubletap' && dirs.includes(w.dir)) w.visible = on;
		}
		changed();
		if (selectedId) renderForm();
	}

	//同按組合================================================================

	bindRange('combo-grow', 'combo-grow-o', 2, (v) => {
		layout().comboGrow = v;
		changed();
	});
	bindRange('combo-reach', 'combo-reach-o', 2, (v) => {
		layout().comboReach = v;
		changed();
	});

	function setCombo(a: string, b: string, on: boolean): void {
		const l = layout();
		l.combos = l.combos.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
		if (on) l.combos.push([a, b]);
	}

	function renderComboList(): void {
		comboList.innerHTML = '';
		const l = layout();
		if (l.combos.length === 0) {
			comboList.append(p('（未有組合）'));
			return;
		}
		for (const [a, b] of l.combos) {
			const chip = document.createElement('span');
			chip.className = 'chip';
			chip.append(document.createTextNode(`${labelOf(a)} ↔ ${labelOf(b)}`));
			chip.append(
				btn('✕', () => {
					setCombo(a, b, false);
					changed();
					renderForm();
				})
			);
			comboList.append(chip);
		}
	}

	const labelOf = (id: string) => pad.getWidget(id)?.label ?? id;

	//element list + form======================================================

	list.onchange = () => {
		selectedId = list.value;
		renderForm();
	};

	function renderList(): void {
		const keep = selectedId;
		list.innerHTML = '';
		for (const w of layout().widgets) {
			const o = new Option(`${w.label}  ·  ${w.kind}`, w.id);
			if (!w.visible || !w.enabled) o.className = 'off';
			list.append(o);
		}
		list.value = keep;
		if (list.value !== keep) selectedId = '';
	}

	function renderForm(): void {
		form.innerHTML = '';
		const w = layout().widgets.find((x) => x.id === selectedId);
		if (!w) {
			form.append(p('喺左邊揀一個 element。'));
			return;
		}

		form.append(
			f('id', ro(w.id)),
			f(
				'名稱',
				text(w.label, (v) => {
					w.label = v;
					changed();
				})
			)
		);

		// shortcut buttons are positioned by the wheel, so they have no anchor/offset at all
		if (w.kind !== 'doubletap') {
			form.append(
				f(
					'anchor',
					sel(ANCHORS, w.anchor, (v) => {
						w.anchor = v as Anchor;
						changed();
					})
				),
				f(
					'offset X',
					num(w.offset.x, 1, (v) => {
						w.offset.x = v;
						changed();
					})
				),
				f(
					'offset Y',
					num(w.offset.y, 1, (v) => {
						w.offset.y = v;
						changed();
					})
				)
			);
		}

		form.append(
			chkF('顯示', w.visible, '關 = 整個不見，亦唔會收 touch', (v) => {
				w.visible = v;
				changed();
				syncDoubleToggles();
			}),
			chkF('啟用', w.enabled, '關 = 仍然畫出嚟但變灰，唔收 input', (v) => {
				w.enabled = v;
				changed();
			})
		);

		if (w.kind === 'stick') formStick(w);
		else if (w.kind === 'button') formButton(w);
		else if (w.kind === 'command') formCommand(w);
		else formDoubleTap(w);
	}

	function formStick(w: StickConfig): void {
		form.append(
			grp('方向盤'),
			f(
				'有效半徑',
				num(w.radius, 1, (v) => {
					w.radius = v;
					changed();
					sync();
				})
			),
			f(
				'中心無效',
				num(w.deadZone, 0.01, (v) => {
					w.deadZone = clamp(v, 0, 0.5);
					changed();
					sync();
				})
			),
			f(
				'拖出範圍',
				num(w.dragRange, 0.05, (v) => {
					w.dragRange = clamp(v, 1, 2);
					changed();
					sync();
				})
			),
			f(
				'角度組合',
				sel(
					MODES.map((m) => m.v),
					String(w.angleMode),
					(v) => {
						w.angleMode = toMode(v);
						changed();
						sync();
					}
				)
			),
			chkF('浮動', w.floating, '按落去時方向盤跟手指位置重新置中', (v) => {
				w.floating = v;
				changed();
				sync();
			})
		);
		const hint = p(
			w.angleMode === 360
				? '全方向：距離會由 0 漸變到 1，圓點跟手指遠近走。'
				: '呢個模式只有 0 同 1，冇中間值，所以圓點會直接貼喺圓周頂點。'
		);
		hint.className = 'hint';
		form.append(hint);
	}

	function formButton(w: ButtonConfig): void {
		form.append(
			grp('按制'),
			f(
				'注入按鈕',
				sel([...VIRTUAL_BUTTON_NAMES], w.button, (v) => {
					w.button = v as ButtonConfig['button'];
					changed();
				})
			),
			f(
				'半徑',
				num(w.radius, 1, (v) => {
					w.radius = v;
					changed();
				})
			),
			grp('可以同佢一齊按')
		);

		const others = buttons().filter((b) => b.id !== w.id);
		if (others.length === 0) form.append(p('（冇其他 button）'));
		for (const other of others) {
			form.append(
				chkF(
					`${other.label} (${other.id})`,
					pad.arePartners(w.id, other.id),
					'剔咗之後，兩粒按住時都會自動長出範圍咬住對方，手指掃入重疊位就變成兩粒同按',
					(v) => {
						setCombo(w.id, other.id, v);
						changed();
					}
				)
			);
		}

		const hint = p('形狀係自動計出嚟嘅：喺「同按組合」度調整放大 / 伸入幅度。');
		hint.className = 'hint';
		form.append(hint);
	}

	function formDoubleTap(w: DoubleTapConfig): void {
		form.append(
			grp('連按快速鍵'),
			f(
				'方向',
				sel(['up', 'down', 'left', 'right'], w.dir, (v) => {
					w.dir = v as DoubleTapConfig['dir'];
					changed();
				})
			),
			chkF('按住時保持方向', w.hold, '開 = 按住期間該方向一直按住（衝完繼續跑）', (v) => {
				w.hold = v;
				changed();
			})
		);
		const hint = p(
			'位置一定喺方向盤嗰個方向嘅正上／下／左／右。半徑同離圓周距離四粒共用，喺上面「方向」度調。一按落去即當連按咗兩下（ButtonState.double）；方向盤拖緊時佢會消失。'
		);
		hint.className = 'hint';
		form.append(hint);
	}

	function formCommand(w: CommandConfig): void {
		form.append(
			grp('Command 按制'),
			f(
				'command',
				text(w.command, (v) => {
					w.command = v;
					changed();
				})
			),
			f(
				'半徑',
				num(w.radius, 1, (v) => {
					w.radius = v;
					changed();
				})
			)
		);
		const hint = p(
			'唔係 gamepad button：一按落去就喺嗰一 frame 嘅 Input.command 加入呢個字串。實體手掣冇呢條路，所以 gameInput.command 淨係 virtual pad 用到。'
		);
		hint.className = 'hint';
		form.append(hint);
	}

	//json================================================================

	$<HTMLButtonElement>('json-dump').onclick = () => {
		jsonBox.value = JSON.stringify(layout(), null, '\t');
		jsonMsg.textContent = '';
	};
	$<HTMLButtonElement>('json-apply').onclick = () => {
		try {
			pad.setLayout(JSON.parse(jsonBox.value));
			selectedId = '';
			sync();
			jsonMsg.textContent = '已套用';
		} catch (err) {
			jsonMsg.textContent = `JSON 錯誤：${(err as Error).message}`;
		}
	};

	//sync================================================================

	function syncDoubleToggles(): void {
		const dt = layout().widgets.filter((w) => w.kind === 'doubletap') as DoubleTapConfig[];
		const ud = dt.filter((w) => w.dir === 'up' || w.dir === 'down');
		const lr = dt.filter((w) => w.dir === 'left' || w.dir === 'right');
		dtUD.disabled = ud.length === 0;
		dtLR.disabled = lr.length === 0;
		dtUD.checked = ud.length > 0 && ud.every((w) => w.visible);
		dtLR.checked = lr.length > 0 && lr.every((w) => w.visible);
	}

	function sync(): void {
		const s = stick();
		const s0 = s;
		presetSel.value = layout().name;
		setRange('scale', 'scale-o', layout().scale, 2);
		setRange('opacity', 'opacity-o', layout().opacity, 2);
		setRange('combo-grow', 'combo-grow-o', layout().comboGrow, 2);
		setRange('combo-reach', 'combo-reach-o', layout().comboReach, 2);
		setRange('sc-radius', 'sc-radius-o', layout().shortcutRadius, 0);
		setRange('sc-gap', 'sc-gap-o', layout().shortcutGap, 0);

		const floatingStick = !!s0 && s0.floating;
		touchDrag.checked = layout().touchDragCommand;
		touchDrag.disabled = floatingStick;
		$('touch-drag-note').style.opacity = floatingStick ? '1' : '.7';

		for (const id of ['stick-radius', 'stick-dead', 'stick-drag']) $<HTMLInputElement>(id).disabled = !s;
		for (const r of angleWrap.querySelectorAll('input')) (r as HTMLInputElement).disabled = !s;
		for (const r of floatWrap.querySelectorAll('input')) (r as HTMLInputElement).disabled = !s;

		if (s) {
			setRange('stick-radius', 'stick-radius-o', s.radius, 0);
			setRange('stick-dead', 'stick-dead-o', s.deadZone, 2);
			setRange('stick-drag', 'stick-drag-o', s.dragRange, 2);
			check(angleWrap, String(s.angleMode));
			check(floatWrap, s.floating ? 'floating' : 'fixed');
		}

		syncDoubleToggles();
		renderList();
		renderComboList();
		renderForm();
	}

	sync();
	return { sync };
}

//dom helpers================================================================

function bindRange(id: string, outId: string, digits: number, on: (v: number) => void): void {
	const el = $<HTMLInputElement>(id);
	el.oninput = () => {
		$<HTMLOutputElement>(outId).textContent = Number(el.value).toFixed(digits);
		on(Number(el.value));
	};
}

function setRange(id: string, outId: string, v: number, digits: number): void {
	$<HTMLInputElement>(id).value = String(v);
	$<HTMLOutputElement>(outId).textContent = v.toFixed(digits);
}

function radio(name: string, value: string, text: string, on: () => void): HTMLLabelElement {
	const l = document.createElement('label');
	const i = document.createElement('input');
	i.type = 'radio';
	i.name = name;
	i.value = value;
	i.onchange = () => i.checked && on();
	l.append(i, document.createTextNode(text));
	return l;
}

function check(wrap: HTMLElement, value: string): void {
	for (const el of wrap.querySelectorAll('input')) {
		const i = el as HTMLInputElement;
		i.checked = i.value === value;
	}
}

function f(label: string, control: HTMLElement): HTMLElement {
	const d = document.createElement('div');
	d.className = control instanceof HTMLInputElement && control.type === 'checkbox' ? 'f chk' : 'f';
	const s = document.createElement('span');
	s.textContent = label;
	d.append(s, control);
	return d;
}

function chkF(label: string, value: boolean, title: string, on: (v: boolean) => void): HTMLElement {
	const i = document.createElement('input');
	i.type = 'checkbox';
	i.checked = value;
	i.title = title;
	i.onchange = () => on(i.checked);
	const row = f(label, i);
	row.title = title;
	return row;
}

function num(value: number, step: number, on: (v: number) => void): HTMLInputElement {
	const i = document.createElement('input');
	i.type = 'number';
	i.step = String(step);
	i.value = String(value);
	i.oninput = () => Number.isFinite(i.valueAsNumber) && on(i.valueAsNumber);
	return i;
}

function text(value: string, on: (v: string) => void): HTMLInputElement {
	const i = document.createElement('input');
	i.type = 'text';
	i.value = value;
	i.oninput = () => on(i.value);
	return i;
}

function ro(value: string): HTMLInputElement {
	const i = document.createElement('input');
	i.type = 'text';
	i.value = value;
	i.readOnly = true;
	return i;
}

function sel(options: string[], value: string, on: (v: string) => void): HTMLSelectElement {
	const s = document.createElement('select');
	for (const o of options) s.append(new Option(o, o));
	s.value = value;
	s.onchange = () => on(s.value);
	return s;
}

function btn(label: string, on: () => void): HTMLButtonElement {
	const b = document.createElement('button');
	b.type = 'button';
	b.textContent = label;
	b.onclick = on;
	return b;
}

function p(t: string): HTMLParagraphElement {
	const el = document.createElement('p');
	el.textContent = t;
	return el;
}

function grp(t: string): HTMLElement {
	const d = document.createElement('div');
	d.className = 'grp';
	d.textContent = t;
	return d;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
