import {requireAsset} from '../assets/binary';
import {emptyPadState,type ScmPadState} from './ScmPads';
/* CMenuSystem, pinned gta-reversed `MenuSystem.cpp` (all reversed but FillGridWithCarColours): the script's two
 * on-screen menus (shops, the barber, the wardrobe, the gym machines). A menu holds up to four columns of twelve
 * rows of GXT keys, which rows can be chosen, which are already bought, and the row the pad has highlighted and
 * the one it accepted. The host draws them; Process moves the highlight from the pad. Positions and widths are in
 * the 640 x 448 screen the script's numbers are written for. */
export const MENU_COL_COUNT=4,MENU_ROW_COUNT=12,MENU_COUNT=2,MENU_UNDEFINED=-99;
export const MENU_TYPE_DEFAULT=0,MENU_TYPE_GRID=1;
/** eFontAlignment: centre, left, right; the header's own alignment starts undefined and follows the column's. */
export const ALIGN_CENTER=0,ALIGN_LEFT=1,ALIGN_RIGHT=2,ALIGN_UNDEFINED=-1;
const INTERACTIVE_DEFAULT=0,INTERACTIVE_DPAD=1;
export interface ScmMenu {
 type:number;title:string;
 /** m_aaacRowTitles, m_aanNumberInRowTitle and m_aadw2ndNumberInRowTitle, by column then row. */
 rowTitles:string[][];numbers:number[][];secondNumbers:number[][];
 headers:string[];selectable:boolean[];bought:boolean[];alignment:number[];headerAlignment:number[];
 numRows:number;numColumns:number;
 /** m_abColumnInteractive: [0] whether the pad drives the menu, [1] whether the d-pad does too. */
 interactive:[boolean,boolean];
 widths:number[];x:number;y:number;background:boolean;
 selectedRow:number;acceptedRow:number;
 /** m_anUsedCarColors, a grid menu's carcols indices. */
 carColours:number[];
}
/** AudioEngine.ReportFrontendAudioEvent for the three menu sounds. */
export type ScmMenuSound='back'|'select'|'highlight';
const rows=<T,>(value:()=>T)=>Array.from({length:MENU_ROW_COUNT},value);
const grid=<T,>(value:()=>T)=>Array.from({length:MENU_COL_COUNT},()=>rows(value));

export class ScmMenus {
 readonly menus:(ScmMenu|undefined)[]=[undefined,undefined];
 readonly inUse=[false,false];
 currentMenuInUse=0;numInUse=0;
 /** The frontend sounds, as the host plays them. */
 onSound?:(sound:ScmMenuSound)=>void;
 /** FillGridWithCarColours: the carcols indices a grid menu offers, which the host gives. */
 carColours?:()=>readonly number[];
 /** A held gameplay action is not a new menu press. Keep the previous
  * frame even while every menu is closed or covered by a big message. */
 private readonly oldPad=emptyPadState();
 private menu(id:number){const menu=this.menus[id];requireAsset(menu&&this.inUse[id],`No script menu ${id}.`);return menu!;}
 /** Initialise: every menu switched off. */
 initialise(){for(let i=0;i<MENU_COUNT;i++)if(this.inUse[i])this.switchOff(i);this.currentMenuInUse=0;}
 /** CreateNewMenu (0x582300). The id is the number of menus in use, as the source takes it. */
 create(type:number,title:string|undefined,x:number,y:number,width:number,columns:number,interactive:boolean,background:boolean,alignment:number){
  requireAsset(this.numInUse<MENU_COUNT,'Both script menus are in use.');
  const id=this.numInUse;requireAsset(!this.inUse[id],'The script menu slot is already in use.');
  requireAsset([x,y,width].every(Number.isFinite),'Invalid script menu geometry.');
  const menu:ScmMenu={type,title:'',rowTitles:grid(()=>''),numbers:grid(()=>-1),secondNumbers:grid(()=>-1),headers:['','','',''],
   selectable:rows(()=>false),bought:rows(()=>false),alignment:[0,0,0,0],headerAlignment:[ALIGN_UNDEFINED,ALIGN_UNDEFINED,ALIGN_UNDEFINED,ALIGN_UNDEFINED],
   numRows:0,numColumns:0,interactive:[interactive,true],widths:[width,0,0,0],x,y,background,selectedRow:0,acceptedRow:MENU_UNDEFINED,carColours:[]};
  this.menus[id]=menu;this.inUse[id]=true;
  if(type===MENU_TYPE_DEFAULT){
   menu.numColumns=Math.min(columns&0xff,MENU_COL_COUNT);
   menu.title=title??'';
   this.activateItems(id,rows(()=>true));
   for(let i=0;i<MENU_COL_COUNT;i++){menu.widths[i]=width;menu.alignment[i]=alignment;}
  }else{
   menu.numColumns=Math.min(columns&0xff,8);menu.numRows=menu.numColumns*menu.numColumns;
   // A paint grid has up to 64 choices, independent of the 12 text rows.
   menu.selectable=Array<boolean>(menu.numRows).fill(true);
   const colours=this.carColours?.()??[];menu.carColours=Array.from({length:64},(_,i)=>colours[i]??0);
  }
  this.numInUse++;
  return id;
 }
 /** ActivateItems (0x581990): which of the twelve rows can be chosen, then the highlight moves off one that cannot
  * (the source walks it twice, once for each menu slot, on the same menu). */
 activateItems(id:number,selectable:readonly boolean[]){
  const menu=this.menu(id);
  for(let row=0;row<MENU_ROW_COUNT;row++)menu.selectable[row]=!!selectable[row];
  for(let i=0;i<MENU_COUNT;i++){this.skipDown(menu);if(menu.selectedRow>=menu.numRows)menu.selectedRow=0;}
 }
 /** ActivateOneItem (0x581B30). */
 activateOneItem(id:number,row:number,enable:boolean){
  const menu=this.menu(id);menu.selectable[row]=enable;
  this.skipDown(menu);
  if(menu.selectedRow>=menu.numRows){menu.selectedRow=0;this.skipDown(menu);}
  if(menu.selectedRow>=menu.numRows)menu.selectedRow=0;
 }
 /** HighlightOneItem (0x581C10): a row marked bought (or not), and choosable. */
 highlightOneItem(id:number,row:number,bought:boolean){const menu=this.menu(id);menu.bought[row]=bought;menu.selectable[row]=true;}
 /** Replace the header and rows of one column. CARMOD sets the numbered
  * paintjob cell before creating the separate cost column. */
 insertMenu(id:number,column:number,header:string|undefined,titles:readonly (string|undefined)[]){
  requireAsset(Number.isInteger(column)&&column>=0&&column<MENU_COL_COUNT,'Invalid script menu column.');
  const menu=this.menu(id);menu.headers[column]=header??'';
  for(let row=0;row<MENU_ROW_COUNT;row++)menu.rowTitles[column][row]=titles[row]??'';
  menu.numbers[column].fill(-1);menu.secondNumbers[column].fill(-1);
  if(column===0)this.calcNonEmptyRows(menu);
 }
 /** InsertOneMenuItemWithNumber (0x581D70). */
 insertOneMenuItemWithNumber(id:number,column:number,row:number,text:string|undefined,first:number,second:number){
  requireAsset(Number.isInteger(column)&&column>=0&&column<MENU_COL_COUNT&&Number.isInteger(row)&&row>=0&&row<MENU_ROW_COUNT,'Invalid script menu cell.');
  const menu=this.menu(id);menu.rowTitles[column][row]=text??'';menu.numbers[column][row]=first;menu.secondNumbers[column][row]=second;
  this.calcNonEmptyRows(menu);
 }
 setActiveMenuItem(id:number,row:number){this.menu(id).selectedRow=row;}
 setColumnOrientation(id:number,column:number,orientation:number){requireAsset(column>=0&&column<MENU_COL_COUNT,'Invalid script menu column.');this.menu(id).alignment[column]=orientation;}
 setHeaderOrientation(id:number,column:number,orientation:number){requireAsset(column>=0&&column<MENU_COL_COUNT,'Invalid script menu column.');this.menu(id).headerAlignment[column]=orientation;}
 setColumnWidth(id:number,column:number,width:number){requireAsset(column>=0&&column<MENU_COL_COUNT,'Invalid script menu column.');this.menu(id).widths[column]=width&0xffff;}
 getCarColourFromGrid(id:number,index:number){return this.menu(id).carColours[index]??0;}
 /** CheckForAccept and CheckForSelected: MENU_UNDEFINED for a menu not in use. */
 checkForAccept(id:number){return this.inUse[id]?this.menus[id]!.acceptedRow:MENU_UNDEFINED;}
 checkForSelected(id:number){return this.inUse[id]?this.menus[id]!.selectedRow:MENU_UNDEFINED;}
 /** SwitchOffMenu (0x580750): the menu goes, and the current one is the first still in use. */
 switchOff(id:number){
  if(!this.inUse[id])return;
  this.menus[id]=undefined;this.inUse[id]=false;this.numInUse--;this.currentMenuInUse=0;
  for(let i=0;i<MENU_COUNT;i++)if(this.inUse[i]){this.currentMenuInUse=i;break;}
 }
 /** Process (0x582630). Only the current visible interactive menu consumes edges. */
 process(pad:ScmPadState,paused=false,covered=false){
  const old=this.oldPad,current=this.currentMenuInUse,menu=this.menus[current];
  if(!covered&&menu?.interactive[INTERACTIVE_DEFAULT]){
   const pressed=(button:keyof ScmPadState)=>pad[button]!==0&&old[button]===0;
   // CPad::GetAnaloguePad*: past 15 one way from within 5 of rest.
   const input={
    cross:pressed('cross'),triangle:pressed('triangle'),dpadUp:pressed('dpadUp'),dpadDown:pressed('dpadDown'),
    dpadLeft:pressed('dpadLeft'),dpadRight:pressed('dpadRight'),
    up:pad.leftStickY< -15&&old.leftStickY>=-5,down:pad.leftStickY>15&&old.leftStickY<=5,
    left:pad.leftStickX< -15&&old.leftStickX>=-5,right:pad.leftStickX>15&&old.leftStickX<=5,
   };
   if(menu.type===MENU_TYPE_GRID)this.inputGrid(current,input);else this.inputStandard(current,input,paused);
  }
  old.cross=pad.cross;old.triangle=pad.triangle;
  old.dpadUp=pad.dpadUp;old.dpadDown=pad.dpadDown;old.dpadLeft=pad.dpadLeft;old.dpadRight=pad.dpadRight;
  old.leftStickX=pad.leftStickX;old.leftStickY=pad.leftStickY;
 }
 /** InputStandardMenu (0x580800). */
 private inputStandard(id:number,input:{cross:boolean;triangle:boolean;dpadUp:boolean;dpadDown:boolean;up:boolean;down:boolean},paused:boolean){
  const menu=this.menus[id]!;
  if(this.currentMenuInUse<0)this.currentMenuInUse=1;
  while(!this.inUse[this.currentMenuInUse]&&this.currentMenuInUse>0)this.currentMenuInUse--;
  if(this.currentMenuInUse>=2)this.currentMenuInUse=0;
  while(!this.inUse[this.currentMenuInUse]&&this.currentMenuInUse<2)this.currentMenuInUse++;
  if(input.triangle&&!paused)this.onSound?.('back');
  if(input.cross){
   if(!paused)this.onSound?.('select');
   if(menu.selectable[menu.selectedRow])menu.acceptedRow=menu.selectedRow;
  }
  if(menu.acceptedRow!==menu.selectedRow)menu.acceptedRow=MENU_UNDEFINED;
  if(menu.numRows<=1)return;
  const dpad=menu.interactive[INTERACTIVE_DPAD];
  if(input.up||dpad&&input.dpadUp){this.onSound?.('highlight');this.skipUp(menu);}
  if(input.down||dpad&&input.dpadDown){this.onSound?.('highlight');menu.selectedRow++;this.skipDown(menu);}
  if(menu.selectedRow<0){menu.selectedRow=menu.numRows;this.skipUp(menu);}
  if(menu.selectedRow>=menu.numRows){menu.selectedRow=0;this.skipDown(menu);}
 }
 /** InputGridMenu (0x580BD0). */
 private inputGrid(id:number,input:{cross:boolean;dpadUp:boolean;dpadDown:boolean;dpadLeft:boolean;dpadRight:boolean;up:boolean;down:boolean;left:boolean;right:boolean}){
  const menu=this.menus[id]!,dpad=menu.interactive[INTERACTIVE_DPAD];
  if(input.cross&&menu.selectable[menu.selectedRow])menu.acceptedRow=menu.selectedRow;
  if(menu.acceptedRow!==menu.selectedRow)menu.acceptedRow=MENU_UNDEFINED;
  if((input.up||dpad&&input.dpadUp)&&menu.selectedRow>=menu.numColumns)menu.selectedRow-=menu.numColumns;
  if((input.down||dpad&&input.dpadDown)&&menu.selectedRow<menu.numRows-menu.numColumns)menu.selectedRow+=menu.numColumns;
  if((input.left||dpad&&input.dpadLeft)&&menu.selectedRow>0)menu.selectedRow--;
  if((input.right||dpad&&input.dpadRight)&&menu.selectedRow<menu.numRows-1)menu.selectedRow++;
 }
 /** The source's walk up: at least one step, on while the row cannot be chosen or is blank, down to -1. */
 private skipUp(menu:ScmMenu){
  do menu.selectedRow--;while((!menu.selectable[menu.selectedRow]||!menu.rowTitles[0][menu.selectedRow])&&menu.selectedRow>=0);
 }
 /** The source's walk down from where the highlight is: on past rows that cannot be chosen or are blank, up to
  * the row count. */
 private skipDown(menu:ScmMenu){
  for(;;){
   if(menu.selectable[menu.selectedRow]&&menu.rowTitles[0][menu.selectedRow])break;
   if(menu.selectedRow>=menu.numRows)break;
   menu.selectedRow++;
  }
 }
 /** CalcNonEmptyRows: the rows with a key in the first column. */
 private calcNonEmptyRows(menu:ScmMenu){menu.numRows=menu.rowTitles[0].filter(Boolean).length;}
}
