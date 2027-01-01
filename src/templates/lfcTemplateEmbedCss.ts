/**
 * ORIENS embedding layer for the original LFC presentation templates.
 *
 * The original CSS from references/lfc-*-display.html is injected verbatim
 * before this stylesheet. These overrides only adapt the reference page
 * wrapper (.stg inside .wrap/.fsw) to ORIENS's 16:9 stage canvas and provide
 * the outlined slide number that ORIENS adds on top of the reference design.
 */
export const LFC_FONT_FACES_CSS = `
@font-face{font-family:'Anton';font-style:normal;font-weight:400;font-display:swap;src:url('/fonts/anton-latin-400.woff2') format('woff2')}
@font-face{font-family:'Plus Jakarta Sans';font-style:normal;font-weight:400 800;font-display:swap;src:url('/fonts/plus-jakarta-sans-latin-400-800.woff2') format('woff2')}
@font-face{font-family:'Space Mono';font-style:normal;font-weight:400;font-display:swap;src:url('/fonts/space-mono-latin-400.woff2') format('woff2')}
@font-face{font-family:'Space Mono';font-style:normal;font-weight:700;font-display:swap;src:url('/fonts/space-mono-latin-700.woff2') format('woff2')}
`;

export const LFC_TEMPLATE_EMBED_CSS = `
/* ORIENS embedding overrides — reference CSS above is unchanged. */
html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden}
.stg{width:100%;height:100%;aspect-ratio:auto;border-radius:0;box-shadow:none;margin:0;background:#000}
.stg.lfc-transparent,.stg.lfc-transparent .sd{background:transparent!important}
.sd[data-n]::after{content:attr(data-n);position:absolute;right:var(--num-right,4%);bottom:var(--num-bottom,-6%);font:400 var(--num-size,22cqw) Anton,'Arial Narrow',Impact,sans-serif;color:var(--num-fill,transparent);-webkit-text-stroke:var(--num-outline-width,2px) var(--num-outline,rgba(255,255,255,.13));line-height:1;pointer-events:none;z-index:0;white-space:nowrap}
.stg.lfc-light .sd[data-n]::after{-webkit-text-stroke-color:var(--num-light-outline,rgba(120,20,10,.14))}
/* Decorative slide number must not influence the reference fitS() overflow measurement. */
.stg.lfc-measuring .sd::after{display:none}
`;
