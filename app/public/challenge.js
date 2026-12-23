// Pass the link tag on to the app (?ref=flyer stays flyer), else count it as the challenge page.
 const tag=(location.search.match(/[?&]ref=([a-zA-Z0-9-]{1,24})(?:&|#|$)/)||[])[1]
 document.getElementById('go').href='/?ref='+(tag?tag.toLowerCase():'challenge')
 document.getElementById('share').addEventListener('click',async()=>{
  const url=location.origin+'/challenge?ref=shared', text='4 Mittagessen, 4 neue Menschen: machst du im Jänner mit?'
  try{ if(navigator.share){await navigator.share({title:'Same Table Challenge',text,url});return}
   await navigator.clipboard.writeText(text+' '+url); document.getElementById('shared').textContent='Link kopiert, einfach in einen Chat einfügen.'
  }catch(e){ if(e&&e.name!=='AbortError')prompt('Link kopieren:',url) }
 })
