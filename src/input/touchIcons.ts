import {TOUCH_WIDGET_ATLAS,TOUCH_WIDGET_CELLS,type TouchWidgetArt} from './touchWidgetArt';
/* The touch buttons' glyphs, for the buttons the iOS and Android port has no widget of its own for (jump, look
 * back, the rudder): a white symbol on a dark round button rather than a word. The rest draw the port's own widget art
 * (touchWidgetArtHtml). Paths on a 24-unit square; most are Material Icons (Apache License 2.0), the rest drawn here. */
const MATERIAL={
 run:'M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z',
 target:'M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3c-.46-4.17-3.77-7.48-7.94-7.94V1h-2v2.06C6.83 3.52 3.52 6.83 3.06 11H1v2h2.06c.46 4.17 3.77 7.48 7.94 7.94V23h2v-2.06c4.17-.46 7.48-3.77 7.94-7.94H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
 car:'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z',
 up:'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z',
 down:'M20 12l-1.41-1.41L13 16.17V4h-2v12.17l-5.58-5.59L4 12l8 8 8-8z',
 horn:'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
 music:'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
 eye:'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
 parking:'M13 3H6v18h4v-6h3c3.31 0 6-2.69 6-6s-2.69-6-6-6zm.2 8H10V7h3.2c1.1 0 2 .9 2 2s-.9 2-2 2z',
 left:'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z',
 right:'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
 zoomIn:'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zm2.5-4h-2v2H9v-2H7V9h2V7h1v2h2v1z',
 camera:'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z',
 zoomOut:'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zM7 9h5v1H7z',
};
const WAVES='M2 18.5c1.7 0 1.7-1.3 3.3-1.3s1.7 1.3 3.4 1.3 1.6-1.3 3.3-1.3 1.7 1.3 3.3 1.3 1.7-1.3 3.4-1.3 1.6 1.3 3.3 1.3v2c-1.7 0-1.6-1.3-3.3-1.3s-1.7 1.3-3.4 1.3-1.6-1.3-3.3-1.3-1.7 1.3-3.3 1.3-1.7-1.3-3.4-1.3S3.7 20.5 2 20.5z';
/** The glyphs by name; jump and crouch are Material's double chevrons, and drawn here: swim and dive (over waves), the rocket. */
const GLYPHS={...MATERIAL,
 jump:'M6 17.59L7.41 19 12 14.42 16.59 19 18 17.59l-6-6zM6 11l1.41 1.41L12 7.83l4.59 4.58L18 11l-6-6z',crouch:'M18 6.41L16.59 5 12 9.58 7.41 5 6 6.41l6 6zM18 13l-1.41-1.41L12 16.17l-4.59-4.58L6 13l6 6z',
 dive:'M12 14l-6-6h4V2h4v6h4z'+WAVES,swim:'M6 12l4.5-4.5-2-2L11 3l4 4-2.5 2.5L15 12zM18.5 8.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'+WAVES,
 bolt:'M11 21h-1l1-7H7.5c-.58 0-.57-.32-.38-.66.19-.34.05-.08.07-.12C8.48 10.94 10.42 7.54 13 3h1l-1 7h3.5c.49 0 .56.33.47.51l-.07.15C12.96 17.55 11 21 11 21z',
 // The floating stick, for help text: its ring and its knob.
 stick:'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20zm0 2.2a7.8 7.8 0 1 1 0 15.6a7.8 7.8 0 1 1 0-15.6zm0 3.8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z',
 // A shop's accept and cancel (the port's STORE_ACCEPT and STORE_CANCEL): Material's check and close.
 check:'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
 close:'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
 // The port's Positive and Negative talk (REPLY_YES and _NO): Material's thumbs.
 thumbUp:'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z',
 thumbDown:'M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z',
 // A lowrider's hydraulics: the car on its rams.
 hydraulics:'M7.5 3h9l2 4h-13zM3 7h18v5H3zM5 13h3v1.5H5zM5 15.5h3V17H5zM16 13h3v1.5h-3zM16 15.5h3V17h-3zM3 18.5h18V21H3z',
 // The drive-by's sides, as the port's leftshoot and shoot widgets draw them: a pistol pointing that way.
 shootLeft:'M21 7H3v4h18zM20 11h-5l1 8h5zM15 11h-4v2a2 2 0 0 0 2 2h2zM7 13l-3 3 3 3z',
 shootRight:'M3 7h18v4H3zM4 11h5l-1 8H3zM9 11h4v2a2 2 0 0 1-2 2H9zM17 13l3 3-3 3z',
 rocket:'M12 2c2.2 2.1 3.3 5 3.3 8.2V15l2.2 3.3h-4.3L12 22l-1.2-3.7H6.5L8.7 15v-4.8C8.7 7 9.8 4.1 12 2zm0 6a1.6 1.6 0 1 0 0 3.2A1.6 1.6 0 0 0 12 8z',
};
export type TouchIcon=keyof typeof GLYPHS;
/** A glyph as the button's SVG, white (currentColor), hidden from screen readers (the button's aria-label names it). */
export const touchIconSvg=(name:TouchIcon)=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPHS[name]}"/></svg>`;
/** A widget's own art from the iOS port's texture database (touchWidgetArt.ts's atlas): the CSS draws the cell. */
export const touchWidgetArtHtml=(art:TouchWidgetArt)=>{
 const cell=TOUCH_WIDGET_CELLS[art];
 return `<span class="widget-art" aria-hidden="true" data-art="${art}" style="--cell-x:${cell%TOUCH_WIDGET_ATLAS.columns};--cell-y:${Math.floor(cell/TOUCH_WIDGET_ATLAS.columns)}"></span>`;
};
/** Moves a widget-art span to another of the atlas's cells (the enter widget's vehicle). */
export function setTouchWidgetArt(span:HTMLElement,art:TouchWidgetArt){
 if(span.dataset.art===art)return;
 const cell=TOUCH_WIDGET_CELLS[art];span.dataset.art=art;
 span.style.setProperty('--cell-x',String(cell%TOUCH_WIDGET_ATLAS.columns));span.style.setProperty('--cell-y',String(Math.floor(cell/TOUCH_WIDGET_ATLAS.columns)));
}
/** Points the CSS at the atlas, under the page's base path: the stylesheet draws every widget-art span from it. */
export function useTouchWidgetAtlas(root:HTMLElement=document.documentElement,base=import.meta.env.BASE_URL){
 root.style.setProperty('--widget-atlas',`url("${base}${TOUCH_WIDGET_ATLAS.path}")`);
 root.style.setProperty('--widget-columns',String(TOUCH_WIDGET_ATLAS.columns));root.style.setProperty('--widget-rows',String(TOUCH_WIDGET_ATLAS.rows));
}
