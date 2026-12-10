export function mountGroupNavigation(root:HTMLElement){
 const nav=document.createElement('div');nav.className='group-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Quản lý nhóm');root.prepend(nav);
 const items:{button:HTMLButtonElement;panel:HTMLElement}[]=[];
 function show(index:number,focus=false){items.forEach((item,i)=>{item.panel.hidden=i!==index;item.button.setAttribute('aria-selected',String(i===index));item.button.tabIndex=i===index?0:-1;});if(focus)items[index]?.button.focus();}
 return (panel:HTMLElement,label:string)=>{
  const index=items.length;const b=document.createElement('button');b.type='button';b.textContent=label;b.id='group-tab-'+index;b.setAttribute('role','tab');b.setAttribute('aria-controls','group-panel-'+index);panel.id='group-panel-'+index;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',b.id);b.onclick=()=>show(index);b.onkeydown=e=>{let next=-1;if(e.key==='ArrowRight')next=(index+1)%items.length;if(e.key==='ArrowLeft')next=(index+items.length-1)%items.length;if(e.key==='Home')next=0;if(e.key==='End')next=items.length-1;if(next>=0){e.preventDefault();show(next,true);}};nav.append(b);items.push({button:b,panel});panel.hidden=index!==0;b.setAttribute('aria-selected',String(index===0));b.tabIndex=index===0?0:-1;
 };
}
