export const SIDEBAR_MIN=200;
export const SIDEBAR_MAX=440;
export const SIDEBAR_DEFAULT=256;
export function sidebarMaximum(viewport){return Math.max(SIDEBAR_MIN,Math.min(SIDEBAR_MAX,Number.isFinite(viewport)?viewport-480:SIDEBAR_MAX));}
export function sidebarWidth(value,viewport=1280){const n=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;return Math.round(Math.max(SIDEBAR_MIN,Math.min(sidebarMaximum(viewport),Number.isFinite(n)?n:SIDEBAR_DEFAULT)));}
export function keyboardSidebarWidth(key,width,viewport,shift=false){const step=shift?32:16;if(key==='Home')return SIDEBAR_MIN;if(key==='End')return sidebarMaximum(viewport);if(key==='ArrowLeft')return sidebarWidth(width-step,viewport);if(key==='ArrowRight')return sidebarWidth(width+step,viewport);return null;}
export const sidebarWidthKey=userId=>'loewenass-sidebar-width:'+userId;
