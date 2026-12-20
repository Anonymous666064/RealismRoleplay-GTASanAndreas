import art from './mobileTitleArt.json';

/** The local Android menu pack has four complete title panels and nine separate portraits. */
export function mobileTitle(menu:HTMLElement, closePage:()=>void) {
  const button=(id:string)=>menu.querySelector<HTMLButtonElement>('#'+id)!;
  const options=button('title-options'), back=button('title-back');
  const base=new URL(import.meta.env.BASE_URL+'play/menu/',location.href);
  const texture=(name:string)=>'url("'+new URL(name+'.png',base).href+'")';
  for(const name of art.sprites)menu.style.setProperty('--'+name,texture(name));
  // Choose once per visit. Navigating back to the title keeps its original artwork.
  menu.style.setProperty('--cover',texture(art.covers[Math.floor(Math.random()*art.covers.length)]));
  let profile=Math.floor(Math.random()*art.portraits.length);
  function show(page:'home'|'game'|'options'){
    if(page!=='home'){
      menu.style.setProperty('--portrait',texture(art.portraits[profile]));
      profile=(profile+1)%art.portraits.length;
    }
    menu.dataset.mobileTitle=page;
    options.hidden=page!=='home';
    back.hidden=page!=='options';
  }
  function leaveOptions(){
    if(menu.dataset.mobileTitle!=='options')return false;
    closePage();
    show('home');
    options.focus({preventScroll:true});
    return true;
  }
  options.onclick=()=>{
    show('options');
    button('controls').focus({preventScroll:true});
  };
  back.onclick=leaveOptions;
  show('home');
  options.hidden=true;
  return {ready(){options.hidden=false;},show,back:leaveOptions,dispose(){
    delete menu.dataset.mobileTitle;
    options.hidden=back.hidden=button('title-resume').hidden=true;
    options.onclick=back.onclick=button('title-resume').onclick=null;
    for(const name of [...art.sprites,'cover','portrait'])menu.style.removeProperty('--'+name);
  }};
}
