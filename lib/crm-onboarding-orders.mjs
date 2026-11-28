export const ORDER_FORM_CODE='SO-FO_Materialbestellung';
export const ORDER_STAGES=['kickoff','day1','day2','day3','day4','day5'];
export function onboardingOrderStatus(task){return !task?.contract_requested_on?'Nach Vertragsanforderung verfügbar':task.order_status==='ordered'?'Bestellung übermittelt':task.order_status==='na'?'Begründet nicht erforderlich':'Bestellung noch offen';}
