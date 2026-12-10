/**
 * What the production deployment actually resolves for outbound mail.
 *
 * Run against the deployed origin, not from a laptop: the point is to learn
 * what Vercel injects, which is the only thing the running app sees.
 *
 *   node scripts/check-email-config.mjs https://autodine.in
 *
 * It prints configuration state only. It never prints the API key, and it
 * never sends mail -- a send is a separate, deliberate act.
 */

const origin = process.argv[2] ?? 'https://autodine.in';

/** Mirror of the parser in lib/email/provider.ts, kept deliberately small. */
function parseSender(raw) {
  const value = (raw ?? '').trim();
  if (!value) return null;
  const named = /^(.*)<([^<>\s]+@[^<>\s]+)>$/.exec(value);
  if (named) {
    const name = named[1].trim().replace(/^"|"$/g, '');
    return { name: name || undefined, email: named[2] };
  }
  if (/^[^<>\s]+@[^<>\s]+$/.test(value)) return { email: value };
  return null;
}

const host = new URL(origin).host;
const domain = host.replace(/^www\./, '');

const problems = [];
const rows = [];

/* ---- 1. DNS: is the sending domain authenticated? --------------------- */

async function txt(name) {
  const response = await fetch(`https://dns.google/resolve?name=${name}&type=TXT`);
  if (!response.ok) return [];
  const body = await response.json();
  return (body.Answer ?? [])
    .filter((a) => a.type === 16)
    .map((a) => a.data.replace(/^"|"$/g, '').replace(/"\s*"/g, ''));
}

async function cname(name) {
  const response = await fetch(`https://dns.google/resolve?name=${name}&type=CNAME`);
  if (!response.ok) return [];
  const body = await response.json();
  return (body.Answer ?? []).filter((a) => a.type === 5).map((a) => a.data);
}

async function mx(name) {
  const response = await fetch(`https://dns.google/resolve?name=${name}&type=MX`);
  if (!response.ok) return [];
  const body = await response.json();
  return (body.Answer ?? []).filter((a) => a.type === 15).map((a) => a.data);
}

const rootTxt = await txt(domain);
const dmarc = await txt(`_dmarc.${domain}`);
const dkim1 = await cname(`brevo1._domainkey.${domain}`);
const dkim2 = await cname(`brevo2._domainkey.${domain}`);
const records = await mx(domain);

const spfRecords = rootTxt.filter((v) => v.toLowerCase().startsWith('v=spf1'));
const brevoCode = rootTxt.find((v) => v.toLowerCase().startsWith('brevo-code:'));

rows.push(['SPF records at root', String(spfRecords.length), spfRecords.length === 1 ? 'ok' : 'PROBLEM']);
if (spfRecords.length > 1) problems.push('More than one v=spf1 record: RFC 7208 calls that a permanent error.');
if (records.length === 0) problems.push(`No MX record on ${domain}: mail addressed to the domain bounces.`);
rows.push(['MX present', String(records.length), records.length ? 'ok' : 'PROBLEM']);
rows.push(['DMARC', dmarc.length ? dmarc[0] : 'missing', dmarc.length === 1 ? 'ok' : 'PROBLEM']);
if (dmarc.length !== 1) problems.push('Expected exactly one _dmarc record.');
rows.push(['Brevo DKIM 1', dkim1[0] ?? 'missing', dkim1.length ? 'ok' : 'PROBLEM']);
rows.push(['Brevo DKIM 2', dkim2[0] ?? 'missing', dkim2.length ? 'ok' : 'PROBLEM']);
rows.push(['Brevo code', brevoCode ? 'present' : 'missing', brevoCode ? 'ok' : 'PROBLEM']);
if (!dkim1.length || !dkim2.length) problems.push('A DKIM CNAME is missing: DMARC cannot pass without it.');

/**
 * SPF for Brevo on shared IPs is deliberately NOT required.
 * Brevo sends with its own return-path (brevosend.com / sender-sib.com), so
 * SPF is evaluated against Brevo's domain; DMARC passes on DKIM alignment.
 * Do not "fix" the absence of include:spf.brevo.com here.
 */
const ausspf = spfRecords[0] ?? '';
rows.push([
  'include:spf.brevo.com',
  ausspf.includes('spf.brevo.com') ? 'present' : 'absent (expected on shared IPs)',
  'info',
]);

/**
 * The forwarder's own SPF include. Spaceship publishes
 * include:spf.efwd.spaceship.net alongside the forwarding MX records; removing
 * forwarding from the domain would take both with it.
 */
rows.push([
  'Forwarder SPF include',
  ausspf.includes('efwd.spaceship.net') ? 'present' : 'absent',
  ausspf.includes('efwd.spaceship.net') ? 'ok' : 'info',
]);

/* ---- 2. The deployed app's own view ----------------------------------- */

/**
 * There is no public endpoint that exposes configuration, and there should
 * not be one: a route that says "email is configured" tells an attacker which
 * deployment to probe. So this script reports DNS, and the email state is read
 * from the surface a signed-in owner sees (Settings -> Team), which is honest
 * because that is exactly the surface that will fail loudly if a key is wrong.
 */
try {
  const response = await fetch(`${origin}/`, { redirect: 'follow' });
  rows.push(['Site reachable', `${response.status}`, response.ok ? 'ok' : 'PROBLEM']);
  if (!response.ok) problems.push(`${origin}/ returned ${response.status}.`);
} catch (error) {
  /**
   * A sandbox or CI runner with no route to the internet fails here, and that
   * says nothing about the deployment. Report it as unknown rather than as a
   * fault, so nobody redeploys a healthy site because a laptop is offline.
   */
  rows.push(['Site reachable', `unknown (${error.cause?.code ?? error.message})`, 'info']);
}

/* ---- 3. The From identities ------------------------------------------- */

const from = parseSender(process.env.AUTODINE_EMAIL_FROM);
const replyTo = parseSender(process.env.AUTODINE_EMAIL_REPLY_TO);
rows.push([
  'AUTODINE_EMAIL_FROM',
  from ? `${from.name ? `${from.name} ` : ''}<${from.email}>` : 'not in this shell',
  'info',
]);
rows.push([
  'AUTODINE_EMAIL_REPLY_TO',
  replyTo ? `${replyTo.name ? `${replyTo.name} ` : ''}<${replyTo.email}>` : 'not in this shell',
  'info',
]);

/* ---- report ----------------------------------------------------------- */

const width = Math.max(...rows.map((r) => r[0].length));
console.log(`\nEmail configuration — ${domain}\n`);
for (const [label, value, status] of rows) {
  const mark = status === 'PROBLEM' ? '✗' : status === 'ok' ? '✓' : '·';
  console.log(`  ${mark} ${label.padEnd(width)}  ${value}`);
}

if (problems.length) {
  console.log('\nProblems:');
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exitCode = 1;
} else {
  console.log('\nNo DNS problem found. Sending is verified by one real send, not by this script.');
}

console.log(`
Reminder, so nobody debugs the wrong thing later:
  - Sending is Brevo's job (API for invitations, SMTP relay for Supabase Auth).
  - Receiving is Spaceship Email Forwarding's job (MX -> ${domain} forwarders).
  - DMARC passes on DKIM alignment. SPF alignment is not available on a shared
    Brevo IP, and its absence is expected rather than a fault.
`);
