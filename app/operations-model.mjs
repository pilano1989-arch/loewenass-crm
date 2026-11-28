// Internal roles are routed to /crm; customers use the customer app.
// Unknown actors are kept separate rather than assigned a guessed origin.
export function eventWorkspace(entry) {
  if (entry.actor_role === 'customer') return { key: 'customer', label: 'Kunden-App' };
  if (['admin', 'backoffice', 'advisor'].includes(entry.actor_role)) return { key: 'crm', label: 'CRM' };
  return { key: 'system', label: 'System / nicht zugeordnet' };
}
