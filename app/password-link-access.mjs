const STAFF_ROLES=new Set(['admin','backoffice','advisor']);

// A stored session or editable Auth metadata never proves an invitation.
export async function currentPasswordLinkUser(client,userId,{partner=false}={}){
 if(!userId)return null;
 const auth=await client.auth.getUser();
 if(auth.error||auth.data?.user?.id!==userId)return null;
 if(partner){
  const profile=await client.from('profiles').select('id,role,is_active').eq('id',userId).single();
  if(profile.error||profile.data?.id!==userId||!profile.data.is_active||!STAFF_ROLES.has(profile.data.role))return null;
 }
 return userId;
}

export async function verifiedPasswordLinkUser(client,result,options={}){
 if(!result?.linkPresent||result.error||!result.session?.user?.id)return null;
 return currentPasswordLinkUser(client,result.session.user.id,options);
}
