// @vitest-environment happy-dom
//
// The element leaves the controller list as it found it: a pad it brought into being goes when it
// goes, and a pad the application had already connected stays.
import { afterEach, describe, expect, it } from 'vitest';
import { VirtualGamepadMaster } from 'controlwrap';
import { PRESETS, VirtualPad, clonePadLayout } from '../src/index';

if (!customElements.get(VirtualPad.tag)) customElements.define(VirtualPad.tag, VirtualPad);

const master = VirtualGamepadMaster.getInstance();
const mount = (padIndex: number): VirtualPad => {
	const pad = document.createElement(VirtualPad.tag) as VirtualPad;
	pad.setLayout({ ...clonePadLayout(PRESETS.action), padIndex });
	document.body.appendChild(pad);
	return pad;
};

afterEach(() => {
	document.body.replaceChildren();
	for (const index of master.getIndexs()) master.disconnect(index);
});

describe('a virtual pad element and the pad it drives', () => {
	it('takes away a pad it created when it is removed', () => {
		const pad = mount(1);
		expect(master.getIndexs()).toEqual([1]);
		pad.remove();
		expect(master.getIndexs()).toEqual([]);
	});

	it('leaves a pad the application connected first', () => {
		master.connect(0);
		mount(0).remove();
		expect(master.getIndexs()).toEqual([0]);
	});

	it('moves with its layout instead of leaving the old pad behind', () => {
		const pad = mount(1);
		pad.setLayout({ ...clonePadLayout(PRESETS.action), padIndex: 2 });
		expect(master.getIndexs()).toEqual([2]);
	});
});
