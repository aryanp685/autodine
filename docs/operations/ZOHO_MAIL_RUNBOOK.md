# AutoDine — Zoho Mail Runbook

**Purpose.** Give `autodine.in` a real mailbox, `contact@autodine.in`, so the
public contact address sits on the business's own domain instead of a free
Gmail account.

**Decision (owner, 2026-12-10):** Zoho Mail **Forever Free** plan — 1 domain,
up to 5 users, 5 GB each, web + mobile app only (no IMAP/POP/ActiveSync).
`contact@autodine.in` is the public contact address; the existing
`autodine.in@gmail.com` mailbox stays and receives forwarded copies.

**Why not Brevo for this.** Brevo is the *sending* provider (transactional mail
from the app: staff invites, and the Supabase Auth sender). It is not an inbox —
it cannot receive mail addressed to `contact@`. These two runbooks are separate
and both are needed:

| Job | Who | Runbook |
|---|---|---|
| Send app mail as `@autodine.in`, DKIM-aligned | Brevo | `BREVO_EMAIL_RUNBOOK.md` §5 |
| Receive mail at `contact@autodine.in` | Zoho Mail | this file |

Both end in the same DNS zone, and both add a DMARC record. **There must be
exactly one `_dmarc` TXT record** — see §5.

---

## 0. Current DNS state (verified by lookup, 2026-12-10)

| Record | Present | Value |
|---|---|---|
| `NS` | ✅ | `launch1.spaceship.net`, `launch2.spaceship.net` — **DNS is managed at Spaceship** |
| `TXT @` | ✅ | `google-site-verification=2FKs9Hf3…` (Search Console — do not touch) |
| `MX` | ❌ none | **no mail is delivered to `autodine.in` today** |
| `TXT _dmarc` | ❌ none | no DMARC policy |
| `CNAME brevo1/brevo2._domainkey` | ❌ none | Brevo domain auth not started |

Everything below is added in **Spaceship → Domain Manager → autodine.in →
DNS**. Nothing is added at Vercel; Vercel only serves the website.

---

## 1. Create the Zoho account and add the domain

1. Go to `zoho.com/mail` → under **Forever Free Plan** click **Sign Up Now**
   (not "Start Free Trial" — the trial is a 15-day paid trial).
2. **Sign up with a domain you already own.** Enter `autodine.in`.
3. Name, password, mobile OTP. Choose the **India data centre** if offered
   (it determines whether the hostnames are `zoho.in` or `zoho.com`).
4. Zoho creates the organization and asks for a **domain verification**
   record. Two forms are offered; both work:
   - **TXT**: host `@`, value `zoho-verification=zbXXXXXXXX.zmverify.zoho.in`
   - **CNAME**: host `zbXXXXXXXX`, target `zmverify.zoho.in`

   Add whichever Zoho shows, in Spaceship, then click **Verify** in Zoho.
   Usually under 5 minutes; an hour is still normal.

> ⚠️ **Copy the values from the Zoho screen, not from this file.** Zoho prints
> the exact hostnames for *your* data centre, and they change between
> `zoho.in`, `zoho.com` and `zohomail.com`.

## 2. Point mail at Zoho (MX)

Zoho Admin Console → **Domains → autodine.in → Email Configuration → MX**.

Add in Spaceship (there are no existing MX records, so nothing to delete):

| Type | Host | Priority | Value |
|---|---|---|---|
| MX | `@` | 10 | `mx.zoho.in` |
| MX | `@` | 20 | `mx2.zoho.in` |
| MX | `@` | 50 | `mx3.zoho.in` |

Use `.com` hostnames if your account was created on the global data centre.
Propagation: minutes to a few hours.

## 3. Create the mailbox

Zoho Admin Console → **Users → Add User**:

- Email: `contact@autodine.in`
- Display name: `AutoDine`
- Keep a copy of the temporary password.

Then in **Mail Settings → Sign-in & Security**, enable 2FA on the account.

### Make it a mailbox, not just an alias

The address must be able to **send**, because the site publishes it as the
contact for support, billing questions and legal notices. An alias can only
receive. If the single mailbox is `owner@`, add `contact@` as an **alias**
anyway (mail arrives in the same inbox) but set the mailbox's
**From / reply-to identity** to `contact@autodine.in` so replies leave with the
right address.

## 4. Publish SPF and DKIM for outgoing mail

Sending *from* `contact@autodine.in` without these lands in spam.

**SPF** — TXT at `@`. There is no SPF record on the domain yet, so there is
nothing to merge:

```
v=spf1 include:zoho.in ~all
```

> If a `v=spf1` record already exists by the time you do this, **edit it** and
> append `include:zoho.in`. Two SPF records on one domain is a permanent error
> (RFC 7208) and mail will be filtered.

**DKIM** — Zoho Admin Console → **Email Configuration → DKIM → Add**. Zoho
generates a selector (typically `zoho`) and a TXT value. Add:

| Type | Host | Value |
|---|---|---|
| TXT | `zoho._domainkey` | `v=DKIM1; k=rsa; p=…` (copy exactly) |

Then click **Verify** in Zoho and switch signing on. Use **2048-bit** unless
Spaceship refuses the record length.

## 5. One DMARC record for the whole domain

Both Zoho (this file) and Brevo (`BREVO_EMAIL_RUNBOOK.md` §5) want a DMARC
record. **The domain may have only one.** Do this in order:

1. If Brevo was authenticated first, it already published
   `_dmarc` = `v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com`. Keep it, and
   leave it alone.
2. If Zoho is first: publish
   `_dmarc` = `v=DMARC1; p=none; rua=mailto:autodine.in@gmail.com`.
   When Brevo's turn comes, **append** its `rua` rather than replacing:
   `v=DMARC1; p=none; rua=mailto:autodine.in@gmail.com,mailto:rua@dmarc.brevo.com`
3. Start at `p=none` and read aggregate reports for a few weeks before moving
   to `p=quarantine`.

## 6. Optional — keep Gmail as the working inbox

Zoho's free plan has **no IMAP/POP and no mail forwarding**, and Gmail has
stopped fetching mail from other accounts. So Gmail cannot pull
`contact@` in.

Options, in order of effort:

- **A (zero setup):** read `contact@` in Zoho's webmail and the Zoho Mail app
  on the phone. Keep Gmail for the personal/Google-side mail only.
- **B (paid):** upgrade to Zoho **Mail Lite** (~₹60/user/month) to get IMAP,
  then add the account to the Gmail app as a second account, or use Zoho's
  forwarding once it is included.
- **C (not recommended):** point MX at Spaceship's forwarding instead of Zoho.
  This loses SPF/DKIM sending from the domain — you would receive mail on
  `contact@` but could only reply from Gmail, which is what we are fixing.

## 7. Website and repository changes

Shipping with this runbook:

- `lib/site-contact.ts` — `email` is `contact@autodine.in`. Every public page
  (footer, `/privacy`, `/terms`, `/cookies`) reads this one constant, so the
  site cannot publish the old address anywhere after this ships.
- `components/StructuredData.tsx` — Organization JSON-LD now carries
  `email: contact@autodine.in`, so search engines and AI assistants quote the
  right contact address.
- `components/StructuredData.organization.test.tsx` — asserts the address is
  on `autodine.in` and is **not** a free-mail domain.

**Order matters.** The mailbox must exist before this ships, or the published
address bounces. If §1–§3 are not done, do not merge the code.

## 8. Verification before calling it done

With the mailbox live and DNS propagated:

1. `contact@autodine.in` → send from a personal Gmail → arrives in Zoho
   webmail within a minute. (MX works.)
2. Reply from Zoho → arrives in Gmail, and in Gmail's "Show original",
   **SPF: PASS** and **DKIM: PASS** with `d=autodine.in`. (Sending is
   authenticated.)
3. `nslookup -type=txt autodine.in` shows exactly **one** `v=spf1` value and
   it contains `include:zoho.in`.
4. `nslookup -type=txt _dmarc.autodine.in` returns exactly **one** record.
5. `https://autodine.in/privacy` shows `contact@autodine.in`.
6. Page source on `/` contains `"email":"contact@autodine.in"` inside the
   Organization JSON-LD.

Claim nothing until steps 1 and 2 pass. A mailbox that receives but cannot
send authenticated mail is half done.

## 9. What NOT to do

- Do not delete the `google-site-verification` TXT record — Search Console
  ownership depends on it.
- Do not add a second SPF or a second `_dmarc` record.
- Do not put Zoho credentials, the DKIM private key, or the Zoho app password
  in chat, git, `.env.example`, or the repository. They live only in the Zoho
  dashboard.
- Do not point MX at two providers. Mail follows the lowest-priority MX; a
  leftover record is how "mail goes to the old provider" happens.
- Do not treat Brevo authentication as a substitute for this. Brevo sends;
  Zoho receives.
