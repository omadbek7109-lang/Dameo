// @ts-nocheck — a self-contained animated scene written in plain DOM code (ported from the approved prototype)
/**
 * 🎁 Yangi yil qutisi — the scene. Everything lives in a shadow root, so neither the app's CSS nor this page's CSS can
 * touch each other. Art: public/quti (cut from the owner's drawing: base, lid and wax seal are separate layers).
 * It draws and animates only; the data comes from `o.api` (services/newYearBox.ts).
 */
import type { Lang } from '../i18n/index.tsx';
import type { NyBox, NyInfo } from '../services/newYearBox.ts';
import { TEXT } from './boxText.ts';

export interface BoxOptions {
  lang: Lang;
  /** a friend's code: open the writing page at once */
  to: string | null;
  api: {
    mine(): Promise<NyBox>;
    create(): Promise<NyBox>;
    info(code: string): Promise<NyInfo>;
    send(code: string, name: string, body: string, anon: boolean, style: number): Promise<number>;
    report(id: number): Promise<void>;
  };
  /** beta only: look at the opening before the date */
  preview: (() => Promise<NyBox>) | null;
  /** ask the writer's name (beta: no accounts) */
  askName: boolean;
  /** open the share sheet of my box at once */
  askSend?: boolean;
  name: string;
  link(code: string): string;
  /** get Telegram's picture card ready; true: it will be sent instead of the plain text and link */
  prepare(): Promise<boolean>;
  share(link: string, text: string): Promise<void>;
  copy(text: string): Promise<boolean>;
  exit(): void;
  /** leave the friend's address (the page is now my own box) */
  home(): void;
  /** may the bot write to this player? asked before a box is created */
  allow(): Promise<boolean>;
  tap(): void;
  active(): boolean;
  music: boolean;
  saveMusic(on: boolean): void;
  topInset(): number;
}

const CSS = `:host{all:initial;position:fixed;inset:0;z-index:60;display:block;overflow:hidden;background:#071226;color-scheme:dark;--ink:#f1efe9;--gold:#f0cf8c;--pen:#2a2130;color:var(--ink);font:500 16px/1.4 Lora,Georgia,serif;-webkit-user-select:none;user-select:none;-webkit-text-size-adjust:100%}
#app{position:absolute;top:var(--top,0px);bottom:0;left:50%;width:100%;max-width:480px;transform:translateX(-50%);isolation:isolate}
textarea,input{-webkit-user-select:text;user-select:text}#txt:focus,#txt:focus-visible,#nm:focus,#nm:focus-visible{outline:none;box-shadow:none}#txt{caret-color:#8d211d;-webkit-tap-highlight-color:transparent}

/* Tun #071226, qor #e9eefb, oltin #f0cf8c, muhr #9c2220, siyoh #2a2130 */
*{box-sizing:border-box;min-width:0;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;touch-action:manipulation}
button:focus-visible,textarea:focus-visible{outline:2px solid #fff;outline-offset:3px;border-radius:12px}
h1,h2,.num,.time b{background:linear-gradient(#fdf1d3 12%,#efcd88 60%,#d9a659);-webkit-background-clip:text;background-clip:text;color:transparent}
h1{margin:0;font:italic 700 min(calc(var(--ch,7px)*5),calc(var(--cw,4px)*9.7))/1.2 Lora,Georgia,serif;text-align:center}
h2{margin:0;font:700 min(calc(var(--ch,7px)*2.75),calc(var(--cw,4px)*4.9))/1.25 Lora,Georgia,serif}
p{margin:0;font-size:clamp(13px,min(calc(var(--ch,7px)*2.2),calc(var(--cw,4px)*4)),18px);line-height:1.34;text-align:center;text-wrap:balance}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
#snow{position:absolute;inset:0;width:100%;height:100%;z-index:6;pointer-events:none}
.view{position:absolute;inset:0;z-index:3}.view.soft::before{content:'';position:absolute;inset:calc(-1*var(--top,0px)) 0 0;background:url(quti/soft.jpg) center/cover;z-index:-1}.view.col{display:flex;flex-direction:column;align-items:center}
.rnd{position:absolute;top:14px;width:46px;height:46px;border-radius:50%;z-index:9;display:grid;place-items:center;color:var(--gold);background:radial-gradient(#1c2740,#0d1528);border:1.5px solid #c99f5c;box-shadow:0 3px 9px #0009}
.rnd svg{width:23px}.back{left:14px}#music{right:14px}#music[aria-pressed=true] .off{display:none}#music[aria-pressed=false]{color:#a99a7c}
/* sahna: orqa fon, nur, konvertlar, quti oldi, qopqoq, muhr alohida qatlam */
#art{position:absolute;left:50%;top:50%;width:max(calc(var(--cw,4px)*100),calc(var(--ch,7px)*66.667));aspect-ratio:2/3;transform:translate(-50%,-50%);z-index:1;transform-origin:49% 31%}
#sky{left:0;bottom:calc(100% - 1px);width:100%;height:100%;transform:scaleY(-1);object-fit:cover}#cam{position:absolute;inset:0;transform-origin:49% 31%}#cam>*{position:absolute}.full{inset:0;width:100%;height:100%;display:block}
#front{clip-path:polygon(0 30.1%,18.4% 30.1%,19.63% 30.16%,44.53% 30.98%,55.27% 30.78%,78.42% 30.23%,79.8% 30.1%,100% 30.1%,100% 100%,0 100%)}
.ray{left:0;width:100%;top:-17.6%;mix-blend-mode:screen;opacity:0;transform-origin:50% 97.5%}
#core{left:14%;top:23.5%;width:71%;height:14%;background:radial-gradient(closest-side,#fff3cf 0,#ffd27ccc 30%,#ffae4555 60%,#ff9a2a00);mix-blend-mode:screen;opacity:0}
#seam{left:17%;top:28.6%;width:65%;height:4.6%;background:radial-gradient(closest-side,#fff0c4,#ffbf5c99 45%,#ff9a2a00);mix-blend-mode:screen;opacity:0}
#lid{left:17.19%;top:14.45%;width:63.67%;transform-origin:50% 72%}#lid img,#sl img{display:block;width:100%}
#sl{left:55.37%;top:26.82%;width:12.5%}#sl img+img{position:absolute;inset:0}
.h1{clip-path:polygon(0 0,55% 0,46% 20%,57% 38%,44% 58%,54% 79%,47% 100%,0 100%)}.h2{clip-path:polygon(100% 0,55% 0,46% 20%,57% 38%,44% 58%,54% 79%,47% 100%,100% 100%)}
#flyers{inset:0}#flyers img{position:absolute;width:20%;left:39%;top:27%}
#dim{position:absolute;inset:0 -50vw;z-index:2;background:linear-gradient(#050c1c00 24%,#060d1edd 58%);opacity:0;transition:opacity .9s;pointer-events:none}#app.lit #dim{opacity:1}
#fx{position:absolute;inset:0;width:100%;height:100%;z-index:5;pointer-events:none}
.fade{animation:fa .6s both}@keyframes fa{from{opacity:0;transform:translateY(10px)}}
.out{opacity:0;transition:opacity .35s;pointer-events:none}
/* joylar rasmning o'z balandligiga nisbatan */
.at{position:absolute;left:0;right:0;display:grid;justify-items:center}
.div{display:block;width:min(80%,calc(var(--ch,7px)*49))}
.hit{position:absolute;left:14%;right:14%;top:14%;height:28%;z-index:2}
.card{position:absolute;left:50%;top:42.8%;width:min(94%,calc(var(--ch,7px)*53));height:calc(var(--ch,7px)*14.9);transform:translateX(-50%);background:url(quti/card.webp) center/100% 100%;z-index:3}
.card span{position:absolute;left:0;right:0;top:13%;display:flex;gap:.5em;justify-content:center;align-items:center;font-size:min(calc(var(--ch,7px)*2.35),calc(var(--cw,4px)*4.5));font-weight:600}.card span svg{width:1.75em;color:var(--gold)}
.num{position:absolute;left:0;right:0;top:40%;text-align:center;font:700 min(calc(var(--ch,7px)*6.9),54px)/1 Lora,serif}
.lead{display:flex;align-items:center;gap:10px}.lead h2{white-space:nowrap}.lead svg{width:28px;color:var(--gold);flex:none}
.time{display:flex;align-items:center;gap:9px;padding:.35em .85em;border-radius:2em;background:#121b34cc;border:1px solid #ffffff2e;font-size:min(calc(var(--ch,7px)*2.9),22px)}.time svg{width:1.2em;color:var(--gold)}.time b{line-height:1.25}
.btn{position:absolute;left:50%;top:83.9%;width:min(94%,calc(var(--ch,7px)*47.2));height:calc(var(--ch,7px)*12.3);transform:translateX(-50%);z-index:4;background:url(quti/btn.webp) center/100% 100%;color:#2a1804;font-weight:700;font-size:min(calc(var(--ch,7px)*3.2),25px);display:flex;align-items:center;justify-content:center;gap:.5em;padding-top:.45em;transition:filter .12s,transform .12s}
.btn:active{transform:translateX(-50%) scale(.975);filter:brightness(.93)}.btn svg{width:1.45em}
#share .s,#share.made .g{display:none}#share.made .s{display:block}
.shake{animation:sh .5s}@keyframes sh{20%{rotate:-1.2deg}45%{rotate:1deg}70%{rotate:-.6deg}}
.pop{animation:pop .5s cubic-bezier(.2,1.6,.4,1)}@keyframes pop{0%{transform:scale(.3);opacity:0}}
#toast{position:absolute;z-index:8;left:50%;bottom:17%;transform:translate(-50%,12px);width:max-content;max-width:90%;padding:10px 18px;border-radius:22px;background:#0a1430f7;border:1px solid #c99f5c88;text-align:center;opacity:0;transition:.25s;pointer-events:none}
#toast.show{opacity:1;transform:translate(-50%,0)}


#shade{position:absolute;inset:calc(-1*var(--top,0px)) 0 0;z-index:10;background:#030817c4;display:flex;align-items:flex-end}
#msg{width:100%;padding:20px 16px 12px;border-radius:26px 26px 0 0;background:#101c3a;border-top:1px solid #c99f5c88;animation:up .3s ease-out}@keyframes up{from{transform:translateY(60%)}}
#msg h2{margin-bottom:12px}#post{border-radius:16px;overflow:hidden;background:#1b2a4f;margin-bottom:8px}#post img{display:block;width:100%;aspect-ratio:1280/819;max-height:calc(var(--ch,7px)*30);object-fit:cover;object-position:50% 30%}
#post p{padding:11px 14px 12px;white-space:pre-line;text-align:left;font-size:15.5px;line-height:1.35;text-wrap:wrap}#post p::first-line{font-weight:700}#post b{display:block;margin:0 8px 8px;padding:9px;border-radius:10px;background:#35508a;text-align:center;font-size:15.5px;font-weight:600}#tg:disabled{filter:saturate(.5) brightness(.8)}#post u{color:#8fc1ff;text-decoration:none}
#msg .btn{position:relative;top:0;height:84px;width:100%;font-size:20px}#msg .no{width:100%;min-height:44px;color:#c0c9de}
.wh{width:100%;padding:max(16px,calc(var(--ch,7px)*3.4)) 66px 0;flex:none}.wh p{margin:4px -44px 0}.wh h1{font-size:min(calc(var(--ch,7px)*4.2),calc(var(--cw,4px)*7.2))}
.paper{position:relative;background:url(quti/paper.webp) center/100% 100%;filter:drop-shadow(0 16px 22px #0009);color:var(--pen)}
#sheet{flex:1;min-height:0;max-height:500px;width:calc(100% - 20px);margin:10px 0 max(58px,calc(var(--ch,7px)*9));transition:transform .7s cubic-bezier(.6,-.1,.7,.5),opacity .7s}
#sheet.gone{transform:translateY(-10%) scale(.12) rotate(-14deg);opacity:0}
#txt{position:absolute;left:11%;top:23%;width:77%;height:47%;border:0;border-radius:0;background:none;resize:none;color:var(--pen);font:600 27px/32px Caveat,'Segoe Script',cursive;outline-offset:6px;background-image:linear-gradient(#0000 31px,#8a6a4a4d 31px);background-size:100% 32px;background-attachment:local}
#txt::placeholder{color:#77675f}
.row{position:absolute;left:11%;right:12%;bottom:15.5%;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14.5px;font-weight:600;white-space:nowrap}
.row button{min-height:44px;display:flex;align-items:center;gap:8px}#font{padding:0 12px 0 10px;min-height:38px;border:1.5px solid #8d211d88;border-radius:20px;color:#8d211d}#font b{font-size:18px}#font span{font-size:14px}
#len{position:absolute;right:12%;bottom:25.5%;font-size:13px;color:#7a6255;font-variant-numeric:tabular-nums}#len.full{color:#a3211d;font-weight:700}
#sent.now>*{animation:none}
#anon i{width:42px;height:25px;border-radius:13px;background:#9d8d80;position:relative;transition:.2s}#anon i::after{content:"";position:absolute;width:19px;height:19px;border-radius:50%;background:#fff;left:3px;top:3px;transition:.2s;box-shadow:0 1px 3px #0006}
#anon[aria-checked=true] i{background:#8d211d}#anon[aria-checked=true] i::after{left:20px}
#send{top:auto;bottom:-52px;width:88%;height:84px;font-size:21px}
#v-write.done::before{display:none}#sent{position:absolute;inset:0}#sent>*{animation:fa .6s 1.9s both}@media(prefers-reduced-motion:reduce){#sent>*{animation:none}}#sent .btn,#sent .card{animation-name:fb}@keyframes fb{from{opacity:0}}


#ready{position:absolute;inset:0}
#lit{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center}
#cnt{position:absolute;z-index:5;left:50%;top:22px;transform:translateX(-50%);padding:4px 15px;border-radius:16px;background:#0c1936d0;border:1px solid #c99f5c88;font-weight:600}
#read{position:relative;width:100%;flex:1;min-height:0;margin:calc(var(--ch,7px)*33) 0 calc(var(--ch,7px)*13);display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;z-index:3}
#seald,#let{grid-area:1/1}#seald{width:min(80%,calc(var(--ch,7px)*48));text-align:center;padding-top:4%}
#env{position:relative;aspect-ratio:720/470;filter:drop-shadow(0 16px 18px #000a)}#env>*{position:absolute;inset:0;width:100%;height:100%;display:block}
#env .lt{inset:5% 5% auto;width:90%;height:88%;background:url(quti/paper.webp) center/100% 100%;z-index:2}
#env .fr{z-index:3}#env .fl{z-index:4;transform-origin:50% 1.3%}#env .sl{z-index:5;width:19%;height:auto;inset:42% auto auto 40.5%}
#seald b{display:block;margin-top:14px;font:italic 700 27px/1.3 Lora,serif;color:var(--gold)}
#let p{width:100%}#let{width:calc(100% - 22px);height:100%;max-height:430px;display:flex;flex-direction:column;justify-content:center;padding:19% 13% 15%;text-align:center}#let i{font-style:normal;display:inline-block;animation:ink .5s both}@keyframes ink{from{opacity:0;filter:blur(3px)}}
#let p{overflow-wrap:anywhere}#let small{margin-top:14px;font-size:16px;font-weight:600;color:#8d211d}

.time b{font-variant-numeric:tabular-nums;word-spacing:-.18em}
.col .wh{padding-left:66px;padding-right:66px}
.who{position:absolute;left:11%;right:12%;bottom:26.5%;display:flex;align-items:center;gap:8px;font-size:14.5px;font-weight:600;color:var(--pen)}
.who input{flex:1;min-width:0;height:36px;border:0;border-bottom:1.5px solid #8a6a4a88;border-radius:0;background:none;color:var(--pen);font:600 16px Lora,Georgia,serif;outline:none;padding:0 2px}
.named #txt{height:39%}.named #len{bottom:34.6%}
#left{display:none}
#ten{position:absolute;inset:0;z-index:9;display:grid;place-items:center;pointer-events:none;font:700 150px/1 Lora,serif;color:#fff3d2;text-shadow:0 0 50px #ffb84a,0 6px 20px #000}
#wait{position:absolute;inset:0;z-index:8;display:grid;place-content:center;justify-items:center;gap:14px;padding:26px;text-align:center;background:#071226d9}
#wait i{width:38px;height:38px;border-radius:50%;border:3px solid #f0cf8c44;border-top-color:#f0cf8c;animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(1turn)}}
#wait p{font-size:17px;max-width:30ch}#wait button{min-height:46px;padding:0 26px;border-radius:24px;border:1px solid #c99f5c;color:var(--gold);font-weight:700}
.rep{position:absolute;right:11%;bottom:11%;min-height:40px;font-size:13px;color:#7a6255;text-decoration:underline;text-underline-offset:3px}.rep:disabled{text-decoration:none;opacity:.7;cursor:default}
#test{position:absolute;z-index:9;left:50%;bottom:3px;transform:translateX(-50%);padding:6px 14px;border-radius:18px;background:#0c1936d0;border:1px dashed #c99f5c;font:600 13px/1.2 Lora,serif;color:var(--gold)}
@media(max-height:560px){.div{display:none}}
`;

/** the longest wish; the server checks the same number */
const MAX = 500;
/** handwritings a wish can have (saved with the letter): family, weight, size while writing, size when read */
const FONTS = [
  { f: "Caveat,'Segoe Script',cursive", w: 600, s: 27, r: 31 },
  { f: "'Marck Script',Caveat,cursive", w: 400, s: 25, r: 30 },
  { f: "Pacifico,Caveat,cursive", w: 400, s: 19, r: 23 },
  { f: "Lora,Georgia,serif", w: 'italic 600', s: 20, r: 23 },
];

export function mountBox(host: HTMLElement, o: BoxOptions): { destroy(): void; back(): void } {
const t=TEXT[o.lang],root=host.shadowRoot??host.attachShadow({mode:'open'});
root.innerHTML=`<style>${CSS}</style><main id="app">
<canvas id="snow" aria-hidden="true"></canvas>
<button class="rnd back" aria-label="${t.back}"><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H5M11 5l-7 7 7 7"/></svg></button>
<button class="rnd" id="music" aria-pressed="false" aria-label="${t.music}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13M9 9l11-2"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/><path class="off" d="M3 3l18 18"/></svg></button>

<div id="art" aria-hidden="true"><div id="cam"><img id="sky" src="quti/bg.jpg" alt="">
 <img class="full" src="quti/base.jpg" alt=""><img class="ray" id="r1" src="quti/ray1.jpg" alt=""><img class="ray" id="r2" src="quti/ray2.jpg" alt=""><i id="core"></i>
 <div id="flyers"></div><img class="full" id="front" src="quti/base.jpg" alt=""><i id="seam"></i>
 <div id="lid"><img src="quti/lid.webp" alt=""></div><div id="sl"><img class="h1" src="quti/seal.webp" alt=""><img class="h2" src="quti/seal.webp" alt=""></div>
 <img class="full" id="still" src="quti/bg.jpg" alt=""></div></div>
<div id="dim"></div><canvas id="fx" aria-hidden="true"></canvas>
<section class="view" id="v-box">
 <div class="at" style="top:5.8%"><h1>${t.title}</h1></div>
 <div class="at" style="top:11.9%"><img class="div" src="quti/div.webp" alt=""></div>
 <button class="hit" id="box" aria-label="${t.title}"></button>
 <div class="card"><span><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18v13H3zM3 7l9 7 9-7"/></svg>${t.forYou}</span><b class="num" id="n">0</b></div>
 <div class="at" style="top:58.6%;padding:0 14px"><div class="lead"><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 20c0-4 2.500-6 6.500-6s6.500 2 6.500 6zM16.500 11.500a2.800 2.800 0 10-1-5M17.500 14c2.600.300 4 2.300 4 6h-3"/></svg><h2>${t.sendLink}</h2></div><p>${t.askThem}</p></div>
 <div class="at" style="top:69%"><img class="div" src="quti/div.webp" alt=""></div>
 <div class="at" style="top:72.1%;padding:0 14px;gap:calc(var(--ch,7px)*.7)"><div class="time"><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2"/></svg><b class="cd">31-dekabr, 23:59</b></div><p><span id="when">${t.when}</span></p></div>
 <button class="btn" id="share"><svg class="g" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 6 7.300 4.300 8 2.500 11 3.500 12 7c1-3.500 4-4.500 4.700-2.700C17 6 15 7 12 7"/></svg><svg class="s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/></svg><span>${t.create}</span></button>
</section>

<section class="view soft col" id="v-write" hidden>
 <div class="wh"><h1 id="wt"></h1><p>${t.writeSub}</p></div>
 <div class="paper" id="sheet">
  <textarea id="txt" maxlength="${MAX}" aria-label="${t.wish}" placeholder="${t.ph}"></textarea>
  <span id="len">0/${MAX}</span>
  <label class="who" id="who" hidden>${t.yourName} <input id="nm" maxlength="24" autocomplete="off"></label>
  <div class="row"><button id="font" aria-label="${t.font}"><b>Aa</b> <span></span></button><button id="anon" role="switch" aria-checked="false">${t.hide} <i></i></button></div>
  <button class="btn" id="send"><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18v13H3zM3 7l9 7 9-7"/></svg><span>${t.put}</span></button>
 </div>
 <div id="sent" hidden>
  <div class="at" style="top:5.8%"><h1 id="st"></h1></div><div class="at" style="top:11.9%"><img class="div" src="quti/div.webp" alt=""></div>
  <div class="card"><span><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18v13H3zM3 7l9 7 9-7"/></svg><em id="ks" style="font-style:normal"></em></span><b class="num" id="k">1</b></div>
  <div class="at" style="top:59.5%;padding:0 20px;gap:calc(var(--ch,7px)*.9)"><p>${t.opensIn}</p><div class="time"><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2"/></svg><b class="cd"></b></div></div>
  <div class="at" style="top:72%;padding:0 20px;gap:calc(var(--ch,7px)*.6)"><h2 id="mt">${t.mineT}</h2><p id="ms">${t.mineS}</p></div>
  <button class="btn" id="mine"><svg class="g" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 6 7.300 4.300 8 2.500 11 3.500 12 7c1-3.500 4-4.500 4.700-2.700C17 6 15 7 12 7"/></svg><span id="mb">${t.mineB}</span></button>
 </div>
</section>

<section class="view" id="v-open" hidden>
 <div id="ready"><div class="at" style="top:5.8%"><h1>${t.openT}</h1></div><div class="at" style="top:11.9%"><img class="div" src="quti/div.webp" alt=""></div>
  <button class="hit" id="burst" aria-label="${t.openB}"></button>
  <div class="card"><span><svg  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18v13H3zM3 7l9 7 9-7"/></svg>${t.came}</span><b class="num" id="m">12</b></div>
  <div class="at" style="top:61%;padding:0 24px;gap:calc(var(--ch,7px)*1.2)"><h2 id="ot">${t.nowT}</h2><p id="os">${t.nowS}</p></div>
  <button class="btn" id="openb"><svg class="g" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 6 7.300 4.300 8 2.500 11 3.500 12 7c1-3.500 4-4.500 4.700-2.700C17 6 15 7 12 7"/></svg><span id="ob">${t.openB}</span></button></div>
 <div id="lit" hidden><span id="cnt"></span>
  <div id="read" aria-live="polite"><button id="seald"><div id="env"><img src="quti/env_in.webp" alt=""><i class="lt"></i><img class="fr" src="quti/env_front.webp" alt=""><img class="fl" src="quti/env_flap.webp" alt=""><img class="sl h1" src="quti/seal.webp" alt=""><img class="sl h2" src="quti/seal.webp" alt=""></div><b>${t.whoWrote}</b><span>${t.tapEnv}</span></button><div class="paper" id="let" hidden><p></p><small></small><button class="rep" id="rep">${t.report}</button></div></div>
  <button class="btn" id="next">${t.next}</button></div>
</section>
<div id="shade" hidden><div id="msg" role="dialog" aria-label="${t.share}"><h2>${t.msgT}</h2>
 <div id="post"><img src="quti/${t.pic}.jpg" alt=""><p><span id="pm"></span><u id="lk"></u></p><b id="pb" hidden>${t.wishB}</b></div>
 <button class="btn" id="tg"><svg class="s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/></svg>${t.inTg}</button><button class="no" id="no">${t.copy}</button></div></div>
<div id="ten" hidden></div><div id="wait"><i></i><p></p><button hidden></button></div>${o.preview ? `<button id="test" hidden>${t.test}</button>` : ''}
<div id="toast" role="status"></div>
</main>`;
const $=i=>root.getElementById(i);
let dead=false,mine=null,to=null,skew=0,opensAt=Date.parse('2026-12-31T23:59:00+05:00'),due=false,testing=false;
const timers=new Set(),every=(f,ms)=>timers.add(setInterval(f,ms)),later=(f,ms)=>{const i=setTimeout(()=>{timers.delete(i);if(!dead)f()},ms);timers.add(i);return i};
let st={view:'box',at:0,shown:false,opened:false,anon:false,style:0},tt;
const all=()=>mine?.letters??[];
const toast=s=>{$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(tt);tt=later(()=>$('toast').classList.remove('show'),2300)};
const replay=(e,c)=>{e.classList.remove(c);void e.offsetWidth;e.classList.add(c)};
const made=()=>!!mine?.code;
const left=()=>opensAt-(Date.now()+skew);
const p2=n=>String(n).padStart(2,'0');
function clock(){const s=Math.max(0,Math.ceil(left()/1e3)),d=s/86400|0,v=`${d?t.days(d)+' ':''}${p2(s/3600%24|0)}:${p2(s/60%60|0)}:${p2(s%60)}`;root.querySelectorAll('.cd').forEach(e=>e.textContent=v);
 const ten=st.view=='box'&&made()&&s>0&&s<=10;if($('ten').hidden==ten)$('ten').hidden=!ten;if(ten&&$('ten').textContent!=s){$('ten').textContent=s;A($('ten'),[{transform:'scale(1.7)',opacity:0},{transform:'none',opacity:1,offset:.3},{transform:'scale(.92)',opacity:.7}],{duration:950});thud()}
 if(s==0&&!due){due=true;if(st.view=='box'&&made()){mask(true);later(()=>load(),300+Math.random()*2500)}else if(st.view=='box')show('box')}}
const count=()=>{$('n').textContent=mine?.count??0;$('m').textContent=all().length;$('share').querySelector('span').textContent=made()?t.share:t.create;$('share').classList.toggle('made',made());clock()};
/* qisqa tilak katta harfda, uzuni qog'ozga sig'guncha kichrayadi */
function fitLetter(f){const p=$('let').querySelector('p'),run=()=>{if(dead||$('let').hidden)return;const c=getComputedStyle($('let')),room=$('let').clientHeight-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom)-$('let').querySelector('small').offsetHeight-14;
 for(let z=f.r;z>=11;z-=.5){p.style.font=`${f.w} ${z}px/1.25 ${f.f}`;if(p.offsetHeight<=room)break}};
 run();document.fonts?.load?.(`${f.w} 20px ${f.f.split(',')[0]}`).then(run,()=>{})}
/* shikoyat maktubni o'chirmaydi: u qutida qoladi, faqat tugma o'zgaradi */
function repText(){const r=!!all()[st.at]?.rep;$('rep').textContent=r?t.repDone:t.report;$('rep').disabled=r}
function letterText(){repText();const l=all()[st.at],txt=l.body||t.hidden,w=l.from;$('let').querySelector('p').innerHTML='';const words=txt.split(/\s+/),gap=Math.min(.07,2.2/words.length);words.forEach((w,k)=>{const i=document.createElement('i');i.textContent=w;i.style.animationDelay=.25+k*gap+'s';$('let').querySelector('p').append(i,' ')});$('let').querySelector('small').textContent=w||t.secret;fitLetter(FONTS[l.style]??FONTS[0]);}
function letter(){const L=all();$('cnt').textContent=`${st.at+1} / ${L.length}`;$('seald').hidden=st.shown;$('let').hidden=!st.shown;if(st.shown&&!$('let').querySelector('p').childNodes.length)letterText();if(!st.shown)$('let').querySelector('p').textContent='';$('next').hidden=!st.shown;$('next').textContent=st.at+1<L.length?t.next:t.again}
function show(v){st.view=v;$('toast').classList.remove('show');for(const k of['box','write','open'])$('v-'+k).hidden=k!=v;mask(false);
 if(v=='write'){$('sent').hidden=true;$('sheet').hidden=false;$('sheet').classList.remove('gone');$('v-write').classList.remove('done');$('v-write').querySelector('.wh').hidden=false}
 $('shade').hidden=true;reset();if($('test'))$('test').hidden=v!='box'||!made();
 if(v=='open'){$('ready').querySelectorAll('.out').forEach(e=>e.classList.remove('out'));const none=!all().length;$('ot').textContent=none?t.noneT:t.nowT;$('os').textContent=none?t.noneS:t.nowS;$('ob').textContent=none?t.toArena:t.openB;if(st.opened)opened();$('ready').hidden=st.opened;$('lit').hidden=!st.opened;if(!none)letter()}
 count()}
/* yuklanish / xabar oynasi */
function mask(on,text,btn,act){const w=$('wait'),b=w.querySelector('button');w.hidden=!on;w.querySelector('i').hidden=!!text;w.querySelector('p').textContent=text||'';b.hidden=!btn;b.textContent=btn||'';b.onclick=act||null}
const errText=e=>t.err[e?.kind]??t.err.net;
async function load(){mask(true);try{mine=await o.api.mine();if(dead)return;skew=mine.skew;opensAt=mine.opensAt;due=left()<=0;
 if(mine.open&&made()){st.opened=st.shown=false;st.at=0;show('open')}else if(due)mask(true,t.closed,t.toArena,o.exit);else{show('box');if(made()&&o.askSend){o.askSend=false;$('share').click()}}}catch(e){if(!dead)mask(true,errText(e),t.retry,load)}}
async function friend(code){mask(true);try{const i=await o.api.info(code);if(dead)return;if(i.mine)return load();if(i.open)return mask(true,t.closed,t.toBox,load);to={code,name:i.name};$('wt').textContent=t.writeTo(i.name);$('ks').textContent=t.forHim(i.name);fitTitle();show('write');if(i.wrote){$('k').textContent=i.count;inside(true);sentText()}}catch(e){if(!dead)mask(true,errText(e),e?.kind=='net'?t.retry:t.toBox,e?.kind=='net'?()=>friend(code):load)}}
function fitTitle(){const n=$('wt').textContent.length;$('wt').style.fontSize=n>17?`calc(var(--cw,4px)*${Math.max(4.3,7.2*17/n)})`:''}
/* tilak qutida: yozish varag'i o'rniga quti va sanoq */
function inside(now){$('st').textContent=now?t.already:t.sent;$('sheet').hidden=true;$('v-write').querySelector('.wh').hidden=true;$('v-write').classList.add('done');$('sent').hidden=false;$('sent').classList.toggle('now',!!now)}
async function sentText(){try{mine=await Promise.race([o.api.mine(),new Promise((_,x)=>later(x,2500))])}catch{}if(!dead&&made()){$('mt').textContent=t.haveT;$('ms').textContent=t.haveS;$('mb').textContent=t.toBox}}

/* musiqa: shu sahifa uchun yozilgan ohang, brauzerda chalinadi */
let ac,bus,mel,on=false,want=o.music,timer,step=0,when=0;
const hz=m=>440*2**((m-69)/12);
function init(){if(ac)return;ac=new(window.AudioContext||webkitAudioContext)();bus=ac.createGain();bus.gain.value=.8;const lim=ac.createDynamicsCompressor();bus.connect(lim).connect(ac.destination);
 const n=ac.sampleRate*2.6|0,ir=ac.createBuffer(2,n,ac.sampleRate);for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n)**3.2}
 const rv=ac.createConvolver(),wet=ac.createGain();rv.buffer=ir;wet.gain.value=.34;rv.connect(wet).connect(lim);bus.connect(rv);mel=ac.createGain();mel.gain.value=0;mel.connect(bus)}
function bell(m,t,v,out=mel,len=1.9){for(const[r,a,d]of[[1,1,1],[2,.32,.6],[4.07,.14,.22]]){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=hz(m)*r;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*a,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+len*d);o.connect(g).connect(out);o.start(t);o.stop(t+len*d+.05)}}
function pad(ch,t,len){for(const m of ch){const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=hz(m);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.028,t+.9);g.gain.linearRampToValueAtTime(0,t+len+.5);o.connect(g).connect(mel);o.start(t);o.stop(t+len+.6)}}
/* Kuylar: 0 — shu bo'lim uchun yozilgan sokin ohang; qolganlari ochilish uchun: "Jingle Bells" (1857) va
   "В лесу родилась ёлочка" (1905) — mualliflik muddati o'tgan xalq kuylari; oxirgisi o'zimiz yozgan bayramona kuy.
   har kuy: q — bitta qadam (s), n — takt uzunligi (qadam), c — akkordlar (taktga bittadan), m — [nota, qadam] */
const D=[50,57,62,66],G=[43,50,59,62],AA=[45,52,57,61],BM=[47,54,59,62],F=[41,53,57,60],C=[48,52,55,60],BB=[46,53,58,62],GG=[43,50,55,59],C7=[48,55,58,64];
const TUNES=[
 {q:.36,n:6,v:.13,c:[D,BM,G,AA,D,[42,54,57,61],GG,[45,52,57,64]],m:[74,2,78,1,81,2,78,1,83,2,81,1,78,3,79,2,78,1,74,2,71,1,76,3,73,3,74,2,78,1,81,2,86,1,85,2,81,1,78,3,79,2,83,1,81,2,78,1,76,6]},
 {q:.15,n:8,v:.15,c:[C,C,C,C,F,C,GG,GG,C,C,C,C,F,C,GG,C],m:[76,2,76,2,76,4,76,2,76,2,76,4,76,2,79,2,72,3,74,1,76,8,77,2,77,2,77,3,77,1,77,2,76,2,76,3,76,1,76,2,74,2,74,2,76,2,74,4,79,4,76,2,76,2,76,4,76,2,76,2,76,4,76,2,79,2,72,3,74,1,76,8,77,2,77,2,77,3,77,1,77,2,76,2,76,3,76,1,79,2,79,2,77,2,74,2,72,8]},
 {q:.17,n:8,v:.15,c:[F,F,F,C7,BB,F,C7,F],up:[72,2],m:[81,2,81,2,79,2,81,2,77,2,72,2,72,2,72,2,81,2,81,2,82,2,79,2,84,6,84,2,74,2,74,2,82,2,82,2,81,2,79,2,77,2,72,2,81,2,81,2,79,2,81,2,77,6,72,2]},
 {q:.16,n:8,v:.14,c:[G,D,[40,52,55,59],C,G,D,C,D,G,D,[40,52,55,59],C,G,D,G,G],m:[79,2,83,2,86,2,83,2,81,2,78,2,81,4,79,2,83,2,88,2,86,2,84,4,83,2,81,2,79,2,83,2,86,2,91,2,90,2,86,2,81,4,84,2,83,2,81,2,79,2,81,6,0,2,79,2,83,2,86,2,83,2,81,2,78,2,81,4,79,2,83,2,88,2,86,2,84,4,83,2,81,2,79,2,83,2,86,2,88,2,86,2,83,2,81,4,79,8,0,8]},
];
let tn=0;const flat=TUNES.map(x=>{const a=[];for(let i=0;i<x.m.length;i+=2){a.push([x.m[i],x.m[i+1]]);for(let k=1;k<x.m[i+1];k++)a.push(null)}return a});
function play(n){tn=n;step=0;if(on)when=Math.max(ac.currentTime+.25,when)}
let party=1+Math.floor(Math.random()*3);
function tick(){while(when<ac.currentTime+.5){const u=TUNES[tn],f=flat[tn],k=step%u.n,c=u.c[(step/u.n|0)%u.c.length],e=f[step%f.length];if(k==0)pad(c,when,u.q*u.n);if(e&&e[0])bell(e[0],when,u.v,mel,tn?1.2:1.9);
 if(!tn)bell(c[[0,1,2,3,2,1][k]]+12,when,.035);else if(k%4==0){bell(c[0]+12,when,.06,mel,.8)}else if(k%4==2){bell(c[2]+12,when,.035,mel,.5);jing(when)}
 when+=u.q;step++;if(step==f.length*(tn?2:4)&&tn){tn=1+tn%3;step=0;when+=.6}}}
/* qo'ng'iroqcha */
let nz;function jing(t){if(!nz){nz=ac.createBuffer(1,ac.sampleRate*.12|0,ac.sampleRate);const d=nz.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*(1-i/d.length)**4}const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();s.buffer=nz;f.type='highpass';f.frequency.value=7200;g.gain.value=.05;s.connect(f).connect(g).connect(mel);s.start(t)}
function music(v){init();on=v;$('music').setAttribute('aria-pressed',v);clearInterval(timer);ac.resume().catch(()=>{});mel.gain.cancelScheduledValues(ac.currentTime);mel.gain.setTargetAtTime(v?.75:0,ac.currentTime,.35);if(v){when=ac.currentTime+.08;timer=setInterval(tick,120)}}
const sfx=(ms,gap=.07,v=.12)=>{if(!on)return;ms.forEach((m,i)=>bell(m,ac.currentTime+i*gap,v,bus,1.5))};
const thud=()=>{if(!on)return;const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.frequency.setValueAtTime(150,t);o.frequency.exponentialRampToValueAtTime(48,t+.16);g.gain.setValueAtTime(.55,t);g.gain.exponentialRampToValueAtTime(.001,t+.24);o.connect(g).connect(bus);o.start();o.stop(t+.26)};
root.querySelectorAll('.back').forEach(b=>b.onclick=()=>back());
$('music').onclick=e=>{e.stopPropagation();want=!on;o.saveMusic(want);music(want)};
root.addEventListener('click',e=>{if(want&&!on&&!e.target.closest('#music'))music(true)},true);
const vis=()=>{if(ac&&on)o.active()?ac.resume():ac.suspend()};document.addEventListener('visibilitychange',vis);later(function f(){vis();later(f,1500)},1500);

/* sahna harakatlari */
const RM=matchMedia('(prefers-reduced-motion:reduce)').matches,app=$('app'),lid=$('lid'),sl=$('sl'),[s1,s2]=sl.children;let tok=0,live=[],busy=false;
const A=(e,k,o)=>{const a=e.animate(k,{fill:'both',easing:'ease',...o,...(RM?{duration:1,delay:0,iterations:1}:{})});live.push(a);return a};
const wait=ms=>new Promise(r=>{const t=tok;setTimeout(()=>t==tok&&r(),RM?10:ms)});
function reset(){tok++;live.forEach(a=>a.cancel());live=[];$('flyers').innerHTML='';$('still').style.visibility='';app.classList.remove('lit');busy=false}
const begin=()=>{reset();busy=true;$('still').style.visibility='hidden'};
const LID='translate(-9%,-50%) rotate(-14deg) scale(1.03)';
const hum=(n,s=.15,f=700,q=.8)=>{if(!on)return;const t=ac.currentTime,b=ac.createBuffer(1,ac.sampleRate*n|0,ac.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;const o=ac.createBufferSource(),l=ac.createBiquadFilter(),g=ac.createGain();o.buffer=b;l.type='bandpass';l.Q.value=q;l.frequency.setValueAtTime(f*.4,t);l.frequency.exponentialRampToValueAtTime(f*2,t+n*.6);g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(s,t+n*.35);g.gain.linearRampToValueAtTime(0,t+n);o.connect(l).connect(g).connect(bus);o.start()};
const crack=()=>hum(.09,.5,2600,.5);
function light(v,ms){A($('core'),[{opacity:v}],{duration:ms});A($('r1'),[{opacity:v}],{duration:ms});A($('r2'),[{opacity:v*.8}],{duration:ms*1.3})}
function sway(){A($('r1'),[{transform:'rotate(-2.5deg)'},{transform:'rotate(2.5deg)'}],{duration:5200,iterations:Infinity,direction:'alternate',easing:'ease-in-out'});A($('r2'),[{transform:'rotate(3deg) scaleX(.96)'},{transform:'rotate(-3deg) scaleX(1.04)'}],{duration:4100,iterations:Infinity,direction:'alternate',easing:'ease-in-out'})}
function opened(){begin();busy=false;app.classList.add('lit');A(s1,[{opacity:0}],{duration:1});A(s2,[{opacity:0}],{duration:1});light(.85,1);sway();A(lid,[{transform:LID},{transform:LID+' translateY(-3%) rotate(1deg)'}],{duration:3000,iterations:Infinity,direction:'alternate',easing:'ease-in-out'})}
function split(a,b,h){const f=(e,x,r)=>A(e,[{transform:'none',opacity:1},{transform:`translate(${x*.35}%,-14%) rotate(${r*.25}deg)`,offset:.22,easing:'cubic-bezier(.5,0,1,.7)'},{transform:`translate(${x}%,${h}%) rotate(${r}deg)`,opacity:1,offset:.85},{transform:`translate(${x}%,${h}%) rotate(${r}deg)`,opacity:0}],{duration:820,easing:'ease-out'});f(a,-46,-75);f(b,52,88)}
/* konvert qutidan otilib chiqadi; x,y ekran foizida, z yaqinlashishi */
function shoot(x,y,z,r,delay,ms=1500){const e=new Image;e.src='quti/env.webp';e.alt='';$('flyers').append(e);const w=$('art').clientWidth/100;A(e,[{transform:`translate(${x*.08*w}px,${7*w}px) scale(.42) rotate(${-r*.4}deg)`,opacity:0},{opacity:1,offset:.1},{transform:`translate(${x*.62*w}px,${y*.82*w}px) scale(${.6+z*.35}) rotate(${r*.6}deg)`,offset:.5,easing:'cubic-bezier(.3,0,.8,.6)'},{opacity:1,offset:.86},{transform:`translate(${x*w}px,${y*w}px) scale(${z}) rotate(${r*1.4}deg)`,opacity:0}],{duration:ms,delay,easing:'cubic-bezier(.12,.75,.35,1)'})}
async function shut(){light(0,380);A(lid,[{transform:'translate(-4%,-40%) rotate(-9deg)'},{transform:'none',offset:.6,easing:'ease-out'},{transform:'translateY(-3%) rotate(.6deg)',offset:.78,easing:'ease-in'},{transform:'none'}],{duration:620,easing:'cubic-bezier(.6,0,.9,.6)'});await wait(370);thud();puff(200,810,462,34);await wait(270);
 A(sl,[{opacity:0,transform:'scale(2.6) rotate(-24deg)'},{opacity:1,offset:.35},{transform:'scale(.9)',offset:.72},{transform:'none',opacity:1}],{duration:430,easing:'cubic-bezier(.5,0,.8,.5)'});await wait(300);thud();puff(585,675,482,14,'#ffcf7a');A($('cam'),[{transform:'none'},{transform:'scale(1.012)'},{transform:'none'}],{duration:220});await wait(260);reset()}
async function peek(){begin();A(sl,[{opacity:0}],{duration:1});hum(.5,.2,500);A(lid,[{transform:'none'},{transform:'translate(-4%,-46%) rotate(-11deg)',offset:.75},{transform:'translate(-4%,-40%) rotate(-9deg)'}],{duration:640,easing:'cubic-bezier(.3,.1,.2,1)'});light(.8,420);puff(200,810,455,18);await wait(660)}
async function nudge(){if(busy)return;begin();A($('seam'),[{opacity:0},{opacity:.95},{opacity:0}],{duration:760});A(lid,[{transform:'none'},{transform:'translateY(-4.5%) rotate(-1.3deg)',offset:.22},{transform:'translateY(-.5%) rotate(.9deg)',offset:.45},{transform:'translateY(-2.4%) rotate(-.6deg)',offset:.66},{transform:'none'}],{duration:760});A(sl,[{transform:'none'},{transform:'translateY(-6%)'},{transform:'none'}],{duration:380});puff(200,810,350,12);await wait(780);reset()}
async function openBox(){begin();play(party);$('ready').querySelectorAll('.at,.card,.btn').forEach(e=>e.classList.add('out'));
 A($('cam'),[{transform:'none'},{transform:'translateY(7%) scale(1.26)',offset:.4},{transform:'translateY(6%) scale(1.2)',offset:.62},{transform:'none'}],{duration:3500,easing:'ease-in-out'});
 A(sl,[{transform:'none'},{transform:'scale(.9)',offset:.6},{transform:'none'}],{duration:260});thud();await wait(270);crack();split(s1,s2,330);puff(590,675,482,20,'#e0523f');
 /* qopqoq ichkaridan itarilyapti */
 A($('seam'),[{opacity:0},{opacity:.35,offset:.3},{opacity:.2,offset:.42},{opacity:.7,offset:.66},{opacity:.5,offset:.76},{opacity:1}],{duration:1150});
 A(lid,[{transform:'none'},{transform:'translateY(-1.6%) rotate(-.7deg)',offset:.12},{transform:'none',offset:.24},{transform:'translateY(-2.6%) rotate(1deg)',offset:.4},{transform:'none',offset:.52},{transform:'translateY(-4%) rotate(-1.4deg)',offset:.66},{transform:'translateY(-1%) rotate(.8deg)',offset:.8},{transform:'translateY(1.2%)'}],{duration:1150});
 for(const t of[150,320,300]){await wait(t);thud();puff(200,810,345,9)}await wait(380);
 hum(.9,.4,800);A($('seam'),[{opacity:1},{opacity:0}],{duration:500});A($('core'),[{opacity:0},{opacity:1,offset:.18},{opacity:.85}],{duration:1400});A($('r1'),[{opacity:0},{opacity:1,offset:.2},{opacity:.85}],{duration:1600});A($('r2'),[{opacity:0},{opacity:1,offset:.3},{opacity:.7}],{duration:1900});sway();
 A(lid,[{transform:'translateY(1.2%)'},{transform:'translate(-6%,-70%) rotate(-21deg) scale(1.08)',offset:.5,easing:'ease-in-out'},{transform:LID}],{duration:1500,easing:'cubic-bezier(.15,.8,.3,1)'});
 sfx([62,69,74,78,81,86,90,93],.07,.15);puff(200,810,350,46);spark(74);
 [[-46,-52,2.1,-60],[40,-60,1.7,70],[-20,-66,1.4,40],[56,-30,2.4,95],[-60,-22,2.2,-85],[14,-70,1.5,-35]].forEach((q,i)=>shoot(...q,120+i*170,1500));
 await wait(1500);A(lid,[{transform:LID},{transform:LID+' translateY(-3%) rotate(1deg)'}],{duration:3000,iterations:Infinity,direction:'alternate',easing:'ease-in-out'});
 st.opened=true;$('ready').hidden=true;$('lit').hidden=false;app.classList.add('lit');letter();arrive();busy=false}
const envp=()=>[$('env').querySelector('.lt'),$('env').querySelector('.fl'),...$('env').querySelectorAll('.sl')];
function arrive(){$('seald').style.visibility='';const h=app.clientHeight;hum(.45,.16,900);A($('env'),[{transform:`translateY(${-h*.31}px) scale(.12) rotate(-40deg)`,opacity:0},{opacity:1,offset:.12},{transform:`translateY(${-h*.36}px) scale(.42) rotate(14deg)`,offset:.4,easing:'cubic-bezier(.4,0,.3,1)'},{transform:'translateY(3%) scale(1.05) rotate(-4deg)',opacity:1,offset:.82,easing:'ease-out'},{transform:'rotate(-2deg)'}],{duration:1000,easing:'cubic-bezier(.2,.7,.4,1)'});
 $('seald').querySelectorAll('b,span').forEach(e=>A(e,[{opacity:0},{opacity:1}],{duration:400,delay:850}));later(()=>spark(14),60)}
async function unseal(){if(busy||st.shown)return;busy=true;const[lt,fl,a,b]=envp();thud();crack();A(a.parentNode,[{transform:'rotate(-2deg)'},{transform:'scale(.965)',offset:.3},{transform:'none'}],{duration:260});split(a,b,430);
 $('seald').querySelectorAll('b,span').forEach(e=>A(e,[{opacity:1},{opacity:0}],{duration:200}));await wait(240);hum(.28,.18,1500);
 const k=A(fl,[{transform:'perspective(900px) rotateX(0)',filter:'brightness(1)'},{transform:'perspective(900px) rotateX(90deg)',filter:'brightness(.72)'}],{duration:210,easing:'ease-in'});await wait(212);fl.src='quti/env_flapb.webp';fl.style.zIndex=1;A(fl,[{transform:'perspective(900px) rotateX(90deg)',filter:'brightness(.7)'},{transform:'perspective(900px) rotateX(180deg)',filter:'brightness(1.05)'}],{duration:260,easing:'ease-out'});await wait(200);
 hum(.4,.14,2000);A(lt,[{transform:'none'},{transform:'translateY(-88%)'}],{duration:520,easing:'cubic-bezier(.3,.1,.2,1)'});await wait(430);sfx([78,81,86],.09);
 A($('env'),[{transform:'none',opacity:1},{transform:'translateY(70%) scale(.9)',opacity:0}],{duration:420,easing:'ease-in'});st.shown=true;$('let').hidden=false;letterText();
 A($('let'),[{transform:'translateY(-16%) scale(.72,.5)',opacity:.2},{opacity:1,offset:.3},{transform:'scale(1.02)',offset:.75},{transform:'none',opacity:1}],{duration:560,easing:'cubic-bezier(.25,.8,.3,1)'});await wait(430);letter();clean();busy=false}
function clean(){const[lt,fl,a,b]=envp();[lt,a,b,fl,$('env')].forEach(e=>e.getAnimations().forEach(x=>x.cancel()));fl.src='quti/env_flap.webp';fl.style.zIndex=''}
async function following(){if(busy)return;busy=true;A($('let'),[{transform:'none',opacity:1},{transform:'translate(40%,-40%) scale(.5) rotate(16deg)',opacity:0}],{duration:330,easing:'ease-in'});hum(.3,.15,1200);await wait(320);$('let').getAnimations().forEach(x=>x.cancel());st.at=(st.at+1)%all().length;st.shown=false;letter();arrive();await wait(900);busy=false}

/* zarrachalar: faqat harakat paytida ishlaydi */
const fc=$('fx'),fg=fc.getContext('2d');let ps=[],pl=0;
const pt=(x,y)=>{const r=$('art').getBoundingClientRect(),a=app.getBoundingClientRect();return[r.left-a.left+r.width*x/1024,r.top-a.top+r.height*y/1536]};
function add(p){if(RM)return;if(!ps.length){fc.width=app.clientWidth;fc.height=app.clientHeight;pl=performance.now();requestAnimationFrame(run)}ps.push(p)}
function puff(x0,x1,y,n,c='#eef3ff'){for(let i=0;i<n;i++){const[a,b]=pt(x0+Math.random()*(x1-x0),y+Math.random()*10);add({x:a,y:b,vx:(Math.random()-.5)*90,vy:-30-Math.random()*90,g:330,r:.7+Math.random()*1.7,l:.6+Math.random()*.6,t:0,c})}}
function spark(n){for(let i=0;i<n;i++){const[a,b]=pt(300+Math.random()*410,458),q=-Math.PI/2+(Math.random()-.5)*1.7,v=90+Math.random()*330;add({x:a,y:b,vx:Math.cos(q)*v,vy:Math.sin(q)*v,g:70,d:1.5,r:.8+Math.random()*1.8,l:1.1+Math.random()*1.7,t:-Math.random()*.35,c:Math.random()<.35?'#fff3cf':'#ffc861',s:1})}}
function run(t){const d=Math.min(.04,(t-pl)/1e3);pl=t;fg.clearRect(0,0,fc.width,fc.height);ps=ps.filter(p=>(p.t+=d)<p.l);for(const p of ps){if(p.t<0)continue;const k=p.d?Math.exp(-p.d*d):1;p.vx*=k;p.vy=p.vy*k+p.g*d;p.x+=p.vx*d;p.y+=p.vy*d;const a=Math.min(1,(1-p.t/p.l)*1.6)*(p.s?.65+.35*Math.sin(p.t*22+p.r*9):.9);fg.fillStyle=p.c;if(p.s){fg.globalCompositeOperation='lighter';fg.globalAlpha=a*.22;fg.beginPath();fg.arc(p.x,p.y,p.r*3.4,0,7);fg.fill()}fg.globalAlpha=a;fg.beginPath();fg.arc(p.x,p.y,p.r,0,7);fg.fill();fg.globalCompositeOperation='source-over'}if(ps.length)requestAnimationFrame(run);else fg.clearRect(0,0,fc.width,fc.height)}
/* maktub kelgan quti ora-sira qimirlab turadi */
every(()=>{if(st.view=='box'&&made()&&mine.count&&!busy&&o.active()&&$('shade').hidden&&$('wait').hidden)nudge()},9000);

/* tugmalar */
$('box').onclick=()=>{nudge();toast(made()?t.patience:t.first)};
$('share').onclick=async()=>{if(made()){sfx([81,86]);card(false);$('shade').hidden=false;o.prepare().then(y=>{if(!dead)card(y)});return}
 if(busy)return;o.tap();busy=true;const yes=await o.allow();busy=false;if(dead)return;if(!yes){toast(t.allow);return}
 const go=o.api.create();go.catch(()=>{});await peek();spark(26);sfx([74,78,81,86]);
 try{const b=await go;if(dead)return;mine=b}catch(e){light(0,300);await shut();toast(errText(e));return}
 later(()=>{count();replay($('n'),'pop');toast(t.sealed);if($('test'))$('test').hidden=false},900);await shut()};
$('no').onclick=async()=>{const ok=await o.copy(o.link(mine.code));$('shade').hidden=true;toast(ok?t.copied:t.err.net)};$('shade').onclick=e=>{if(e.target==$('shade'))$('shade').hidden=true};
/* rasmli karta tayyor bo'lsa tugmasi, bo'lmasa oddiy havola ko'rinadi */
const card=y=>{$('pm').textContent=t.msg(mine.name||'DAMEO');$('lk').textContent='\n\n'+o.link(mine.code).replace(/^https?:\/\//,'');$('lk').hidden=y;$('pb').hidden=!y};
$('tg').onclick=async()=>{$('tg').disabled=true;try{await o.share(o.link(mine.code),t.msg(mine.name||'DAMEO'))}finally{if(!dead){$('tg').disabled=false;$('shade').hidden=true}}};
const pen=()=>{const f=FONTS[st.style];$('txt').style.font=`${f.w} ${f.s}px/32px ${f.f}`;$('font').querySelector('b').style.fontFamily=f.f;$('font').querySelector('span').textContent=`${st.style+1}/${FONTS.length}`};
$('font').onclick=()=>{st.style=(st.style+1)%FONTS.length;pen();sfx([83],0,.06)};pen();
const len=()=>{const n=$('txt').value.length;$('len').textContent=`${n}/${MAX}`;$('len').classList.toggle('full',n>=MAX)};$('txt').oninput=len;
$('anon').onclick=()=>{st.anon=!st.anon;$('anon').setAttribute('aria-checked',st.anon)};
let sending=false;
$('send').onclick=async()=>{if(sending)return;const x=$('txt').value.trim().replace(/\s+/g,' '),nm=$('nm').value.trim();if(x.length<2){toast(t.err.empty);$('txt').focus();return}
 if(o.askName&&!nm&&!st.anon){toast(t.nameFirst);$('nm').focus();return}
 sending=true;o.tap();$('txt').blur();$('send').querySelector('span').textContent=t.sending;let n;
 try{n=await o.api.send(to.code,nm,x,st.anon,st.style)}catch(e){if(e?.kind=='once'){inside(true);sentText();return}toast(errText(e));return}finally{sending=false;$('send').querySelector('span').textContent=t.put}
 if(dead)return;$('k').textContent=n;thud();$('sheet').classList.add('gone');$('txt').value='';len();
 await sentText();if(dead)return;
 later(async()=>{if(st.view!='write')return;inside();await peek();
  const e=new Image;e.src='quti/env.webp';e.alt='';$('flyers').append(e);const w=$('art').clientWidth/100;hum(.6,.16,900);A(e,[{transform:`translate(${12*w}px,${-52*w}px) scale(2) rotate(24deg)`},{transform:`translate(${-5*w}px,${-20*w}px) scale(1.25) rotate(-14deg)`,offset:.55,easing:'cubic-bezier(.5,0,1,.8)'},{transform:`translate(0,${15*w}px) scale(.8) rotate(4deg)`}],{duration:760,easing:'ease-out'});await wait(740);spark(30);sfx([74,78,81,86]);await wait(160);await shut();
  /* xat yetib bordi; endi (majburiy emas) bot yozishiga ruxsat so'raymiz */
  later(()=>{if(st.view=='write'||st.view=='box')void o.allow()},900)},RM?0:200)};
$('mine').onclick=()=>{o.home();load()};
$('openb').onclick=$('burst').onclick=()=>{if(!all().length)return o.exit();if(!busy&&!st.opened)openBox()};
$('seald').onclick=unseal;$('next').onclick=following;

every(clock,1000);
$('rep').onclick=async()=>{const l=all()[st.at];if(busy||!l||l.rep)return;try{await o.api.report(l.id)}catch(e){return toast(errText(e))}if(dead)return;l.rep=true;if(all()[st.at]===l)repText();toast(t.reported)};
if($('test'))$('test').onclick=async()=>{mask(true);try{const b=await o.preview();if(dead)return;if(!b.letters?.length){mask(false);return toast(t.testNone)}mine=b;st.opened=st.shown=false;st.at=0;testing=true;show('open')}catch(e){mask(false);toast(errText(e))}};
function back(){if(testing){testing=false;party=1+party%3;play(0);return load()}o.exit()}

/* qor: 30 kadr, kam zarracha, telefon qizimaydi */
const cv=$('snow'),cx=cv.getContext('2d'),fl=Array.from({length:38},(_,i)=>({x:Math.random(),y:Math.random(),r:.7+Math.random()*(i<6?3:1.5),v:.02+Math.random()*.035,p:Math.random()*6}));let last=0;
const fit=new ResizeObserver(()=>{cv.width=cv.clientWidth;cv.height=cv.clientHeight;draw(0)});fit.observe(cv);
function draw(dt){cx.clearRect(0,0,cv.width,cv.height);cx.fillStyle='#e9f0ff';for(const f of fl){f.y+=f.v*dt*(.6+f.r*.35);f.p+=dt*.7;if(f.y>1.02){f.y=-.02;f.x=Math.random()}cx.globalAlpha=f.r>2.4?.32:.6;cx.beginPath();cx.arc((f.x+Math.sin(f.p)*.012)*cv.width,f.y*cv.height,f.r,0,7);cx.fill()}}
if(!RM)requestAnimationFrame(function loop(t){if(dead)return;if(t-last>32){if(o.active())draw(Math.min(.1,(t-last)/1e3));last=t}requestAnimationFrame(loop)});


const size=new ResizeObserver(()=>{const a=$('app');host.style.setProperty('--top',o.topInset()+'px');host.style.setProperty('--ch',a.clientHeight/100+'px');host.style.setProperty('--cw',a.clientWidth/100+'px')});size.observe(host);size.observe($('app'));
host.style.setProperty('--top',o.topInset()+'px');
for(const f of['env_flapb.webp','env.webp','env_front.webp']){const i=new Image;i.src='quti/'+f}
if(o.askName){$('who').hidden=false;$('sheet').classList.add('named');$('nm').value=o.name}
if(o.to)friend(o.to);else load();
return{back,destroy(){dead=true;tok++;timers.forEach(i=>{clearTimeout(i);clearInterval(i)});clearInterval(timer);live.forEach(a=>a.cancel());size.disconnect();fit.disconnect();document.removeEventListener('visibilitychange',vis);ac?.close?.().catch?.(()=>{});root.innerHTML=''}};
}
