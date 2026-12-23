import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { CLIENT_CONTACT_RETENTION_MONTHS, CONTACT_MESSAGE_RETENTION_MONTHS, DELETED_EMAIL_HASH_RETENTION_YEARS, DELETED_EMAIL_HASH_UNUSED_RETENTION_MONTHS, EMERGENCY_INFO_RETENTION_DAYS } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { AuditLogService } from "../audit-log/audit-log.service";
import { ScheduledJob } from "../common/scheduled-job";

/**
 * Lavori notturni sugli account (controllo pre-lancio dell'08/11/2026):
 * - chiude gli account con la chiusura fissata da Admin 30 giorni prima
 *   (E4-03, Termini punto 10, Reg. UE 2019/1150 art. 4 c. 2): l'account si
 *   blocca come una sospensione e la persona riceve l'email "Account chiuso";
 * - cancella l'impronta dell'email degli account chiusi da più di
 *   DELETED_EMAIL_HASH_RETENTION_YEARS anni (E4-06, Privacy punto 5), o da
 *   DELETED_EMAIL_HASH_UNUSED_RETENTION_MONTHS mesi se non ha mai avuto
 *   lavori né pagamenti (docs/changelog/2026-12-23-scadenze-chat-foto.md);
 * - toglie indirizzo esatto, telefono e nome di chi apre la porta dai lavori
 *   finiti e dalle richieste ferme da più di CLIENT_CONTACT_RETENTION_MONTHS
 *   mesi, e cancella i messaggi di Contatti dopo
 *   CONTACT_MESSAGE_RETENTION_MONTHS mesi
 *   (docs/changelog/2026-12-09-contatti-bloccati-ovunque.md, Privacy punto 5).
 */
@Injectable()
export class AccountClosuresService {
  private readonly logger = new Logger(AccountClosuresService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly auditLogService: AuditLogService,
  ) {}

  @ScheduledJob("30 5 * * *")
  async nightly(now: Date = new Date()): Promise<{ closed: number; hashesCleared: number; contactsCleared: number }> {
    const closed = await this.closeDue(now);
    const hashesCleared = await this.clearOldEmailHashes(now);
    const contactsCleared = await this.clearOldClientContacts(now);
    if (closed || hashesCleared || contactsCleared) {
      this.logger.log(`Account chiusi: ${closed}; impronte email cancellate: ${hashesCleared}; contatti tolti da lavori, richieste e messaggi vecchi: ${contactsCleared}`);
    }
    return { closed, hashesCleared, contactsCleared };
  }

  async closeDue(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.user.findMany({
      where: { closureScheduledAt: { lte: now }, suspendedAt: null, deletedAt: null },
      select: { id: true, suspensionNote: true, suspensionGround: true },
      take: 200,
    });
    let closed = 0;
    for (const user of due) {
      // Un admin che annulla la chiusura nello stesso momento vince: si chiude solo se è ancora fissata.
      const updated = await this.prisma.user.updateMany({ where: { id: user.id, closureScheduledAt: { lte: now }, suspendedAt: null }, data: { suspendedAt: now } });
      if (updated.count === 0) continue;
      await this.prisma.professionalProfile.updateMany({ where: { userId: user.id, suspendedAt: null }, data: { suspendedAt: now } });
      await this.auditLogService.record({ entityType: "User", entityId: user.id, fieldName: "suspendedAt", newValue: "CLOSED", changedByUserId: null, reason: "Chiusura con preavviso arrivata alla data" });
      await this.notificationsService.notify(user.id, "ACCOUNT_CLOSED", { note: user.suspensionNote, ground: user.suspensionGround });
      closed += 1;
    }
    return closed;
  }

  async clearOldEmailHashes(now: Date = new Date()): Promise<number> {
    const limit = new Date(now);
    limit.setUTCFullYear(limit.getUTCFullYear() - DELETED_EMAIL_HASH_RETENTION_YEARS);
    const result = await this.prisma.user.updateMany({ where: { deletedEmailHash: { not: null }, deletedAt: { lt: limit } }, data: { deletedEmailHash: null } });
    const unusedLimit = new Date(now);
    unusedLimit.setUTCMonth(unusedLimit.getUTCMonth() - DELETED_EMAIL_HASH_UNUSED_RETENTION_MONTHS);
    const unused = await this.prisma.user.updateMany({
      where: {
        deletedEmailHash: { not: null },
        deletedAt: { lt: unusedLimit },
        bookingsAsClient: { none: {} },
        OR: [{ professionalProfile: null }, { professionalProfile: { bookings: { none: {} }, payments: { none: {} }, revenueEntries: { none: {} }, dac7Records: { none: {} } } }],
      },
      data: { deletedEmailHash: null },
    });
    return result.count + unused.count;
  }

  /**
   * Indirizzo esatto, telefono e nome di chi apre la porta tolti dai lavori
   * finiti da più di CLIENT_CONTACT_RETENTION_MONTHS mesi (mai con una
   * segnalazione ancora aperta) e dalle richieste ferme da allora, senza un
   * lavoro più recente. Restano città, CAP, descrizione, date e importi.
   */
  async clearOldClientContacts(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - CLIENT_CONTACT_RETENTION_MONTHS);
    const messagesCutoff = new Date(now);
    messagesCutoff.setUTCMonth(messagesCutoff.getUTCMonth() - CONTACT_MESSAGE_RETENTION_MONTHS);
    const ended = { OR: [{ scheduledEndAt: { lt: cutoff } }, { scheduledEndAt: null, scheduledAt: { lt: cutoff } }] };
    const stillHasData = {
      OR: [{ street: { not: null } }, { houseNumber: { not: null } }, { addressExtra: { not: null } }, { recipientName: { not: null } }, { recipientSurname: { not: null } }, { recipientPhone: { not: null } }],
    };
    const bookings = await this.prisma.booking.updateMany({
      where: {
        AND: [ended, stillHasData],
        OR: [{ issue: null }, { issue: { status: { notIn: ["CHAT", "OPEN"] } } }],
      },
      data: { street: null, houseNumber: null, addressExtra: null, recipientName: null, recipientSurname: null, recipientPhone: null },
    });
    const requests = await this.prisma.guidedRequest.updateMany({
      where: {
        updatedAt: { lt: cutoff },
        OR: [{ address: { not: null } }, { houseNumber: { not: null } }, { addressExtra: { not: null } }, { recipientName: { not: null } }, { recipientSurname: { not: null } }, { recipientPhone: { not: null } }],
        quotes: { none: { booking: { OR: [{ scheduledAt: { gte: cutoff } }, { scheduledEndAt: { gte: cutoff } }, { issue: { status: { in: ["CHAT", "OPEN"] } } }] } } },
      },
      data: { address: null, houseNumber: null, addressExtra: null, recipientName: null, recipientSurname: null, recipientPhone: null },
    });
    // Babysitter e Dogsitter: contatto di emergenza (e veterinario) servono solo per il lavoro, si cancellano
    // EMERGENCY_INFO_RETENTION_DAYS giorni dopo la fine o l'annullamento
    // (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
    const emergencyCutoff = new Date(now.getTime() - EMERGENCY_INFO_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const emergency = await this.prisma.booking.updateMany({
      where: {
        OR: [{ emergencyContactName: { not: null } }, { emergencyContactPhone: { not: null } }, { vetName: { not: null } }, { vetPhone: { not: null } }, { vetConsentAt: { not: null } }],
        AND: [
          {
            OR: [
              { status: "CANCELED", updatedAt: { lt: emergencyCutoff } },
              { scheduledEndAt: { lt: emergencyCutoff } },
              { scheduledEndAt: null, scheduledAt: { lt: emergencyCutoff } },
            ],
          },
        ],
      },
      data: { emergencyContactName: null, emergencyContactPhone: null, vetName: null, vetPhone: null, vetConsentAt: null },
    });
    const messages = await this.prisma.contactMessage.deleteMany({ where: { createdAt: { lt: messagesCutoff } } });
    return bookings.count + requests.count + emergency.count + messages.count;
  }
}
