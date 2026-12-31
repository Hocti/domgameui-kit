import {
	DguButton,
	DguHoriContainer,
	DguListContainer,
	DguScrollContainer,
	DguTextField,
	register,
	html,
} from 'domgameui';

export class CpList extends DguListContainer {
	static readonly tag = 'cp-list';
	render() {
		return html`${this.content}`;
	}
}
register(CpList);

export class CpScroll extends DguScrollContainer {
	static readonly tag = 'cp-scroll';
	render() {
		return html`<div class="dgu-scroll-wrapper">${this.content}</div>`;
	}
}
register(CpScroll);

export class CpRow extends DguHoriContainer {
	static readonly tag = 'cp-row';
	render() {
		return html`${this.content}`;
	}
}
register(CpRow);

export class CpBtn extends DguButton {
	static readonly tag = 'cp-btn';
	render() {
		return html`<button type="button">${this.content}</button>`;
	}
}
register(CpBtn);

export class CpField extends DguTextField {
	static readonly tag = 'cp-field';
	render() {
		return html`<label
			>${this.label ? html`<span>${this.label}</span>` : ''}<input
				type=${this.password ? 'password' : 'text'}
				placeholder=${this.placeholder}
				maxlength=${this.maxLength}
				tabindex="-1"
				spellcheck="false"
				autocomplete="off"
				@input=${this.onFieldInput}
		/></label>`;
	}
}
register(CpField);
