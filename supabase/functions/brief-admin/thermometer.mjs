// Deterministic data visualization. The surrounding email carries exact amounts, labels and alt text.
// Generates a compact true PNG with no dependencies or external image-service calls.
const C={paper:[244,239,227],green:[35,74,61],track:[230,226,214],gold:[185,145,72],white:[255,253,246]};
const be=n=>Uint8Array.of(n>>>24,(n>>>16)&255,(n>>>8)&255,n&255);
const concat=parts=>{const r=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let i=0;for(const p of parts){r.set(p,i);i+=p.length;}return r;};
function crc32(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;}
function chunk(tag,data){const bytes=concat([new TextEncoder().encode(tag),data]);return concat([be(data.length),bytes,be(crc32(bytes))]);}
export async function fundingThermometer(f){
  if(!Number.isSafeInteger(f?.total)||!Number.isSafeInteger(f.annual)||f.annual<=0||!Number.isSafeInteger(f.goal)||f.goal<=0)throw Error('Invalid funding thermometer');
  const w=180,h=350,pixels=new Uint8Array(w*h*3);
  const set=(x,y,color)=>{if(x>=0&&x<w&&y>=0&&y<h)pixels.set(color,(y*w+x)*3);};
  const rect=(x,y,xx,yy,c)=>{for(let j=Math.max(0,y);j<Math.min(h,yy);j++)for(let i=Math.max(0,x);i<Math.min(w,xx);i++)set(i,j,c);};
  const circle=(cx,cy,r,c)=>{for(let y=cy-r;y<=cy+r;y++)for(let x=cx-r;x<=cx+r;x++)if((x-cx)**2+(y-cy)**2<=r*r)set(x,y,c);};
  const capsule=(x,y,width,height,c)=>{const r=width/2;rect(x,y+r,x+width,y+height-r,c);circle(x+r,y+r,r,c);circle(x+r,y+height-r,r,c);};
  rect(0,0,w,h,C.paper);
  capsule(56,15,58,270,C.green);capsule(60,19,50,262,C.track);
  circle(85,300,43,C.green);circle(85,300,39,C.track);
  const base=263,top=42,ratio=Math.max(0,Math.min(1,f.total/f.annual)),filled=Math.round((base-top)*ratio);
  if(filled>0)rect(68,base-filled,102,base,C.gold);
  circle(85,300,31,C.gold);
  // Milestone and annual-goal marks are positioned on the annual scale (not an exaggerated fill).
  const mark=Math.round(base-(base-top)*Math.min(1,f.goal/f.annual));
  rect(113,top-2,140,top+2,C.green);rect(113,mark-1,138,mark+2,C.green);
  const raw=new Uint8Array(h*(1+w*3));for(let y=0;y<h;y++)raw.set(pixels.subarray(y*w*3,(y+1)*w*3),y*(1+w*3)+1);
  const compressed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return concat([Uint8Array.of(137,80,78,71,13,10,26,10),chunk('IHDR',concat([be(w),be(h),Uint8Array.of(8,2,0,0,0)])),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())]);
}
