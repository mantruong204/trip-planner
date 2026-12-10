import {styleButton} from './ui';
import {auth,google} from './firebase';
import {onAuthStateChanged,signInWithPopup,signOut} from 'firebase/auth';
const el=(tag:string,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
export function mountAppBar(root:HTMLElement){
 const bar=el('div');bar.className='app-bar';const brand=document.createElement('a');brand.href='?view=trips';brand.className='app-brand';const mark=el('span','↗');mark.className='brand-mark';brand.append(mark,el('span','Trip Planner'));bar.append(brand);
 const account=el('div');account.className='app-account';const status=el('p');status.className='account-error';status.setAttribute('role','status');bar.append(account,status);root.prepend(bar);
 function button(label:string,fn:()=>Promise<unknown>){const b=el('button',label) as HTMLButtonElement;b.type='button';b.onclick=async()=>{b.disabled=true;status.textContent='';try{await fn();}catch(e){status.textContent=String(e);}finally{b.disabled=false;}};return b;}
 onAuthStateChanged(auth,user=>{account.replaceChildren();if(!user){const b=styleButton(button('Đăng nhập Google',()=>signInWithPopup(auth,google)),'primary');b.classList.add('account-login');account.append(b);return;}
 const menu=document.createElement('details');menu.className='account-menu';const trigger=el('summary');trigger.setAttribute('aria-label','Tài khoản');const avatar=el('span',(user.displayName||'M').charAt(0).toUpperCase());avatar.className='person-avatar';if(user.photoURL&&/^https:\/\/[a-zA-Z0-9.-]*googleusercontent\.com\//.test(user.photoURL)){const img=document.createElement('img');img.src=user.photoURL;img.alt='';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();avatar.append(img);}trigger.append(avatar,el('span',user.displayName||'Member'),el('span','⌄'));menu.append(trigger);const panel=el('div');panel.className='account-popover';panel.append(el('strong',user.displayName||'Member'));const trips=document.createElement('a');trips.href='?view=trips';trips.textContent='Tất cả chuyến đi';panel.append(trips,button('Đăng xuất',()=>signOut(auth)));menu.append(panel);account.append(menu);
 menu.onkeydown=e=>{if(e.key==='Escape'){menu.open=false;trigger.focus();}};});
 document.addEventListener('pointerdown',e=>{const m=account.querySelector('details');if(m&&e.target instanceof Node&&!m.contains(e.target))m.open=false;});
}
export interface TabDefinition {id:string;label:string;panels:HTMLElement[];ownerOnly?:boolean}
export function mountTabs(root:HTMLElement,body:HTMLElement,tabs:TabDefinition[],ownerId?:string){
 const nav=el('nav');nav.className='workspace-tabs';nav.setAttribute('aria-label','Khu vực chuyến đi');nav.setAttribute('role','tablist');root.insertBefore(nav,body);
 let owner=false,active='',dayMode=false;
 const available=()=>tabs.filter(t=>!t.ownerOnly||owner).filter(t=>!dayMode||['trip-day','map','gear','safety','resources'].includes(t.id));
 const buttons=new Map<string,HTMLButtonElement>();
 function select(id:string,write=true){const options=available();const t=options.find(x=>x.id===id)||options[0];if(!t)return;active=t.id;for(const x of tabs){const visible=x.id===active&&options.includes(x);for(const p of x.panels){p.classList.toggle('tab-inactive',!visible);p.setAttribute('aria-hidden',String(!visible));}const b=buttons.get(x.id)!;b.hidden=!options.includes(x);b.setAttribute('aria-selected',String(visible));b.tabIndex=visible?0:-1;}if(write){const u=new URL(location.href);u.hash=t.id;history.replaceState(null,'',u);}buttons.get(active)?.scrollIntoView({block:'nearest',inline:'nearest'});window.dispatchEvent(new Event('trip-tab-change'));}
 for(const t of tabs){const b=el('button',t.label) as HTMLButtonElement;b.type='button';b.id='tab-'+t.id;b.setAttribute('role','tab');b.setAttribute('aria-controls',t.panels[0].id||t.id);for(const p of t.panels){p.setAttribute('role','tabpanel');p.setAttribute('aria-labelledby',b.id);}b.onclick=()=>select(t.id);b.onkeydown=e=>{const opts=available(),i=opts.findIndex(x=>x.id===active);let n=-1;if(e.key==='ArrowRight')n=(i+1)%opts.length;if(e.key==='ArrowLeft')n=(i+opts.length-1)%opts.length;if(e.key==='Home')n=0;if(e.key==='End')n=opts.length-1;if(n>=0){e.preventDefault();select(opts[n].id);buttons.get(opts[n].id)?.focus();}};buttons.set(t.id,b);nav.append(b);}
 function hash(){const id=location.hash.slice(1);if(id.startsWith('activity-')){select('itinerary',false);requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'start'}));return;}const target=tabs.find(t=>t.id===id||t.panels.some(p=>p.id===id));select(target?.id||'itinerary',false);}
 document.addEventListener('click',e=>{const a=e.target instanceof Element?e.target.closest('a[href^="#"]'):null;if(!a)return;const id=a.getAttribute('href')!.slice(1);const target=tabs.find(t=>t.id===id||t.panels.some(p=>p.id===id));if(target||id.startsWith('activity-')){e.preventDefault();if(id.startsWith('activity-')){select('itinerary',false);const u=new URL(location.href);u.hash=id;history.replaceState(null,'',u);requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'start'}));}else select(target!.id);}},true);
 window.addEventListener('hashchange',hash);
 if(ownerId)onAuthStateChanged(auth,u=>{owner=u?.uid===ownerId;hash();});
 new MutationObserver(()=>{const mode=body.classList.contains('day-mode');if(mode!==dayMode){dayMode=mode;select(mode?'trip-day':active);}}).observe(body,{attributes:true,attributeFilter:['class']});
 hash();
}
