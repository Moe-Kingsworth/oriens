// Extracted verbatim from references/lfc-hymn-display.html (design authority).
// Original CSS is preserved; ORIENS embedding overrides live in lfcTemplateEmbedCss.ts.
export const LFC_HYMN_CSS = String.raw`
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

.sd.lyr{align-items:center;text-align:center}
.lbl{font:700 calc(1.5cqw*var(--k,1)) "Space Mono",monospace;letter-spacing:.18em;text-transform:uppercase;color:#ffd24a;margin-bottom:1.4cqw}
.ttl{font:400 calc(7cqw*var(--k,1))/1.05 Anton,Impact,sans-serif;text-transform:uppercase;margin:0 0 2cqw}
.auth{font:700 calc(1.6cqw*var(--k,1)) "Space Mono",monospace;letter-spacing:.14em;text-transform:uppercase;color:#ffd78a;margin:0}
.tg2{background:#ffd24a;color:#1a0c0a;font:800 calc(2cqw*var(--k,1)) "Plus Jakarta Sans",sans-serif;padding:.5cqw 3.4cqw .5cqw 1.8cqw;clip-path:polygon(0 0,100% 0,95% 100%,0 100%);text-transform:uppercase;margin-bottom:2.4cqw}
.tg2.rt{background:linear-gradient(90deg,#ff7a2f,#d41f2b);color:#fff}
.ly{font-weight:800;font-size:calc(var(--fs,4.4)*1cqw*var(--k,1));line-height:1.5}
.ly.rfr{font-style:italic;color:#ffd78a;border-left:.7cqw solid #ff7a2f;padding-left:3cqw;text-align:left}
.ft{position:absolute;bottom:3.6cqw;font:700 1.3cqw "Space Mono",monospace;letter-spacing:.14em;text-transform:uppercase;color:#ffd24a}
.caps .ly{text-transform:uppercase}
.sd{background:radial-gradient(40% 60% at 80% 30%,rgba(222,96,78,.5),transparent 70%),linear-gradient(135deg,#2a0608,#5a0a12)}
textarea,input[type=text]{width:100%;background:#15100f;color:#f3ece3;border:1px solid #4a3d37;border-radius:9px;padding:8px 10px;font:500 13px "Plus Jakarta Sans",sans-serif;margin-bottom:6px}
textarea{min-height:130px;resize:vertical}
.fr{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
.fr .bt.act{background:#4a1a1d;border-color:#d41f2b}
`;
