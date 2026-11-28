export const CRM_LOGIN_PATH='/crm/partner';
export const CUSTOMER_LOGIN_PATH='/app/login';
export const CUSTOMER_PREVIEW_PATH='/app/vorschau';
export const CUSTOMER_REGISTRATION_PATH='/app/registrierung';
export const PARTNER_ACTIVATION_PATH='/crm/partner/registrierung';
export const isCrmPath=path=>['/crm',CRM_LOGIN_PATH].includes(path.replace(/\/+$/,''));
export function workspaceDestination(role,path,search=''){
 if(role==='customer')return isCrmPath(path)?CUSTOMER_LOGIN_PATH:null;
 if(!['admin','backoffice','advisor'].includes(role))return null;
 if(isCrmPath(path))return null;
 const query=new URLSearchParams(search);
 if(path.replace(/\/+$/,'')===CUSTOMER_LOGIN_PATH&&query.get('workspace')!=='crm'){const page=query.get('page');return CUSTOMER_PREVIEW_PATH+(['dashboard','budget','budget-plus','freedom','investment','avd','retirement','contracts','goals','messages','appointments','mandates','referrals','masterdata','privacy','welcome'].includes(page)?'?page='+page:'');}
 query.delete('workspace');
 return CRM_LOGIN_PATH+(query.size?'?'+query.toString():'');
}
