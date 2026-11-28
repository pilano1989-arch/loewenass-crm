import {parseQmEntry} from '../app/crm-quality-model.mjs';

export async function loadQualityChecks(client,offset=0){
 const {data,error}=await client.rpc('la_get_quality_checks_v90',{p_limit:100,p_offset:offset});
 if(error)throw Error('Das QM-Prüfregister konnte nicht geladen werden. Bitte erneut versuchen.');
 const rows=Array.isArray(data)?data:[];
 return {entries:rows.map(parseQmEntry).filter(Boolean),loaded:offset+rows.length,total:Number(rows[0]?.total_count??offset+rows.length)};
}

export async function saveQualityCheck(client,record){
 const {data,error}=await client.rpc('la_add_quality_check_v90',{p_record:record});
 if(error||typeof data!=='string')throw Error('Die Speicherung konnte nicht bestätigt werden. Derselbe Prüfvermerk kann erneut gespeichert werden, ohne einen doppelten Nachweis anzulegen.');
 return data;
}
