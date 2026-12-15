import { UIMaster } from 'domgameui';
import { DetailsPanel } from './DetailsPanel';
import { GuestInvitePanel } from './GuestInvitePanel';
import { HostInvitePanel } from './HostInvitePanel';
import { JoinCodePanel } from './JoinCodePanel';
import { ManualPanel } from './ManualPanel';
import type { DetailsPort, GuestInvitePort, HostInvitePort, JoinCodePort, ManualPort, Translate } from './types';

function open<P extends HTMLElement>(tag: string, props: Partial<P>): void {
	void UIMaster.instance.showPanel(Object.assign(document.createElement(tag), props) as never);
}

export function openDetails(port: DetailsPort, t: Translate, onSaved: () => void = () => {}): void {
	open<DetailsPanel>(DetailsPanel.tag, { port, t, onSaved });
}

export function openManual(port: ManualPort, t: Translate): void {
	open<ManualPanel>(ManualPanel.tag, { port, t });
}

export function openJoinCode(port: JoinCodePort, t: Translate): void {
	open<JoinCodePanel>(JoinCodePanel.tag, { port, t });
}

export function openHostInvite(port: HostInvitePort, t: Translate): void {
	open<HostInvitePanel>(HostInvitePanel.tag, { port, t });
}

/** `invite`: the code the page was opened with, or '' to ask for one. */
export function openGuestInvite(port: GuestInvitePort, t: Translate, invite = ''): void {
	open<GuestInvitePanel>(GuestInvitePanel.tag, { port, t, invite });
}
