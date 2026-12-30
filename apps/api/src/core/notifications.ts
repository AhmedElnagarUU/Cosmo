import { ACTIONS, type Action } from '@cosmo/shared';
import type { Trx } from './db';
import type { Text } from './errors';

// Notifications inside the app (C-46). Each one gets a delivery row per channel,
// so SMS or WhatsApp can be added later as new channels without changing this code's callers.
export async function notify(
  trx: Trx,
  wholesalerId: string,
  recipientUserIds: string[],
  message: { type: string; title: Text; body?: Text; entityType?: string; entityId?: string },
): Promise<void> {
  const unique = [...new Set(recipientUserIds)];
  if (unique.length === 0) return;
  const rows = await trx
    .insertInto('notifications')
    .values(
      unique.map((recipient) => ({
        wholesaler_id: wholesalerId,
        recipient_user_id: recipient,
        type: message.type,
        title_ar: message.title.ar,
        title_en: message.title.en,
        body_ar: message.body?.ar ?? '',
        body_en: message.body?.en ?? '',
        entity_type: message.entityType ?? null,
        entity_id: message.entityId ?? null,
      })),
    )
    .returning('id')
    .execute();
  await trx
    .insertInto('notification_deliveries')
    .values(
      rows.map((r) => ({
        wholesaler_id: wholesalerId,
        notification_id: r.id,
        channel: 'in_app' as const,
        status: 'sent' as const,
        sent_at: new Date(),
      })),
    )
    .execute();
}

// "Mona Adel: the transfer did not arrive". Every alert about someone's work carries their name (OWN-11).
export async function signed(trx: Trx, userId: string | null, text: Text): Promise<Text> {
  const e = userId ? await trx.selectFrom('employees').select('name').where('user_id', '=', userId).executeTakeFirst() : undefined;
  return e ? { en: `${e.name}: ${text.en}`, ar: `${e.name}: ${text.ar}` } : text;
}

// The owner, unless they did it themselves
export async function theOwner(trx: Trx, except?: string | null): Promise<string[]> {
  const rows = await trx
    .selectFrom('employees as e')
    .innerJoin('users as u', 'u.id', 'e.user_id')
    .where('e.is_owner', '=', true)
    .where('u.is_active', '=', true)
    .select('u.id')
    .execute();
  return rows.map((r) => r.id).filter((id) => id !== except);
}

// Active employees whose box does this work. Work that nobody has a box for is the owner's work (C-22).
export async function peopleWho(trx: Trx, action: Action, except?: string | null): Promise<string[]> {
  const rows = await trx
    .selectFrom('employee_boxes as b')
    .innerJoin('employees as e', 'e.id', 'b.employee_id')
    .innerJoin('users as u', 'u.id', 'e.user_id')
    .where('b.box', 'in', [...ACTIONS[action]])
    .where('u.is_active', '=', true)
    .select('u.id')
    .distinct()
    .execute();
  return rows.length ? rows.map((r) => r.id).filter((id) => id !== except) : theOwner(trx, except);
}
