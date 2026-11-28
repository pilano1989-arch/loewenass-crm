export const PARTNER_FORM_IDS=['beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme'];
export const PARTNER_FORM_CHECK='partner_forms';
export function validPartnerDetails(email,number){return typeof email==='string'&&email.length<=120&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email)&&typeof number==='string'&&/^[0-9][0-9 /.-]{1,39}$/.test(number)&&number.trim()===number;}
export function partnerFormFilename(filename,number){return filename.replace(/\.pdf$/i,'_VP-'+number.replace(/[^0-9A-Za-z-]/g,'-')+'.pdf');}
