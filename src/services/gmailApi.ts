export interface GmailLabel {
  id: string;
  name: string;
  type?: string;
  messagesTotal?: number;
  messagesUnread?: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  internalDateMs: number;
  isUnread: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal?: number;
  threadsTotal?: number;
}

export class GmailUnauthorizedError extends Error {
  constructor(message = 'انتهت صلاحية جلسة Google. يرجى إعادة تسجيل الدخول.') {
    super(message);
    this.name = 'GmailUnauthorizedError';
  }
}

function decodeBase64Url(input: string): string {
  if (!input) return '';
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function encodeBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function encodeBase64Url(str: string): string {
  return encodeBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

interface RawGmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    mimeType?: string;
    headers?: Array<{ name?: string; value?: string }>;
    body?: { data?: string };
    parts?: GmailPart[];
  };
}

function getHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => h.name?.toLowerCase() === target);
  return found?.value ?? '';
}

function extractPlainTextFromParts(part?: GmailPart): { text: string; html: string } {
  if (!part) return { text: '', html: '' };
  let text = '';
  let html = '';

  if (part.mimeType === 'text/plain' && part.body?.data) {
    text = decodeBase64Url(part.body.data);
  } else if (part.mimeType === 'text/html' && part.body?.data) {
    html = decodeBase64Url(part.body.data);
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const sub = extractPlainTextFromParts(child);
      if (!text && sub.text) text = sub.text;
      if (!html && sub.html) html = sub.html;
    }
  }

  return { text, html };
}

function stripHtmlTagsToText(html: string): string {
  if (!html) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function toSummary(raw: RawGmailMessage): GmailMessageSummary {
  const headers = raw.payload?.headers;
  const labelIds = raw.labelIds ?? [];
  const internalDateMs = Number(raw.internalDate || 0);
  const rawDate = getHeader(headers, 'Date');
  const formattedDate =
    internalDateMs > 0
      ? new Date(internalDateMs).toLocaleString('ar-EG', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : rawDate;

  return {
    id: raw.id,
    threadId: raw.threadId,
    labelIds,
    snippet: raw.snippet ?? '',
    subject: getHeader(headers, 'Subject') || '(بدون موضوع)',
    from: getHeader(headers, 'From') || 'غير معروف',
    to: getHeader(headers, 'To') || '',
    date: formattedDate,
    internalDateMs,
    isUnread: labelIds.includes('UNREAD'),
  };
}

async function gmailFetch<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new GmailUnauthorizedError();
  }

  if (!res.ok) {
    let detail = `فشل طلب Gmail (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

export async function fetchGmailProfile(accessToken: string): Promise<GmailProfile> {
  return gmailFetch<GmailProfile>(accessToken, '/profile');
}

export async function fetchGmailLabels(accessToken: string): Promise<GmailLabel[]> {
  const data = await gmailFetch<{ labels?: GmailLabel[] }>(accessToken, '/labels');
  return data.labels ?? [];
}

export async function listGmailMessages(
  accessToken: string,
  options?: { q?: string; labelId?: string; maxResults?: number }
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options?.maxResults ?? 15));
  if (options?.q?.trim()) {
    params.set('q', options.q.trim());
  }
  if (options?.labelId && options.labelId !== 'ALL') {
    params.set('labelIds', options.labelId);
  }

  const listData = await gmailFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    accessToken,
    `/messages?${params.toString()}`
  );

  const refs = listData.messages ?? [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map((m) =>
      gmailFetch<RawGmailMessage>(
        accessToken,
        `/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`
      )
    )
  );

  return details.map(toSummary);
}

export async function getGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const raw = await gmailFetch<RawGmailMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}?format=full`
  );
  const summary = toSummary(raw);
  const extracted = extractPlainTextFromParts(raw.payload);
  const bodyText =
    extracted.text.trim() ||
    stripHtmlTagsToText(extracted.html) ||
    raw.snippet ||
    '(لا يوجد محتوى نصي في هذه الرسالة)';

  return {
    ...summary,
    bodyText,
  };
}

export async function sendGmailEmail(
  accessToken: string,
  payload: { to: string; subject: string; body: string; threadId?: string }
): Promise<{ id: string; threadId: string }> {
  const cleanTo = payload.to.replace(/[\r\n]/g, '').trim();
  const cleanSubject = payload.subject.replace(/[\r\n]/g, '').trim();
  const encodedSubject = `=?UTF-8?B?${encodeBase64(cleanSubject)}?=`;
  const encodedBody = encodeBase64(payload.body);

  const mimeLines = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodedBody,
  ];

  const raw = encodeBase64Url(mimeLines.join('\r\n'));

  return gmailFetch<{ id: string; threadId: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({
      raw,
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
    }),
  });
}

export async function createGmailDraft(
  accessToken: string,
  payload: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const cleanTo = payload.to.replace(/[\r\n]/g, '').trim();
  const cleanSubject = payload.subject.replace(/[\r\n]/g, '').trim();
  const encodedSubject = `=?UTF-8?B?${encodeBase64(cleanSubject)}?=`;
  const encodedBody = encodeBase64(payload.body);

  const mimeLines = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodedBody,
  ];

  return gmailFetch<{ id: string }>(accessToken, '/drafts', {
    method: 'POST',
    body: JSON.stringify({
      message: {
        raw: encodeBase64Url(mimeLines.join('\r\n')),
      },
    }),
  });
}

export async function markGmailMessageRead(
  accessToken: string,
  messageId: string,
  markAsRead: boolean
): Promise<void> {
  await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify(
      markAsRead
        ? { removeLabelIds: ['UNREAD'] }
        : { addLabelIds: ['UNREAD'] }
    ),
  });
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<void> {
  await gmailFetch(accessToken, `/messages/${encodeURIComponent(messageId)}/trash`, {
    method: 'POST',
  });
}
