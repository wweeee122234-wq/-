export interface ContactItem {
  resourceName: string;
  etag?: string;
  displayName: string;
  givenName?: string;
  familyName?: string;
  emails: string[];
  phones: string[];
  organization?: string;
  jobTitle?: string;
  addresses: string[];
  photoUrl?: string;
}

export interface MyGoogleProfile {
  displayName: string;
  emails: string[];
  phones: string[];
  addresses: string[];
  organizations: string[];
  birthday?: string;
  gender?: string;
  photoUrl?: string;
}

export interface ContactMutationInput {
  givenName: string;
  familyName?: string;
  email?: string;
  phone?: string;
  organization?: string;
  jobTitle?: string;
}

export class ContactsUnauthorizedError extends Error {
  constructor(message = 'انتهت صلاحية جلسة Google أو لم تُمنح صلاحية جهات الاتصال. يرجى إعادة تسجيل الدخول.') {
    super(message);
    this.name = 'ContactsUnauthorizedError';
  }
}

const PEOPLE_API_BASE = 'https://people.googleapis.com/v1';

interface RawPerson {
  resourceName?: string;
  etag?: string;
  names?: Array<{
    displayName?: string;
    givenName?: string;
    familyName?: string;
  }>;
  emailAddresses?: Array<{ value?: string }>;
  phoneNumbers?: Array<{ value?: string; canonicalForm?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
  addresses?: Array<{ formattedValue?: string }>;
  photos?: Array<{ url?: string; default?: boolean }>;
  birthdays?: Array<{ date?: { year?: number; month?: number; day?: number } }>;
  genders?: Array<{ value?: string; formattedValue?: string }>;
}

function parseApiError(status: number, bodyText: string): Error {
  if (status === 401) {
    return new ContactsUnauthorizedError();
  }
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string } };
    const msg = parsed.error?.message;
    if (status === 403) {
      return new Error(
        msg
          ? `صلاحيات جهات الاتصال غير متوفرة: ${msg}`
          : 'لا توجد صلاحية للوصول إلى جهات اتصال Google. يرجى تسجيل الدخول مجدداً ومنح الصلاحيات.'
      );
    }
    return new Error(msg || `تعذر إتمام الطلب (${status}).`);
  } catch {
    return new Error(`تعذر إتمام الطلب (${status}).`);
  }
}

function mapRawPerson(p: RawPerson): ContactItem {
  const primaryName = p.names?.[0];
  const emails = (p.emailAddresses ?? [])
    .map((e) => e.value?.trim() ?? '')
    .filter(Boolean);
  const phones = (p.phoneNumbers ?? [])
    .map((ph) => ph.value?.trim() || ph.canonicalForm?.trim() || '')
    .filter(Boolean);
  const org = p.organizations?.[0];
  const addresses = (p.addresses ?? [])
    .map((a) => a.formattedValue?.trim() ?? '')
    .filter(Boolean);
  const photo = p.photos?.find((ph) => !ph.default)?.url || p.photos?.[0]?.url;

  return {
    resourceName: p.resourceName ?? '',
    etag: p.etag,
    displayName:
      primaryName?.displayName?.trim() ||
      [primaryName?.givenName, primaryName?.familyName].filter(Boolean).join(' ').trim() ||
      emails[0] ||
      phones[0] ||
      'بدون اسم',
    givenName: primaryName?.givenName?.trim() ?? '',
    familyName: primaryName?.familyName?.trim() ?? '',
    emails,
    phones,
    organization: org?.name?.trim() || undefined,
    jobTitle: org?.title?.trim() || undefined,
    addresses,
    photoUrl: photo,
  };
}

export async function listGoogleContacts(
  accessToken: string,
  pageSize = 100
): Promise<ContactItem[]> {
  const params = new URLSearchParams({
    personFields: 'names,emailAddresses,phoneNumbers,organizations,addresses,photos',
    pageSize: String(pageSize),
    sortOrder: 'FIRST_NAME_ASCENDING',
  });
  const res = await fetch(`${PEOPLE_API_BASE}/people/me/connections?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw parseApiError(res.status, await res.text());
  }
  const data = (await res.json()) as { connections?: RawPerson[] };
  return (data.connections ?? [])
    .filter((p) => Boolean(p.resourceName))
    .map(mapRawPerson);
}

export async function listOtherGoogleContacts(
  accessToken: string,
  pageSize = 50
): Promise<ContactItem[]> {
  const params = new URLSearchParams({
    readMask: 'names,emailAddresses,phoneNumbers',
    pageSize: String(pageSize),
  });
  const res = await fetch(`${PEOPLE_API_BASE}/otherContacts?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw parseApiError(res.status, await res.text());
  }
  const data = (await res.json()) as { otherContacts?: RawPerson[] };
  return (data.otherContacts ?? [])
    .filter((p) => Boolean(p.resourceName))
    .map(mapRawPerson);
}

export async function searchGoogleDirectory(
  accessToken: string,
  query: string
): Promise<{ items: ContactItem[]; note?: string }> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return { items: [] };
  }
  const params = new URLSearchParams({
    query: cleanQuery,
    readMask: 'names,emailAddresses,phoneNumbers,organizations',
    sources: 'DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE',
    pageSize: '25',
  });
  const res = await fetch(`${PEOPLE_API_BASE}/people:searchDirectoryPeople?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new ContactsUnauthorizedError();
  }
  if (res.status === 403 || res.status === 404) {
    return {
      items: [],
      note: 'دليل المؤسسة متاح فقط لحسابات Google Workspace التنظيمية.',
    };
  }
  if (!res.ok) {
    throw parseApiError(res.status, await res.text());
  }
  const data = (await res.json()) as { people?: RawPerson[] };
  return {
    items: (data.people ?? []).filter((p) => Boolean(p.resourceName)).map(mapRawPerson),
  };
}

export async function fetchMyGoogleProfile(
  accessToken: string
): Promise<MyGoogleProfile> {
  const params = new URLSearchParams({
    personFields: 'names,emailAddresses,phoneNumbers,addresses,birthdays,genders,organizations,photos',
  });
  const res = await fetch(`${PEOPLE_API_BASE}/people/me?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw parseApiError(res.status, await res.text());
  }
  const p = (await res.json()) as RawPerson;
  const bdayDate = p.birthdays?.find((b) => b.date)?.date;
  const birthday = bdayDate
    ? [bdayDate.year, bdayDate.month, bdayDate.day]
        .filter((n) => typeof n === 'number')
        .join('-')
    : undefined;

  return {
    displayName: p.names?.[0]?.displayName?.trim() || 'حساب Google',
    emails: (p.emailAddresses ?? []).map((e) => e.value?.trim() ?? '').filter(Boolean),
    phones: (p.phoneNumbers ?? [])
      .map((ph) => ph.value?.trim() || ph.canonicalForm?.trim() || '')
      .filter(Boolean),
    addresses: (p.addresses ?? []).map((a) => a.formattedValue?.trim() ?? '').filter(Boolean),
    organizations: (p.organizations ?? [])
      .map((o) => [o.title, o.name].filter(Boolean).join(' — ').trim())
      .filter(Boolean),
    birthday,
    gender: p.genders?.[0]?.formattedValue || p.genders?.[0]?.value,
    photoUrl: p.photos?.[0]?.url,
  };
}

function buildPersonBody(input: ContactMutationInput): Record<string, unknown> {
  const body: Record<string, unknown> = {
    names: [
      {
        givenName: input.givenName.trim(),
        ...(input.familyName?.trim() ? { familyName: input.familyName.trim() } : {}),
      },
    ],
  };
  if (input.email?.trim()) {
    body.emailAddresses = [{ value: input.email.trim() }];
  }
  if (input.phone?.trim()) {
    body.phoneNumbers = [{ value: input.phone.trim() }];
  }
  if (input.organization?.trim() || input.jobTitle?.trim()) {
    body.organizations = [
      {
        ...(input.organization?.trim() ? { name: input.organization.trim() } : {}),
        ...(input.jobTitle?.trim() ? { title: input.jobTitle.trim() } : {}),
      },
    ];
  }
  return body;
}

export async function createGoogleContact(
  accessToken: string,
  input: ContactMutationInput
): Promise<ContactItem> {
  const res = await fetch(
    `${PEOPLE_API_BASE}/people:createContact?personFields=names,emailAddresses,phoneNumbers,organizations,addresses,photos`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildPersonBody(input)),
    }
  );
  if (!res.ok) {
    throw parseApiError(res.status, await res.text());
  }
  return mapRawPerson((await res.json()) as RawPerson);
}

export async function updateGoogleContact(
  accessToken: string,
  resourceName: string,
  etag: string | undefined,
  input: ContactMutationInput
): Promise<ContactItem> {
  const updateFields = ['names', 'emailAddresses', 'phoneNumbers', 'organizations'].join(',');
  const payload = {
    ...buildPersonBody(input),
    ...(etag ? { etag } : {}),
  };
  const res = await fetch(
    `${PEOPLE_API_BASE}/${resourceName}:updateContact?updatePersonFields=${encodeURIComponent(updateFields)}&personFields=names,emailAddresses,phoneNumbers,organizations,addresses,photos`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    throw parseApiError(res.status, await res.text());
  }
  return mapRawPerson((await res.json()) as RawPerson);
}

export async function deleteGoogleContact(
  accessToken: string,
  resourceName: string
): Promise<void> {
  const res = await fetch(`${PEOPLE_API_BASE}/${resourceName}:deleteContact`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw parseApiError(res.status, await res.text());
  }
}
