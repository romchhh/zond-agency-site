import { randomUUID } from "node:crypto";
import { isPhoneContact, telegramHandle } from "@/lib/input-masks";

export const CRM_INTAKE_SOURCE_SITE = "Сайт";

export type CrmIntakePayload = {
  source: string;
  event_id: string;
  client: string;
  name: string;
  contact?: string;
  thread_id?: string;
  body?: string;
  at?: string;
};

export type CrmIntakeResult =
  | { ok: true; status: 200 | 201; dealId?: string; data?: unknown }
  | { ok: false; status: number; error: string; data?: unknown };

function dealIdFromData(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const id = (data as { id?: unknown }).id;
  return typeof id === "string" && id.trim() ? id.trim() : undefined;
}

function intakeUrl(check = false): string {
  const base =
    process.env.ZOND_CRM_INTAKE_URL?.trim() ||
    "https://crm.zond.agency/api/intake";
  if (!check) return base;
  const url = new URL(base);
  url.searchParams.set("check", "1");
  return url.toString();
}

export function getCrmIntakeKey(): string {
  return (
    process.env.ZOND_CRM_INTAKE_KEY?.trim() ||
    process.env.ZOND_INGEST_KEY?.trim() ||
    ""
  );
}

export function isCrmIntakeConfigured(): boolean {
  return getCrmIntakeKey().length >= 32;
}

export function buildSiteLeadThreadId(input: {
  email?: string;
  contact: string;
}): string | undefined {
  const email = input.email?.trim();
  if (email) return `email:${email.toLowerCase()}`;
  const contact = input.contact.trim();
  if (!contact) return undefined;
  if (isPhoneContact(contact)) {
    const digits = contact.replace(/\D/g, "");
    return digits ? `phone:+${digits}` : undefined;
  }
  const handle = telegramHandle(contact);
  return handle ? `telegram:@${handle}` : undefined;
}

function cleanField(value: string | undefined): string | undefined {
  const text = value?.trim();
  if (!text || text === "-") return undefined;
  return text;
}

export function buildSiteLeadBody(input: {
  name?: string;
  contact?: string;
  interest?: string;
  email?: string;
  locale?: string;
  page_url?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
}): string {
  const lines: string[] = [];
  const name = cleanField(input.name);
  const contact = cleanField(input.contact);
  const interest = cleanField(input.interest);
  const email = cleanField(input.email);
  const locale = cleanField(input.locale);
  const pageUrl = cleanField(input.page_url);
  const utmSource = cleanField(input.utm_source);
  const utmMedium = cleanField(input.utm_medium);
  const utmCampaign = cleanField(input.utm_campaign);
  const utmTerm = cleanField(input.utm_term);
  const utmContent = cleanField(input.utm_content);
  const gclid = cleanField(input.gclid);

  if (interest) lines.push(interest);
  if (name) lines.push(`Ім'я: ${name}`);
  if (contact) {
    const kind = isPhoneContact(contact) ? "телефон" : "Telegram";
    lines.push(`Контакт (${kind}): ${contact}`);
  }
  if (email) lines.push(`Email: ${email}`);
  if (locale) lines.push(`Мова: ${locale}`);
  if (pageUrl) lines.push(`Сторінка: ${pageUrl}`);
  if (utmSource) lines.push(`utm_source: ${utmSource}`);
  if (utmMedium) lines.push(`utm_medium: ${utmMedium}`);
  if (utmCampaign) lines.push(`utm_campaign: ${utmCampaign}`);
  if (utmTerm) lines.push(`utm_term: ${utmTerm}`);
  if (utmContent) lines.push(`utm_content: ${utmContent}`);
  if (gclid) lines.push(`gclid: ${gclid}`);
  return lines.join("\n");
}

async function postIntake(
  payload: CrmIntakePayload,
  options?: { check?: boolean },
): Promise<CrmIntakeResult> {
  const key = getCrmIntakeKey();
  if (!key) {
    return { ok: false, status: 0, error: "missing_key" };
  }

  let response: Response;
  try {
    response = await fetch(intakeUrl(Boolean(options?.check)), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : "network_error",
    };
  }

  let data: unknown;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = text;
    }
  }

  if (response.status === 200 || response.status === 201) {
    return {
      ok: true,
      status: response.status as 200 | 201,
      dealId: dealIdFromData(data),
      data,
    };
  }

  return {
    ok: false,
    status: response.status,
    error:
      typeof data === "object" &&
      data &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `http_${response.status}`,
    data,
  };
}

/** Validate the channel key without creating a deal. */
export async function checkCrmIntake(source = CRM_INTAKE_SOURCE_SITE): Promise<CrmIntakeResult> {
  return postIntake(
    {
      source,
      event_id: `check-${randomUUID()}`,
      client: "ZOND site",
      name: "Key check",
    },
    { check: true },
  );
}

export async function sendSiteLeadToCrm(input: {
  eventId?: string;
  name: string;
  contact: string;
  email?: string;
  interest?: string;
  locale?: string;
  page_url?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
}): Promise<CrmIntakeResult & { eventId: string }> {
  const eventId = input.eventId?.trim() || `web-${randomUUID()}`;
  const body = buildSiteLeadBody(input);
  const threadId = buildSiteLeadThreadId(input);
  const interest = cleanField(input.interest);
  const result = await postIntake({
    source: CRM_INTAKE_SOURCE_SITE,
    event_id: eventId,
    client: input.name.trim(),
    name: interest ? `Заявка з сайту: ${interest}` : "Заявка з форми",
    contact: input.contact.trim() || undefined,
    thread_id: threadId,
    body: body || undefined,
    at: new Date().toISOString(),
  });
  return { ...result, eventId };
}
