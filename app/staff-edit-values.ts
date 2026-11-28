export type StaffEditValues={email:string;full_name:string|null;mobile:string|null;role:'admin'|'backoffice'|'advisor';is_active:boolean;is_customer_advisor:boolean};
// Select explicit fields: list rows also contain created_at, which is not an
// editable field and must never enter the strict backend command.
export function staffEditSnapshot(member:StaffEditValues):StaffEditValues {
 return {email:member.email,full_name:member.full_name,mobile:member.mobile,role:member.role,is_active:member.is_active,is_customer_advisor:member.is_customer_advisor};
}
export function staffEditChanges(draft:StaffEditValues):StaffEditValues {
 return {...staffEditSnapshot(draft),email:draft.email.trim().toLowerCase(),full_name:draft.full_name?.trim()||'',mobile:draft.mobile?.trim()||null,is_customer_advisor:draft.role==='advisor'||draft.is_customer_advisor};
}
