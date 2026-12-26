const $=q=>document.querySelector(q),dlg=$('dialog')
const messages=["I'm here","Running 5 min late","Got a table inside","At the entrance","Waiting outside","Need to cancel"]
const hairNames=['long','short','curly','','no'],hairColours=['dark brown','auburn','blond','grey','chestnut','black']
const topNames=['green','blue','gold','red','purple','navy']
// Words for the drawn avatar, so people can spot each other in a busy café.
function describe(a){
 const [style,h,,c,glasses,beard,stubble]=a
 if(globalThis.LANG==='de'){
  const colour=['dunkelbraune','rotbraune','blonde','graue','kastanienbraune','schwarze'][h],len=['lange ','kurze ','lockige ','',''][style]
  const top=['grünes','blaues','goldenes','rotes','lila','marineblaues'][c]
  return [style===4?'Glatze':style===3?`${colour} Haare im Dutt`:`${len}${colour} Haare`,glasses&&'Brille',beard?'Bart':stubble&&'Dreitagesbart',`ein ${top} Oberteil`].filter(Boolean).join(', ')
 }
 return [style===4?'no hair':style===3?`${hairColours[h]} hair in a bun`:`${hairNames[style]} ${hairColours[h]} hair`,glasses&&'glasses',beard?'a beard':stubble&&'stubble',`a ${topNames[c]} top`].filter(Boolean).join(', ')
}
const escapeText=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function modal(title,html){
 $('#heading').textContent=title
 dlg.querySelector('section').innerHTML=html
 if(!dlg.open)dlg.showModal()
}
const icons={
 find:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0m-2 6 6 6',
 plans:'M3 9h18M6 9l-2 12M18 9l2 12M5 5h14M8 5V2m8 3V2',
 pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 magic:'M10 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2ZM19 2v6m-3-3h6',
 time:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 coffee:'M3 7h14v6q0 6-7 6t-7-6ZM17 8h2a3 3 0 0 1 0 6h-2M6 3v1m5-1v1M2 22h17',
 check:'M4 13l5 5L20 6',
 shield:'M12 2l8 3v6q0 7-8 11Q4 18 4 11V5ZM9 12l2 2 4-5',
 plus:'M12 4v16M4 12h16',
 key:'M13 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0m-1.5 3.5L21 21m-4-4 2-2m0 4 2-2',
 close:'M7 7l10 10M17 7 7 17',
 leaf:'M5 19C5 10 11 4 20 4c0 9-6 15-15 15ZM5 19l7-7',
 share:'M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6'
}
// The rubber stamp on the ticket: two rings, the word in the middle, Bissn and the time on the arcs. The filter roughens
// the edge and leaves small gaps in the ink, a little different each time, like a real stamp pressed by hand.
let stampCount=0
function stamp(word,time=''){
 const id='ink'+(++stampCount),seed=Math.floor(Math.random()*90)+1
 // gaps: where the low noise is high, the ink did not take. Rings get more gaps than the lettering, so the word stays readable.
 const ink=(f,cut)=>`<filter id="${f}" x="-10%" y="-10%" width="120%" height="120%">
  <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="${seed}" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" result="rough"/>
  <feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="4" seed="${seed+7}" result="blot"/>
  <feColorMatrix in="blot" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -11 ${cut}" result="gaps"/>
  <feComposite in="rough" in2="gaps" operator="in"/></filter>`
 return `<svg class="ink" viewBox="0 0 120 120" aria-hidden="true"><defs>${ink(id,7)}${ink(id+'t',8.6)}
 <path id="${id}a" d="M22 60a38 38 0 0 1 76 0"/><path id="${id}b" d="M17 60a43 43 0 0 0 86 0"/></defs>
 <g filter="url(#${id})" fill="none" stroke="currentColor">
  <circle cx="60" cy="60" r="55" stroke-width="4"/><circle cx="60" cy="60" r="47" stroke-width="1.6"/>
  <path d="M22 46.5h76M22 77.5h76" stroke-width="2.2"/></g>
 <g filter="url(#${id}t)" fill="currentColor" font-weight="800" text-anchor="middle">
  <text font-size="11" letter-spacing="3.2"><textPath href="#${id}a" startOffset="50%">BISSN</textPath></text>
  ${time?`<text font-size="10" letter-spacing="2"><textPath href="#${id}b" startOffset="50%">${time}</textPath></text>`:''}
  <text class="word" x="60" y="71.5" font-size="28" letter-spacing="1.5">${word}</text>
 </g></svg>`
}
function icon(key){return `<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`}
const looks=[
 [0,1,1,0,true,false],[1,2,0,1,false,true],[2,0,3,2,false,false],[3,0,2,3,true,false]
]
// A new person starts from a random drawing, so two strangers on one ticket never look like twins.
// Hair, skin, top and glasses are random; no beard by default (people add one in the avatar editor), so a drawing
// never contradicts someone's name before they have touched it.
looks[3]=(()=>{const r=n=>Math.floor(Math.random()*n)
 return [[0,1,2,3,1,0][r(6)],[0,1,2,4,5][r(5)],r(6),r(6),r(3)===0,false,false]})()
const hairs=['#352a29','#9c4729','#d49a46','#a7aaab','#70452e','#211e23']
const skins=['#ffe0bd','#efb28c','#c78b62','#945835','#74452c','#58331f']
const shirts=['#286b61','#376493','#e3a32b','#be593e','#815282','#263451']
function face(a){
 const [style,h,s,c,glasses,beard,stubble]=a
 const hair=hairs[h],skin=skins[s]
 const cuts=[
 'M21 57Q13 17 45 16Q85 14 79 58L72 48Q61 44 59 30Q49 46 27 44L25 57Z',
 'M22 55Q11 36 23 25L19 20L33 21L31 13L46 17Q58 8 68 19Q86 26 77 54L71 40Q61 31 52 34Q38 41 28 37L26 53Z',
 'M20 58Q4 52 15 39Q5 26 23 23Q20 6 38 14Q50 0 61 12Q82 6 80 25Q97 31 85 45Q90 57 77 60L71 43Q63 43 58 34Q50 44 41 37Q37 45 27 43L24 58Z',
 'M22 54Q8 23 42 17Q77 9 79 47L74 56Q69 43 64 34Q45 49 26 43Z',
 'M21 55Q14 39 25 31L26 54ZM76 54L72 32Q84 39 76 54Z']
 return `<svg viewBox="0 0 100 100" class="face" aria-hidden="true">
 <circle cx="50" cy="50" r="50" fill="${['#f5dfc6','#f4e3ba','#dae8db','#dce8f4','#eedde9','#f4dacd'][c]}"/>
 <g stroke="#382e2a" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.9">
 ${style===0?'<path d="M22 40Q13 59 12 92Q46 99 88 92Q87 63 77 39" fill="'+hair+'"/>':''}
 ${style===3?'<circle cx="58" cy="15" r="13" fill="'+hair+'"/>':''}
 <path d="M14 101Q21 77 48 78Q77 76 86 101" fill="${shirts[c]}"/>
 <path d="M41 70L40 80Q49 90 60 80L59 69" fill="${skin}"/>
 <path d="M25 51Q13 44 18 58Q20 64 26 62Q29 78 49 79Q69 80 74 62Q83 63 83 54Q82 48 75 51Q76 18 50 19Q22 20 25 51Z" fill="${skin}"/>
 ${style===4?'':'<path d="'+cuts[style]+'" fill="'+hair+'"/>'}
 ${beard?'<path d="M26 56Q32 69 44 64Q50 61 57 65Q70 69 75 54Q75 81 50 81Q24 80 26 56" fill="'+hair+'"/>':''}
 ${stubble && !beard?'<path stroke="none" fill="'+hair+'" opacity=".2" d="M26 56Q32 69 44 64Q50 61 57 65Q70 69 75 54Q74 77 50 79Q27 78 26 56"/><path fill="none" stroke="'+hair+'" stroke-width="1.5" stroke-dasharray="0 2.6" opacity=".8" d="M28 61Q32 73 43 76Q50 77.5 57 76Q68 73 72 61M32 67Q38 75.5 50 76M68 67Q62 75.5 50 76M42 63Q50 60.5 58 63"/>':''}
 <g fill="#1f1512" stroke="none"><circle cx="37" cy="53" r="${s>3?2.1:1.8}"/><circle cx="63" cy="53" r="${s>3?2.1:1.8}"/></g><g fill="#fff" stroke="none" opacity=".9"><circle cx="37.8" cy="52.2" r=".65"/><circle cx="63.8" cy="52.2" r=".65"/></g>
 <g fill="none" ${s>3?'stroke="#1f1512" stroke-width="2.1"':''}><path d="M31 46q5-3 10-1M59 45q5-2 10 1M50 54l-2 6 4 1"/>
 <path d="M43 66q7 7 14 0" stroke="${beard?'#fff5de':'#532e29'}"/>
 ${glasses?'<path stroke="none" fill="#fff" opacity=".15" d="M46 53a9 9 0 1 1-18 0 9 9 0 1 1 18 0M72 53a9 9 0 1 1-18 0 9 9 0 1 1 18 0"/><path stroke-width="2.6" stroke="'+(s>3?'#1a110e':'#382e2a')+'" d="M47 53a10 10 0 1 1-20 0 10 10 0 1 1 20 0M73 53a10 10 0 1 1-20 0 10 10 0 1 1 20 0M47 52q3-3 6 0M27 51l-5-2m51 2 5-2"/>':''}
 </g></g></svg>`
}
let draftLook
function editFace(){
 draftLook=looks[3].slice()
 const groups=[
  ['Hair style',['Long','Short','Curly','Bun','None']],
  ['Hair colour',['Dark brown','Auburn','Blond','Grey','Chestnut','Black'],hairs],
  ['Skin tone',['Light','Peach','Tan','Brown','Deep','Dark'],skins],
  ['Top colour',['Green','Blue','Gold','Red','Purple','Navy'],shirts]
 ]
 modal('Design your avatar',`<div id="sketch"><div id="preview"></div><small>Help your guest spot you across the café. Only your drawing is shown.</small></div>
 ${groups.map(([label,options,palette],k)=>`<div role="group" aria-label="${label}"><strong>${label}</strong>
 <div class="features" id="look${k}">${options.map((t,j)=>`<button aria-label="${t}" title="${t}" aria-pressed="${draftLook[k]===j}" data-action="feature" data-k="${k}" data-j="${j}" ${palette?'class="tone" style="--tone:'+palette[j]+'"':''}>${palette?'':t}</button>`).join('')}</div></div>`).join('')}
 <div role="group" aria-label="Facial hair"><strong>Facial hair</strong>
 <div class="features" id="facial">${['None','Stubble','Beard'].map((t,j)=>`<button aria-pressed="${facial(draftLook)===j}" data-action="facial" data-j="${j}">${t}</button>`).join('')}</div></div>
 <label class="check"><input type="checkbox" ${draftLook[4]?'checked':''} data-action="glasses">Glasses</label>
 <button class="primary" data-action="save-avatar">Save avatar</button>`)
 dlg.scrollTop=0
 $('#preview').innerHTML=face(draftLook)
}
function chooseFeature(k,value){
 draftLook[k]=value
 if(k<4)Array.from($('#look'+k).children).forEach((b,j)=>b.setAttribute('aria-pressed',j===value))
 $('#preview').innerHTML=face(draftLook)
}
// Facial hair: 0 none, 1 stubble, 2 beard (stored as the beard and stubble flags).
const facial=a=>a[5]?2:a[6]?1:0
function chooseFacial(v){
 draftLook[5]=v===2
 draftLook[6]=v===1
 Array.from($('#facial').children).forEach((b,j)=>b.setAttribute('aria-pressed',j===v))
 $('#preview').innerHTML=face(draftLook)
}
function updateAvatar(){$('#portrait').innerHTML=face(looks[3]);const me=$('#me');if(me)me.innerHTML=face(looks[3])+'<span>Profile</span>'}
