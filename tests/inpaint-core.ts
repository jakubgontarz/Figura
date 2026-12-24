// Test algorytmu Łatki (bez przeglądarki): npx tsx tests/inpaint-core.ts
// Sprawdza przypadki brzegowe: róg obrazu, przezroczystość, całkowita maska, drobny obraz, wąska rysa, wydajność.
import { inpaintRGBA, growMask, planInpaintCrop } from '../src/core/InpaintCore.ts';
function mk(W:number,H:number,f:(x:number,y:number)=>number[]){const d=new Uint8ClampedArray(W*H*4);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const c=f(x,y);d.set(c,(y*W+x)*4);}return d;}
function holeRect(W:number,H:number,x0:number,y0:number,x1:number,y1:number){const m=new Uint8Array(W*H);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)m[y*W+x]=1;return m;}
function t(name:string,fn:()=>void){const s=performance.now();try{fn();console.log('OK  ',name,Math.round(performance.now()-s)+'ms');}catch(e){console.log('FAIL',name,e);}}
const unchanged=(a:Uint8ClampedArray,b:Uint8ClampedArray,m:Uint8Array)=>{for(let i=0;i<m.length;i++)if(!m[i])for(let c=0;c<4;c++)if(a[i*4+c]!==b[i*4+c])throw new Error('known px changed '+i);};
// 1 hole at corner/border
t('hole at image corner',()=>{const W=100,H=80;const d=mk(W,H,(x,y)=>[x*2,y*3,100,255]);const m=holeRect(W,H,0,0,20,15);const r=inpaintRGBA(d,W,H,m)!;if(!r)throw 'null';unchanged(d,r,m);});
// 2 fully transparent layer with hole -> stays transparent
t('transparent stays transparent',()=>{const W=100,H=80;const d=new Uint8ClampedArray(W*H*4);const m=holeRect(W,H,30,30,50,50);const r=inpaintRGBA(d,W,H,m)!;for(let i=0;i<m.length;i++)if(m[i]&&r[i*4+3]!==0)throw 'alpha '+r[i*4+3];});
// 3 object on transparent bg edge: left half opaque green, right transparent, hole across the edge
t('alpha edge continuation',()=>{const W=120,H=80;const d=mk(W,H,(x,y)=>x<60?[0,200,0,255]:[0,0,0,0]);const m=holeRect(W,H,50,30,70,50);const r=inpaintRGBA(d,W,H,m)!;
  const L=r[(40*W+52)*4+3], R=r[(40*W+68)*4+3];console.log('   alpha left',L,'right',R,'rgb',r[(40*W+52)*4+1]);if(L<200||R>55)throw 'edge not continued';});
// 4 everything masked -> null
t('all masked => null',()=>{const W=20,H=20;const d=mk(W,H,()=>[1,2,3,255]);const m=holeRect(W,H,0,0,20,20);if(inpaintRGBA(d,W,H,m)!==null)throw 'expected null';});
// 5 tiny image
t('tiny image',()=>{const W=9,H=9;const d=mk(W,H,(x,y)=>[x*20,y*20,0,255]);const m=holeRect(W,H,3,3,5,5);const r=inpaintRGBA(d,W,H,m);console.log('   result',r?'ok':'null');});
// 6 thin scratch
t('thin scratch',()=>{const W=200,H=150;const d=mk(W,H,(x,y)=>[(x>>3)%2?200:50,100,((y>>3)%2)?200:50,255]);const m=holeRect(W,H,98,10,101,140);const r=inpaintRGBA(d,W,H,m)!;unchanged(d,r,m);});
// 7 perf large
t('perf 1000x1000 ctx, 300x300 hole',()=>{const W=1000,H=1000;let s=1;const rnd=()=>((s=(s*1664525+1013904223)>>>0)/4294967296);const d=mk(W,H,(x,y)=>[120+rnd()*40,((x>>4)+(y>>4))%2?160:90,80,255]);const m=holeRect(W,H,350,350,650,650);const r=inpaintRGBA(d,W,H,m)!;unchanged(d,r,m);});
t('plan crop',()=>{const p=planInpaintCrop(10,10,60,60,500,400);console.log('  ',JSON.stringify(p));});
t('growMask radius',()=>{const W=40,H=40;const m=holeRect(W,H,20,20,21,21);const g=growMask(m,W,H,5);let n=0;for(const v of g)n+=v;console.log('   area',n,'expected ~',Math.round(Math.PI*25.25));if(!g[20*W+25]||g[20*W+26]||!g[25*W+20]||g[26*W+20])throw 'radius';});
