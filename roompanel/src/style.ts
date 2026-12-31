// One stylesheet, injected once, adopted by the document.
//
// Not Tailwind and not a `.css` import: this library is mounted into games that may have neither,
// and a panel that only looks right inside one build system is not a shared panel. Everything a
// game would plausibly want to change is a `--rp-*` custom property set on `:root` — the defaults
// below are a dark overlay, which is what a panel drawn over a running match has to be.

const ID = 'roompanel-style';

export const CSS = `
/*
 * domgameui's register() adopts a stylesheet declaring \`<tag>{display:inherit}\` for every
 * custom element it registers, and adopted sheets sit *after* document \`<style>\` in the cascade
 * — so every layout display below has to be !important or the tag silently inherits its parent's
 * and the whole panel lays out as one run of inline boxes. Only \`display\` needs it.
 */
rp-panel,rp-leave,rp-list,rp-row,rp-range{display:flex!important}
rp-micbadge{display:flex!important}
:is(rp-btn,rp-talk){display:inline-flex!important}
rp-check{display:block!important}

:root{
	--rp-bg: rgba(13,15,24,.97);
	--rp-panel-border: rgba(255,255,255,.14);
	--rp-fg: #fff;
	--rp-dim: rgba(255,255,255,.55);
	--rp-accent: #fbbf24;
	--rp-danger: #f87171;
	--rp-row: rgba(255,255,255,.05);
	--rp-row-border: rgba(255,255,255,.10);
	--rp-radius: .75rem;
}

rp-panel,rp-leave{
	position:absolute; left:50%; top:50%; transform:translate(-50%,-50%);
	width:min(94%,52rem); max-height:88%; flex-direction:column;
	padding:1.5rem; gap:.75rem; border-radius:1rem; overflow:hidden;
	background:var(--rp-bg); color:var(--rp-fg); border:1px solid var(--rp-panel-border);
	box-shadow:0 24px 80px rgba(0,0,0,.7); font-size:.95rem;
}
rp-leave{width:min(94%,34rem)}
:is(rp-panel,rp-leave) .rp-head{display:flex; align-items:center; gap:.6rem; font-weight:700; letter-spacing:.04em}
rp-panel .rp-key{display:inline-flex; align-items:center; font-size:1.4em; line-height:1}
:is(rp-panel,rp-leave) .rp-head .rp-title{flex:1; text-transform:uppercase; color:var(--rp-accent)}
rp-leave .rp-busy{padding:1.5rem 0; text-align:center; animation:rp-pulse 1.2s ease-in-out infinite alternate}
rp-leave .rp-problem{color:var(--rp-danger); line-height:1.5}
@keyframes rp-pulse{from{opacity:.5}}
:is(rp-panel,rp-leave) .rp-note{color:var(--rp-dim); font-size:.8rem; line-height:1.5}
rp-panel .rp-legend{display:flex; flex-wrap:wrap; gap:.2rem 1.2rem; color:var(--rp-dim); font-size:.8rem}
:is(rp-panel,rp-leave) .rp-sep{height:1px; background:var(--rp-row-border); margin:.25rem 0}
[hidden]:is(.rp-body,.rp-footer){display:none!important}
:is(rp-panel,rp-leave) .rp-body{display:flex!important; flex-direction:column; min-height:0}
.rp-body > .dgu-scroll-wrapper{overflow-y:auto; min-height:0; padding:.15rem}

.rp-footer{flex:none; flex-wrap:wrap}
rp-list{flex-direction:column; gap:.4rem}
rp-row{
	align-items:center; gap:.5rem; padding:.4rem .6rem;
	border-radius:var(--rp-radius); background:var(--rp-row); border:1px solid var(--rp-row-border);
}
rp-row .rp-who{flex:1; min-width:0; display:flex; flex-direction:column; gap:.15rem}
rp-row .rp-identity{display:flex; flex-wrap:wrap; align-items:center; gap:.25rem .45rem}
rp-row .rp-identity rp-btn button{min-height:1.6rem; font-size:.8rem; white-space:nowrap}
rp-row .rp-name{overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
rp-row .rp-players{display:flex; flex-wrap:wrap; gap:.1rem .8rem; font-size:.8rem; color:var(--rp-dim)}
rp-row .rp-players i{display:inline-block; width:.6rem; height:.6rem; border-radius:.15rem; margin-right:.3rem}
rp-row .rp-tag{color:var(--rp-accent); font-size:.75rem; text-transform:uppercase; letter-spacing:.06em}
rp-row .rp-num{min-width:5rem; text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums; color:var(--rp-dim)}
rp-row .rp-turn{padding:.05rem .35rem; border-radius:.3rem; background:var(--rp-accent); color:#000; font-size:.65rem; font-weight:700; vertical-align:middle}
rp-row[data-away] .rp-who{opacity:.45}
@media (max-width: 520px){rp-row[data-key]{flex-wrap:wrap} rp-row[data-key] .rp-who{flex-basis:65%}}
@media (max-width: 980px),(max-height:530px){
 rp-panel{box-sizing:border-box;width:94%;padding:1rem}
 rp-panel .rp-body,rp-panel .rp-head,rp-panel .rp-note,rp-panel .rp-footer{zoom:clamp(1,calc(1240px / 100vw),3)}
 rp-list{min-width:0;overflow-wrap:anywhere}
 rp-row[data-key] .rp-who{flex-basis:65%}
}
rp-talk{touch-action:none}
rp-row[data-away] .rp-num{color:var(--rp-accent)}
rp-meter{display:block; flex:none; width:1.75rem; height:1.75rem}
rp-meter svg{display:block; width:100%; height:100%}
rp-meter circle{fill:none; stroke:var(--rp-dim)}
rp-meter[data-on] circle{stroke:#4ade80}

:is(rp-btn,rp-talk) button{
	all:unset; box-sizing:border-box; cursor:pointer; text-align:center;
	display:inline-flex; align-items:center; justify-content:center; gap:.35rem;
	min-height:2rem; padding:.25rem .75rem; border-radius:.5rem;
	border:1px solid var(--rp-row-border); background:rgba(255,255,255,.06); color:var(--rp-fg);
	font:inherit; line-height:1;
}
:is(rp-btn,rp-talk)[data-icon] button{min-width:2.25rem; padding:.25rem .4rem; font-size:1.05rem}
rp-btn[data-wide]{display:flex!important}
rp-btn[data-wide] button{flex:1; min-height:2.6rem}
rp-btn[data-danger] button{color:var(--rp-danger)}
:is(rp-btn,rp-talk) button:hover{background:rgba(255,255,255,.12)}
:is(rp-btn,rp-talk).active button, :is(rp-btn,rp-talk) button.rp-on{background:var(--rp-accent); border-color:var(--rp-accent); color:#000}
:is(rp-btn,rp-talk)[data-lock='true'] button{opacity:.35; cursor:default}

rp-check label{display:flex; align-items:center; gap:.6rem; cursor:pointer; padding:.35rem .6rem;
	border-radius:var(--rp-radius); border:1px solid transparent}
rp-check.active label{border-color:var(--rp-accent); background:rgba(255,255,255,.05)}
rp-check .rp-box{width:1.15rem; height:1.15rem; flex:none; border-radius:.3rem; border:2px solid var(--rp-dim);
	display:grid; place-items:center; color:#000; font-size:.8rem}
rp-check .rp-box.on{background:var(--rp-accent); border-color:var(--rp-accent)}

rp-range{align-items:center; gap:.6rem; width:100%}
rp-range .rp-label{width:8rem; color:var(--rp-dim); flex:none}
rp-range .rp-track{flex:1; height:.4rem; border-radius:.2rem; background:rgba(255,255,255,.12); position:relative}
rp-range .rp-fill{position:absolute; left:0; top:0; bottom:0; border-radius:.2rem; background:var(--rp-accent)}
rp-range .rp-num{width:2.25rem; text-align:right; font-variant-numeric:tabular-nums}
rp-range.active .rp-track{outline:2px solid var(--rp-accent); outline-offset:.25rem}
rp-range[data-lock='true']{opacity:.4}

rp-micbadge{
	position:fixed; right:.9rem; bottom:.9rem; z-index:2147483645; pointer-events:none;
	align-items:center; gap:.35rem; padding:.3rem .55rem; border-radius:999px;
	background:rgba(10,12,18,.7); font-size:1.1rem; line-height:1;
}
.rp-toasts{
	position:fixed; right:.9rem; bottom:min(7rem,25vh); z-index:2147483645; pointer-events:none;
	display:flex; flex-direction:column; align-items:flex-end; gap:.3rem; max-width:min(72vw,32rem); max-height:55vh; overflow:hidden; justify-content:flex-end;
}
.rp-toasts div{
	padding:.35em .85em; border-radius:.7em; font-size:clamp(11px,2.8vh,1rem); overflow-wrap:anywhere; flex-shrink:0; font-weight:600; color:var(--rp-fg);
	background:rgba(10,12,18,.88); border:1px solid var(--rp-accent); animation:rp-toast .25s ease-out;
}
@keyframes rp-toast{from{opacity:0; transform:translateY(.8rem)}}
rp-micbadge>span:first-child{white-space:pre-line;color:white;text-align:right;font-size:.85rem;line-height:1.2;max-width:34vw;overflow-wrap:anywhere}
rp-micbadge{border-radius:.65rem;max-height:32vh;overflow:hidden}
rp-row{flex-wrap:wrap}

.rp-players progress{width:5rem;accent-color:var(--rp-accent)}
rp-micbadge .rp-level{width:2.5rem; height:.3rem; border-radius:.15rem; background:rgba(255,255,255,.18); overflow:hidden}
rp-micbadge .rp-level i{display:block; height:100%; background:var(--rp-accent); transform-origin:left}
`;

/** Idempotent: several panels, or a panel re-created after a language change, share one sheet. */
export function ensureStyle(): void {
	if (typeof document === 'undefined' || document.getElementById(ID)) return;
	const el = document.createElement('style');
	el.id = ID;
	el.textContent = CSS;
	document.head.appendChild(el);
}
