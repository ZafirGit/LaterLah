import { addDays, getRemainingSchedule, remainingCardAmounts } from '../../shared/calc';
import { formatSGD } from '../../shared/format';
import type { FinancialSnapshot } from '../../shared/types';

function ymdCompact(iso: string): string {
  return iso.replace(/-/g, '');
}

/**
 * Builds a no-API "Add to Google Calendar" template link, scheduled 2 days before the due date.
 */
export function buildGoogleCalendarLink(params: {
  title: string;
  dueDate: string; // YYYY-MM-DD
  details: string;
}): string {
  const reminderDate = addDays(params.dueDate, -2);
  const endDate = addDays(reminderDate, 1);
  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', params.title);
  url.searchParams.set('dates', `${ymdCompact(reminderDate)}/${ymdCompact(endDate)}`);
  url.searchParams.set('details', params.details);
  return url.toString();
}

// --- Optional Google Identity Services (GIS) export for Sheets & Tasks ---
// Only used when VITE_GOOGLE_CLIENT_ID is set.

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: () => void };
        };
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisLoadPromise) {
    gisLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Could not load Google Identity Services script.'));
      document.head.appendChild(script);
    });
  }
  return gisLoadPromise;
}

async function requestGoogleToken(clientId: string, scope: string): Promise<string> {
  await loadGisScript();
  return new Promise((resolve, reject) => {
    const tokenClient = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Google sign-in was cancelled.'));
          return;
        }
        resolve(resp.access_token);
      },
    });
    tokenClient.requestAccessToken();
  });
}

export async function exportToGoogleSheets(
  clientId: string,
  snapshot: FinancialSnapshot
): Promise<string> {
  const token = await requestGoogleToken(
    clientId,
    'https://www.googleapis.com/auth/spreadsheets'
  );

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: `LaterLah Export (${snapshot.today})` },
      sheets: [{ properties: { title: 'Obligations' } }],
    }),
  });
  if (!createRes.ok) throw new Error('Failed to create Google Sheet.');
  const sheet = (await createRes.json()) as { spreadsheetId: string; spreadsheetUrl: string };

  const rows: (string | number)[][] = [
    ['Type', 'Provider/Issuer', 'Name', 'Last4', 'Total/Balance', 'Instalment/Min', 'Paid', 'Due Date', 'Status'],
  ];
  for (const p of snapshot.plans) {
    rows.push([
      'BNPL',
      p.provider,
      p.merchant,
      '',
      p.totalAmount,
      p.instalmentAmount,
      `${p.instalmentsPaid}/${p.instalmentsTotal}`,
      p.nextDueDate,
      p.status,
    ]);
  }
  for (const b of snapshot.bills) {
    rows.push([
      'Credit Card',
      b.issuer,
      b.cardName,
      b.last4,
      b.statementBalance,
      b.minimumPayment,
      b.amountPaid,
      b.dueDate,
      b.status,
    ]);
  }

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values/Obligations!A1:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );
  if (!updateRes.ok) throw new Error('Created sheet, but failed to write rows.');
  return sheet.spreadsheetUrl;
}

export async function createGoogleTasksReminders(
  clientId: string,
  snapshot: FinancialSnapshot
): Promise<number> {
  const token = await requestGoogleToken(clientId, 'https://www.googleapis.com/auth/tasks');
  let created = 0;

  for (const plan of snapshot.plans) {
    if (plan.status !== 'active') continue;
    const nextInst = getRemainingSchedule(plan)[0];
    if (!nextInst) continue;
    const dueIso = `${addDays(nextInst.date, -2)}T00:00:00.000Z`;
    const res = await fetch('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: `LaterLah: ${plan.provider} - ${plan.merchant} (${formatSGD(nextInst.amount)})`,
        notes: `Instalment ${nextInst.instalmentNumber}/${plan.instalmentsTotal} due on ${nextInst.date}.`,
        due: dueIso,
      }),
    });
    if (res.ok) created++;
  }

  for (const bill of snapshot.bills) {
    const rem = remainingCardAmounts(bill);
    if (rem.full <= 0) continue;
    const dueIso = `${addDays(bill.dueDate, -2)}T00:00:00.000Z`;
    const res = await fetch('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: `LaterLah: ${bill.cardName} (****${bill.last4}) — ${formatSGD(rem.full)}`,
        notes: `Due ${bill.dueDate}. Min payment ${formatSGD(rem.minimum)}. Pay in full to avoid interest.`,
        due: dueIso,
      }),
    });
    if (res.ok) created++;
  }

  return created;
}
