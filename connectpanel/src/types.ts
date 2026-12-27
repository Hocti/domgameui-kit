/** `t('English source', { name })` — the host game's own translation. */
export type Translate = (key: string, opts?: Record<string, unknown>) => string;

export type TurnSettings = { url: string; username: string; credential: string };

export type ConnectionDetails = {
	/** Where rooms are listed. Absent: this game has no such choice, and no field is drawn. */
	server?: string;
	turn: TurnSettings;
};

export interface DetailsPort {
	load(): ConnectionDetails;
	/** Keep them, or say why not: a sentence to show the player, or '' once they are kept. */
	save(details: ConnectionDetails): string;
	/** Whether a relay answers and takes these credentials. */
	testTurn(turn: TurnSettings): Promise<boolean>;
	diagnostics?(details: ConnectionDetails, active: () => boolean): Promise<void>;
	title?: string;
}

export type InviteToSend = {
	code: string;
	/** The page that opens on this invite, or null in a build that has no address to link to. */
	link: string | null;
};

export interface HostInvitePort {
	createInvite(): Promise<InviteToSend>;
	/** Whether a pasted text is a whole reply. */
	fits(text: string): boolean;
	/** Resolves when the guest who sent this is connected. */
	acceptReply(text: string): Promise<{ name: string }>;
	/** Something was refused or failed. The game words it. */
	failed(err: unknown): void;
}

export interface GuestInvitePort {
	/** Whether a pasted text is a whole invite, as a link or a code. */
	fits(text: string): boolean;
	/** `joined` settles when the host has used the reply, or when the two could not meet. */
	answer(text: string): Promise<{ code: string; hostName: string; joined: Promise<unknown> }>;
	/** The player stopped waiting. */
	cancel(): void;
	/** They are in the room; the panel has closed. */
	joined(): void;
	failed(err: unknown): void;
}

export interface JoinCodePort {
	/** Whether a pasted text is a room's code, or a link that carries one. */
	fits(text: string): boolean;
	/** Into that room. Asking for a password on the way is the game's to do. */
	join(text: string): Promise<void>;
	/** The player stopped waiting. */
	cancel(): void;
	/** They are in the room; the panel has closed. */
	joined(): void;
	failed(err: unknown): void;
}

export interface ManualPort {
	/** Open a room that is listed nowhere. */
	host(): void;
	/** Enter somebody else's with an invite. */
	join(): void;
}
