const services=[["Ruter og WiFi", "Vi finner årsaken til tregt nett, plasserer ruteren der den gir bedre dekning og kobler til enhetene dine."], ["Oppsett og IT-hjelp", "Vi setter opp PC, mobil, TV og skriver, kobler dem til nettet og viser deg hvordan du bruker dem."], ["Gammelt utstyr", "Vi hjelper deg med å slette personlige filer og tilbakestille utstyr før du gir det bort eller leverer det til gjenvinning."], ["Virus og sikkerhet", "Vi ser etter mistenkelige programmer, hjelper deg med å fjerne virus og går gjennom sikkerhetsinnstillingene med deg."]];
const $=id=>document.getElementById(id);
$('service').innerHTML='<option value="">Velg tjeneste</option>'+services.map(s=>'<option>'+s[0]+'</option>').join('')+'<option>Annet</option>';
function choose(i){$('preview').hidden=true;$('service').value=services[i][0];location.hash='bestill';$('service').focus({preventScroll:true})}
$('quiz').onchange=()=>{let v=$('quiz').value;$('useAdvice').disabled=v==='';$('advice').textContent=v===''?'Velg et problem for å finne riktig tjeneste.':'Vi anbefaler '+services[+v][0]+'. '+services[+v][1]+' Vi kan undersøke problemet ved en gratis befaring.'};$('useAdvice').onclick=()=>choose(+$('quiz').value);
$('menu').onclick=()=>{$('links').classList.toggle('open');$('menu').setAttribute('aria-expanded',$('links').classList.contains('open'))};document.querySelectorAll('#links a').forEach(a=>a.onclick=()=>{$('links').classList.remove('open');$('menu').setAttribute('aria-expanded','false')});
try{document.body.classList.toggle('dark',localStorage.getItem('shapt-theme')==='dark')}catch{}$('theme').onclick=()=>{document.body.classList.toggle('dark');try{localStorage.setItem('shapt-theme',document.body.classList.contains('dark')?'dark':'light')}catch{}};
$('booking').onsubmit=e=>{e.preventDefault();let d=new FormData(e.target);let msg='Hei SHAPT! Jeg ønsker gratis befaring.\nNavn: '+d.get('name')+'\nTelefon: '+d.get('phone')+'\nTjeneste: '+d.get('service')+'\nProblem: '+d.get('problem')+(d.get('date')?'\nØnsket dato: '+d.get('date'):'')+(d.get('time')?'\nØnsket tid: '+d.get('time'):'');$('message').textContent=msg;$('sms').href='sms:+4741163701'+(/iPad|iPhone|iPod/.test(navigator.userAgent)?'&':'?')+'body='+encodeURIComponent(msg);$('preview').hidden=false;$('preview').focus();$('copy').textContent='Kopier melding'};
$('booking').addEventListener('input',()=>{$('preview').hidden=true});async function copy(t,b){try{await navigator.clipboard.writeText(t);b.textContent='Kopiert!'}catch{prompt('Kopier teksten:',t)}}$('copy').onclick=()=>copy($('message').textContent,$('copy'));$('copyPhone').onclick=()=>copy('+47 411 63 701',$('copyPhone'));$('share').onclick=async()=>{let text='SHAPT – lokal IT-hjelp i Oslo. Gratis befaring: +47 411 63 701.';try{if(navigator.share)await navigator.share({title:'SHAPT',text});else await copy(text,$('share'))}catch{}};
const dateField=$('booking').elements.date;
const today=new Date();
dateField.min=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
document.addEventListener('keydown',event=>{
 if(event.key==='Escape' && $('links').classList.contains('open')){
   $('menu').click();
   $('menu').focus();
 }
});
function showPolicy(hash) {
  if (hash === '#vilkar' || hash === '#personvern') {
    const policy = document.getElementById(hash.slice(1));
    policy.open = true;
    policy.querySelector('summary').focus({preventScroll:true});
  }
}
document.querySelectorAll('footer a[href^="#"]').forEach(link =>
  link.addEventListener('click', () => showPolicy(link.hash))
);
window.addEventListener('hashchange', () => showPolicy(location.hash));
showPolicy(location.hash);
