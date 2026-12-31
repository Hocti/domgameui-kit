const ID = 'connectpanel-style';

/** Layout displays are `!important`: domgameui's `register()` adopts a later `display:inherit` for every tag. */
export const CSS = `
cp-details,cp-manual,cp-host-invite,cp-guest-invite,cp-join-code{display:flex!important}
cp-list,cp-row{display:flex!important}
cp-btn{display:block!important}
cp-field{display:block!important}

:root{
	--cp-bg: rgba(13,15,24,.98);
	--cp-fg: #fff;
	--cp-dim: rgba(255,255,255,.65);
	--cp-border: rgba(255,255,255,.16);
	--cp-accent: var(--color-accent, #fbbf24);
	--cp-good: #4ade80;
	--cp-bad: #fca5a5;
}

cp-details,cp-manual,cp-host-invite,cp-guest-invite,cp-join-code{
	position:absolute; left:50%; top:50%; transform:translate(-50%,-50%);
	width:min(94%,46rem); max-height:94%; overflow:hidden; flex-direction:column; gap:1rem;
	padding:1.75rem 2rem; border-radius:1rem; box-sizing:border-box;
	background:var(--cp-bg); color:var(--cp-fg); border:1px solid var(--cp-border);
	box-shadow:0 24px 80px rgba(0,0,0,.75); font-size:1.15rem; line-height:1.5;
}
cp-host-invite[data-qr='true']{width:min(96%,64rem)}
cp-scroll{display:flex!important; flex:0 1 auto; min-height:0; flex-direction:column}
cp-scroll > .dgu-scroll-wrapper{min-height:0; overflow-y:auto; padding:.15rem}
.cp-footer{flex-shrink:0}
.cp-title{flex-shrink:0; font-size:1.5rem; font-weight:800}
.cp-note{color:var(--cp-dim); font-size:1rem}
.cp-step{font-weight:700}
.cp-step b{display:inline-grid; place-items:center; width:1.7em; height:1.7em; margin-right:.5em; border-radius:50%;
	background:var(--cp-accent); color:#000; font-size:.85em}
.cp-status{min-height:1.6rem; font-weight:700}
.cp-status.good{color:var(--cp-good)}
.cp-status.bad{color:var(--cp-bad)}
.cp-columns{display:flex; gap:1.75rem; align-items:center}
.cp-columns > cp-list{flex:1; min-width:0}
.cp-qr{flex:none; width:22rem; text-align:center}
@media (max-width: 650px){.cp-columns{flex-direction:column; align-items:stretch} .cp-qr{width:min(100%,15rem); align-self:center}}
.cp-qr svg{display:block; width:100%; border-radius:.5rem; background:#fff}
.cp-code{
	user-select:text; max-height:4.6rem; overflow-y:auto; padding:.5rem .75rem; border-radius:.5rem;
	background:rgba(0,0,0,.45); border:1px solid var(--cp-border);
	font-family:ui-monospace,monospace; font-size:.8rem; line-height:1.35; overflow-wrap:anywhere;
}

.cp-pasted{height:4.6rem; box-sizing:border-box; border-style:dashed}

cp-list{flex-direction:column; gap:.6rem}
cp-row{gap:.6rem}
cp-row > cp-btn{flex:1}
cp-btn button{
	all:unset; box-sizing:border-box; width:100%; cursor:pointer; text-align:center; padding:.6rem 1rem;
	border-radius:.75rem; border:1px solid var(--cp-border); background:rgba(255,255,255,.05); font-weight:600;
}
cp-btn button:hover{background:rgba(255,255,255,.1)}
cp-btn.active button{background:var(--cp-accent); border-color:var(--cp-accent); color:#000}
cp-btn[data-lock='true'] button{opacity:.4; cursor:default}

cp-field label{display:flex; align-items:center; gap:1rem; padding:.5rem .9rem; border-radius:.75rem;
	border:1px solid var(--cp-border); background:rgba(255,255,255,.05)}
cp-field label > span{flex:none; min-width:8rem}
cp-field input{flex:1; min-width:0; border:0; border-radius:.4rem; padding:.4rem .7rem; outline:none;
	background:rgba(0,0,0,.45); color:var(--cp-fg); font-family:ui-monospace,monospace; font-size:1rem}
cp-field.active label{border-color:var(--cp-accent); background:rgba(255,255,255,.1)}
cp-field.editing label{box-shadow:0 0 0 2px var(--cp-accent)}
`;

export function ensureStyle(): void {
	if (document.getElementById(ID)) return;
	const el = document.createElement('style');
	el.id = ID;
	el.textContent = CSS;
	document.head.appendChild(el);
}
