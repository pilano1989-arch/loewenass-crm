export const ADDRESS_PROOF_BUCKET='loewenass-address-proofs';
export const berlinToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
export const addressText=a=>[[a?.street,a?.house_number].filter(Boolean).join(' '),[a?.postal_code,a?.city].filter(Boolean).join(' ')].filter(Boolean).join('\n')||'Keine Anschrift';
export const changeLabel=kind=>kind==='bank'?'Bankverbindung':'Anschrift';
export const changeText=(kind,data)=>kind==='bank'?[data?.bank_name,(data?.iban||'').replace(/(.{4})(?=.)/g,'$1 '),data?.bic?'BIC '+data.bic:''].filter(Boolean).join('\n')||'Keine Bankverbindung':addressText(data);
export const changeConfirmation=kind=>kind==='bank'?'Bankänderung im Kundenauftrag bei allen betroffenen Gesellschaften durchgeführt':'Alle betroffenen Gesellschaften per E-Mail informiert';
export async function addressProofFile(file){
 if(!file||file.size<1||file.size>10485760||file.name.length>180||/[\x00-\x1f/\\]/.test(file.name))throw Error('PDF, PNG, JPG oder EML bis 10 MB auswählen.');
 const ext=file.name.split('.').pop().toLowerCase(),bytes=new Uint8Array(await file.slice(0,8192).arrayBuffer()),text=new TextDecoder().decode(bytes);
 if(ext==='pdf'&&text.startsWith('%PDF-'))return 'application/pdf';
 if(ext==='png'&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))return 'image/png';
 if(['jpg','jpeg'].includes(ext)&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(ext==='eml'&&/^(?:From|To|Date|Subject|Received|MIME-Version|Return-Path):/im.test(text)&&/\r?\n\r?\n/.test(text))return 'message/rfc822';
 throw Error('Der Dateiinhalt passt nicht zu PDF, PNG, JPG oder EML.');
}
