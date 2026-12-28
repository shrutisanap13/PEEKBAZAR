import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export function createNotification(
  db: DatabaseSync,
  params: {
    userId: string | null | undefined;
    title: string;
    message: string;
    targetScreen?: string;
    entityId?: string;
  }
): void {
  if (!params.userId) return;
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, target_screen, entity_id, read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    `not-${crypto.randomUUID()}`,
    params.userId,
    params.title.slice(0, 120),
    params.message.slice(0, 400),
    params.targetScreen || '',
    params.entityId || '',
    new Date().toISOString()
  );
}

export function maskVpa(vpa: string): string {
  const clean = vpa.trim();
  const at = clean.indexOf('@');
  if (at <= 1) return clean ? '****' : '';
  const local = clean.slice(0, at);
  const handle = clean.slice(at);
  const visible = local.length > 3 ? local.slice(-3) : local.slice(-1);
  return `***${visible}${handle}`;
}
