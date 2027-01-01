// Extracted verbatim from references/lfc-announcement-display.html (design authority).
// Original CSS is preserved; ORIENS embedding overrides live in lfcTemplateEmbedCss.ts.
export const LFC_ANNOUNCEMENT_CSS = String.raw`
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{background:#15100f;color:#f3ece3;font:14px/1.5 "Plus Jakarta Sans",system-ui,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:18px}
h1{font:400 28px Anton,sans-serif;text-transform:uppercase;letter-spacing:.03em;margin:0 0 4px}
.sub{color:#b3a89d;margin:0 0 16px}
.bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.bt{background:#372d28;color:#f3ece3;border:1px solid #4a3d37;border-radius:9px;padding:9px 14px;font:700 13px "Plus Jakarta Sans",sans-serif;cursor:pointer}
.bt:hover{background:#4a3d37}.bt.pri{background:linear-gradient(90deg,#ff7a2f,#d41f2b);border:0;color:#fff}
.bt.on{background:#ff7a2f;border-color:#ff7a2f;color:#1a0c0a}
select,input[type=file]{background:#201817;color:#f3ece3;border:1px solid #4a3d37;border-radius:9px;padding:8px 10px;font:600 13px "Plus Jakarta Sans",sans-serif}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:18px;align-items:start}
@media(max-width:900px){.grid{grid-template-columns:1fr}}
.card{background:#201817;border:1px solid #372d28;border-radius:14px;padding:14px;margin-bottom:12px}
.card h4{margin:0 0 10px;font:700 11px "Space Mono",monospace;letter-spacing:.16em;text-transform:uppercase;color:#ff9a5c}
.pk{display:grid;grid-template-columns:1fr 70px 56px auto;gap:6px;align-items:center;margin-bottom:6px;padding:6px 8px;background:#2c2320;border:1px solid #3d322d;border-radius:10px}
.pk.act,.row.act{border-color:#d41f2b;background:#4a1a1d}
.row{display:grid;grid-template-columns:28px 1fr;gap:8px;width:100%;text-align:left;background:#2c2320;color:#f3ece3;border:1px solid #3d322d;border-radius:10px;padding:8px 10px;margin-bottom:6px;cursor:pointer;font:500 12.5px/1.4 "Plus Jakarta Sans",sans-serif}
.row b{font:400 18px Anton,sans-serif;color:#ff9a5c}.row small{display:block;color:#b3a89d;font:700 10px "Space Mono",monospace}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.fsw{margin-top:6px}
.fsw:fullscreen{background:#000;display:flex;align-items:center;justify-content:center;margin:0}
.fsw:fullscreen .stg{width:min(100vw,calc(100vh*1.7778));border-radius:0;box-shadow:none}
.stg{position:relative;aspect-ratio:16/9;border-radius:20px;overflow:hidden;container-type:inline-size;box-shadow:0 0 0 1px rgba(255,122,47,.4),0 26px 60px rgba(212,31,43,.22);background:#000;color:#fff}
.sd{position:absolute;inset:0;padding:5.5cqw 7cqw 7cqw;display:flex;flex-direction:column;justify-content:safe center;overflow:hidden;opacity:0;transition:opacity .45s;background:radial-gradient(40% 60% at 80% 30%,rgba(222,96,78,.5),transparent 70%),linear-gradient(135deg,#2a0608,#5a0a12)}
.sd.b3{background:radial-gradient(40% 60% at 20% 90%,rgba(255,150,80,.35),transparent 70%),linear-gradient(160deg,#c2121f,#5a0a12)}
.sd.on{opacity:1}
.svl{font:700 calc(1.5cqw*var(--k,1)) "Space Mono",monospace;letter-spacing:.16em;text-transform:uppercase;color:#ffd24a;margin-bottom:1cqw}
.tg{align-self:flex-start;background:#ffd24a;color:#1a0c0a;font:800 calc(3cqw*var(--k,1)) "Plus Jakarta Sans",sans-serif;padding:.6cqw 4.4cqw .6cqw 2.2cqw;clip-path:polygon(0 0,100% 0,95% 100%,0 100%);text-transform:uppercase}
.sp{font-weight:800;font-size:calc(var(--fs,4.6)*1cqw*var(--k,1));line-height:1.26;margin:1.8cqw 0 2.2cqw;max-width:92%;letter-spacing:-.01em}
.sc3{border-left:.7cqw solid #ff7a2f;padding-left:2.4cqw;max-width:92%}
.rf{display:inline-block;background:#ffd24a;color:#1a0c0a;font:800 calc(1.7cqw*var(--k,1)) "Space Mono",monospace;letter-spacing:.08em;text-transform:uppercase;padding:.35cqw 1.2cqw;border-radius:999px;margin-bottom:.9cqw}
.sc3 q{display:block;quotes:none;font-weight:600;font-size:calc(var(--fv,2.6)*1cqw*var(--k,1));line-height:1.4}
.caps .sp,.caps .sc3 q{text-transform:uppercase}
.sa{position:absolute;top:50%;transform:translateY(-50%);z-index:6;width:4.2cqw;height:4.2cqw;min-width:34px;min-height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.7);background:rgba(30,12,10,.45);color:#fff;font-size:2.2cqw;cursor:pointer}
.sa.l{left:2cqw}.sa.r{right:2cqw}.sa:disabled{opacity:.25}
.cnt{position:absolute;right:3cqw;bottom:1.6cqw;font:700 1.1cqw "Space Mono",monospace;color:#fff;opacity:.8;z-index:6}
.hint{color:#b3a89d;font-size:12px;margin:8px 0 0}
.imr{font-size:12px;color:#ffd78a;white-space:pre-line;margin-top:6px}
.ctl{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:8px}

.sd.ct{align-items:center;text-align:center}
.sd.bg{background-image:linear-gradient(rgba(0,0,0,var(--dim,.4)),rgba(0,0,0,var(--dim,.4))),var(--bgimg,none);background-size:cover;background-position:center}
.lbl{font:700 calc(1.5cqw*var(--k,1)) "Space Mono",monospace;letter-spacing:.18em;text-transform:uppercase;color:#ffd24a;margin-bottom:1.4cqw}
.sd h2{font:400 calc(var(--fh,6.6)*1cqw*var(--k,1))/1 Anton,Impact,sans-serif;text-transform:uppercase;margin:0 0 2cqw}
.sd h2 em{font-style:normal;background:linear-gradient(180deg,#ffd24a,#ff7a2f);-webkit-background-clip:text;background-clip:text;color:transparent}
.bd{font-weight:700;font-size:calc(var(--fb,2.8)*1cqw*var(--k,1));line-height:1.45;margin:0;max-width:80%}
.hl{color:#ffd24a;font-weight:800}
.caps .bd{text-transform:uppercase}
.dts{position:absolute;left:50%;bottom:1.6cqw;transform:translateX(-50%);display:flex;gap:.7cqw;z-index:6}
.dts i{width:1cqw;height:1cqw;min-width:7px;min-height:7px;border-radius:50%;background:rgba(255,255,255,.45);cursor:pointer}
.dts i.on{background:#ff7a2f;transform:scale(1.35)}
.pr{position:absolute;top:0;left:0;height:4px;background:linear-gradient(90deg,#ff7a2f,#d41f2b);z-index:7;transition:width .4s}
textarea,input[type=text]{width:100%;background:#15100f;color:#f3ece3;border:1px solid #4a3d37;border-radius:9px;padding:8px 10px;font:500 13px "Plus Jakarta Sans",sans-serif;margin-bottom:6px}
textarea{min-height:90px;resize:vertical}
.r2{display:flex;gap:6px;margin-bottom:6px;align-items:stretch}.r2 .row{margin:0;flex:1}
.mini{display:flex;flex-direction:column;gap:4px}.bt.sm{padding:3px 8px;font-size:11px}
.bgp{width:100%;aspect-ratio:16/9;border-radius:8px;border:1px solid #4a3d37;background:#15100f center/cover no-repeat;margin-bottom:6px;display:grid;place-items:center;color:#b3a89d;font-size:12px}
.its2{width:80%;text-align:left}
.it2{display:grid;grid-template-columns:34% 1fr;gap:3cqw;align-items:center;padding:1.3cqw 0;border-top:1px solid rgba(255,255,255,.28)}
.it2 b{font:400 calc(var(--fb,2.8)*1.1cqw*var(--k,1))/1.05 Anton,Impact,sans-serif;text-transform:uppercase;color:#ffd24a}
.it2 span{font-weight:600;font-size:calc(var(--fb,2.8)*.8cqw*var(--k,1));line-height:1.35}
.sd .bd+.its2,.sd .its2+.bd{margin-top:1.6cqw}
`;
