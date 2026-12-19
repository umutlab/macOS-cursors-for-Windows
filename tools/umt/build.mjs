import sharp from 'sharp'
import {writeFileSync as save} from 'node:fs'
import {Buffer as B} from 'node:buffer'
import assert from 'node:assert/strict'

const ink='#12141a'
const path=(d,fill=ink,stroke='white',w=1.35)=>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`
const line=(d,w=2)=>path(d,'none','white',w+2.5)+path(d,'none',ink,w)
const circle=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
// Hand trace of reference.png, widened at the stem for the smallest sizes.
const arrow=path('M2 2V22.4L6.6 18.2 9.6 26.2 13.7 24.6 10.5 16.6H16Z')
const hand=path('M10 27C9 23 3 18 3 15Q4 12 7 14L10 17V4C10 1 14 1 14 4V12 10C14 7 18 7 18 10V13 11C18 8 22 9 22 11V14 13C22 10 26 11 26 14V19C26 24 23 25 23 28H11Z','white',ink,1.65)
  +path('M15 18V22M19 18V22M22.5 18V21','none',ink,1.2)
const badge=c=>circle(24,23,7.6,'white')+circle(24,23,6.4,c)
function ring(i,x,y,r){
  let s=circle(x,y,r+1,'white')
  for(let j=0;j<12;j++){
    const a=(i+j)*Math.PI/6
    const color=`rgb(${155-j*14},${219-j*10},255)`
    s+=circle(x+r*.71*Math.cos(a),y+r*.71*Math.sin(a),r*.235,color)
  }
  return s
}
const axis='M4 16H28M9 11L4 16 9 21M23 11L28 16 23 21'
const rotate=(s,a)=>`<g transform="rotate(${a} 16 16)">${s}</g>`
const roles=[
  ['Normal',arrow,2,2],
  ['Help',arrow+badge('#146cf2')+path('M22 21Q22 19 24 19C27 19 27 22 25 22.8Q24 23 24 24','none','white',1.6)+circle(24,26.3,1,'white'),2,2],
  ['Working',i=>arrow+ring(i,24,23,6.65),2,2],
  ['Busy',i=>ring(i,16,16,11.5)],
  ['Precision',line('M3 16H12M20 16H29M16 3V12M16 20V29',1.6)+circle(16,16,1.2,ink)],
  ['Text',line('M11 4Q16 4 16 7Q16 4 21 4M16 7V25M11 28Q16 28 16 25Q16 28 21 28M13 16H19')],
  ['Pen',path('M3 29L5 21 23 3Q25 1 27 3L29 5Q31 7 29 9L11 27Z')+path('M6 22L10 26M21 6L26 11','none','white',1.4),4,28],
  ['Unavailable',circle(16,16,13,'white')+circle(16,16,11.7,'#e33238')+circle(16,16,8.4,'white')+path('M9 9L23 23','none','#e33238',3.3)],
  ...['Vertical','Horizontal','NWSE','NESW'].map((name,j)=>[name,rotate(line(axis,2.5),[90,0,45,-45][j])]),
  ['Move',line('M3 16H29M7 12L3 16 7 20M25 12L29 16 25 20M16 3V29M12 7L16 3 20 7M12 25L16 29 20 25',2.2)],
  ['Alternate',path('M16 2L6 16H13V28H19V16H26Z'),16,2],
  ['Link',hand,12,3],
  ['Location',hand+badge('#126bea')+path('M24 28Q16 19 24 18Q32 19 24 28Z','white','none')+circle(24,21.6,1.65,'#126bea'),12,3],
  ['Person',hand+badge('#126bea')+circle(24,20.8,2.15,'white')+path('M20 26Q24 20 28 26Q24 29 20 26','white','none'),12,3]
]
const join=(...a)=>B.concat(a)
function numbers(n,...values){
  const b=B.alloc(n*values.length)
  values.forEach((v,i)=>b.writeUIntLE(v,i*n,n))
  return b
}
const u32=(...v)=>numbers(4,...v), u16=(...v)=>numbers(2,...v)
const svg=s=>B.from(`<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="0 0 32 32">${s}</svg>`)
async function cursor(s,x,y){
  // Match Sierra Normal while keeping each original click position fixed.
  const scale=0.66
  const artwork=`<g transform="translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})">${s}</g>`
  const sizes=[32,48,64,96]
  const dir=[],images=[]
  let offset=6+sizes.length*16
  for(const n of sizes){
    const pixels=await sharp(svg(artwork)).resize(n).ensureAlpha().raw().toBuffer()
    const hx=Math.round(x*n/32),hy=Math.round(y*n/32)
    assert(pixels[4*(hy*n+hx)+3]>0, 'Hotspot outside artwork')
    const mask=B.alloc(Math.ceil(n/32)*4*n),rgba=B.alloc(n*n*4)
    for(let i=0;i<n*n;i++){
      const j=4*((n-1-Math.floor(i/n))*n+i%n)
      const [r,g,b,a]=pixels.subarray(j,j+4)
      rgba.set([b,g,r,a],4*i)
      if(!a) mask[Math.floor(i/n)*Math.ceil(n/32)*4+Math.floor(i%n/8)]|=128>>(i%8)
    }
    const img=join(u32(40,n,n*2),u16(1,32),u32(0,rgba.length,0,0,0,0),rgba,mask)
    dir.push(join(B.from([n,n,0,0]),u16(hx,hy),u32(img.length,offset)))
    images.push(img)
    offset+=img.length
  }
  return join(u16(0,2,sizes.length),...dir,...images)
}
const chunk=(id,data)=>join(B.from(id),u32(data.length),data,B.alloc(data.length%2))
function animate(frames){
  const count=frames.length
  return chunk('RIFF',join(B.from('ACON'),chunk('anih',u32(36,count,count,0,0,0,0,4,1)),
    chunk('LIST',join(B.from('fram'),...frames.map(f=>chunk('icon',f))))))
}
const files=[],tiles=[]
for(const [name,art,x=16,y=16] of roles){
  const animated=typeof art==='function'
  const frames=[]
  for(let i=0;i<(animated?12:1);i++){
    const s=animated?art(i):art
    if(!i) tiles.push(s)
    frames.push(await cursor(s,x,y))
  }
  const file=name+(animated?'.ani':'.cur')
  files.push(file)
  save('UMT/'+file,animated?animate(frames):frames[0])
}
const inf=String.raw`[Version]
Signature="$Windows NT$"
Provider="umutlab"

[DefaultInstall]
CopyFiles=Files
AddReg=Scheme

[DefaultInstall.NT]
CopyFiles=Files
AddReg=Scheme

[DestinationDirs]
Files=10,"Cursors\UMT-Classic-Normal"

[SourceDisksNames]
1="UMT Classic Normal"

[SourceDisksFiles]
${files.map(f=>f+'=1').join('\n')}

[Files]
${files.join('\n')}

[Scheme]
HKCU,"Control Panel\Cursors\Schemes","UMT Classic Normal",0x00020000,"${files.map(f=>'%10%\\Cursors\\UMT-Classic-Normal\\'+f).join(',')}"
`
save('UMT/Install.inf',inf.replaceAll('\n','\r\n'))
const panel=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="510">
<defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#f4f8ff"/><stop offset="1" stop-color="#bddaff"/></linearGradient></defs>
<rect width="1200" height="510" fill="url(#bg)"/>
<rect width="348" height="510" fill="#1264e8"/>
<g font-family="Segoe UI, sans-serif" fill="white">
<text x="40" y="68" font-size="24" font-weight="600" letter-spacing="5">UMT</text>
<text x="36" y="135" font-size="62" font-weight="700">Classic</text>
<g transform="translate(101 181) scale(9)">${arrow}</g>
<text x="40" y="469" font-size="20">Windows  /  1.1  Normal</text>
${tiles.map((s,i)=>`<g transform="translate(${380+i%6*132} ${46+Math.floor(i/6)*150})"><g transform="translate(30 0) scale(2.25)">${s}</g><text x="66" y="103" fill="#233b60" text-anchor="middle" font-size="17">${roles[i][0]}</text></g>`).join('')}
</g></svg>`
await sharp(B.from(panel)).png().toFile('UMT/Preview.png')
