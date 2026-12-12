# AutoDine — Domain Mail Runbook

**Purpose.** `autodine.in` needs two different things, from two different
providers, and only one of them is free:

| Job | Provider | Cost | Where it is configured |
|---|---|---|---|
| **Receive** mail at `contact@autodine.in` | **Spaceship Email Forwarding** | **₹0** | Spaceship → Domain Manager → Email Forwarding |
| **Send** app mail as `@autodine.in` | **Brevo** (API + SMTP relay) | ₹0 (300/day) | Vercel env + Supabase dashboard |

**Decision (owner, 2026-12-10): free forwarding.** A real mailbox was evaluated
and declined on cost: Zoho's Forever Free plan is not offered in this account's
data centre (the plan chooser shows Mail Lite ₹58.33 onward), and Spacemail /
Google Workspace are paid. Forwarding receives mail for free; sending from the
domain is Brevo's job and was always going to be.

**What this decision buys, and what it costs.** Read §4 of the Brevo runbook
before replying to a customer from the domain. Receiving at `contact@` is
genuinely solved. *Sending from* `contact@autodine.in` by hand is not, and the
honest workarounds are listed in §5.

> **Superseded:** `ZOHO_MAIL_RUNBOOK.md` was written when a Zoho free mailbox
> was the plan. It is deleted — its MX records point at Zoho and would have
> competed with the forwarder. If a real mailbox is bought later, the mail
> provider's own MX setup replaces §2 here.

---

## 0. Current DNS state (verified by lookup, 2026-12-10)

| Record | Present | Value |
|---|---|---|
| `NS` | ✅ | `launch1.spaceship.net`, `launch2.spaceship.net` — **DNS is at Spaceship** |
| `TXT @` | ✅ | `google-site-verification=2FKs9Hf3…` — **Search Console ownership, do not touch** |
| `MX` | ❌ none | no mail is delivered to `autodine.in` today (this is what §2 fixes) |
| `TXT _dmarc` | ❌ none | no DMARC policy |
| `CNAME brevo1/brevo2._domainkey` | ❌ none | Brevo domain authentication not started |

Everything below is added in **Spaceship → Domain Manager → autodine.in**.
Nothing is added at Vercel; Vercel only serves the website.

---

## 1. What each address does

| Address | Exists? | Purpose |
|---|---|---|
| `contact@autodine.in` | forwarder → your Gmail | the public contact address on the site; customers, owners, legal notices |
| `invites@autodine.in` | **no mailbox** — Brevo From-identity only | staff invitations. Replies are redirected to `contact@` via `AUTODINE_EMAIL_REPLY_TO` |
| `accounts@autodine.in` | **no mailbox** — Supabase/Brevo From-identity only | signup confirmation and password reset |
| `autodine.in@gmail.com` | yes | where `contact@` lands, and the address you actually read |

`invites@` and `accounts@` are not mailboxes and are not meant to be. Nothing
should ever be addressed **to** them.

## 2. Turn on forwarding (this is the whole receive-side setup)

1. `spaceship.com` → **Domain Manager** → select `autodine.in`.
2. Left panel → **Email Forwarding**.
3. **To multiple addresses → Set rule** (not "To a single address"; you will
   want `contact@` and later `support@`, `billing@` — Spaceship allows up to
   100 aliases).
4. **Forwarded from**: `contact` · **Forwarded to**: your Gmail address
   (`autodine.in@gmail.com`).
5. **Set rule**.

Spaceship writes the MX records itself. Verify, do not assume:

```bash
nslookup -type=mx autodine.in
# expect mx1.efwd.spaceship.net / mx2.efwd.spaceship.net — NOT mx.zoho.in,
# NOT mx1.spacemail.com. A leftover record from an earlier attempt is the
# single most common reason "forwarding is on" but nothing arrives.
```

> **Spaceship's own nameservers are already in use**, so this works without
> touching the website's DNS. If the nameservers are ever moved (e.g. to
> Cloudflare), Spaceship's records drop into "Inactive records" and forwarding
> stops silently.

### Deliberately not turning on

- **Spacemail / any mailbox** — paid, and out of scope for this decision.
- **A catch-all** — a catch-all on a public domain is a spam magnet, and every
  address on the domain would then forward into your personal Gmail.

## 3. Point the site at it

`lib/site-contact.ts` already reads `contact@autodine.in`; the footer,
`/privacy`, `/terms`, `/cookies` and the Organization JSON-LD all follow from
that one constant. **Ship it only after §2 verifies.**

## 4. What forwarding does not do

A forwarder is a relay, not a mailbox. Concretely:

1. **You cannot send *as* `contact@autodine.in` for free.** Replying from Gmail
   comes from `autodine.in@gmail.com`, with a Gmail "on behalf of" header.
   Recipients see a Gmail address on a business reply — the exact impression
   this change was meant to fix.
2. **You cannot *save* `contact@` as a sender identity in Gmail.** Gmail demands
   the SMTP credentials of the sending server. There is no mailbox at
   `contact@`, so there are no credentials to give it.
3. **Forwarders are one-way by design.** Mail arrives; nothing replies.
4. **Some senders reject on verification.** A sender that validates the
   recipient before delivering may bounce a forwarded address.
5. **Spam forwarded to Gmail can get your Gmail flagged.** Forwarded mail keeps
   its original SPF/DKIM results, so Gmail judges the original sender — but
   volume from a forwarder you do not control is still volume.

**App mail is unaffected.** Brevo and the Supabase SMTP relay are *sending*
paths; they do not need a mailbox at the From address, only DKIM/DMARC. Staff
invitations, signup confirmations and password resets all work exactly as
designed once Brevo is authenticated. Forwarding has nothing to do with them.

## 5. Replying as the domain — the honest options

Read this when the first customer asks a question and the reply would come from
Gmail.

| Option | Cost | What the recipient sees | Verdict |
|---|---|---|---|
| **A. Get a mailbox** (Zoho Mail Lite ₹700/yr, Spacemail Pro ~₹840/yr, or Google Workspace) | paid | `contact@autodine.in`, SPF/DKIM/DMARC aligned | The real fix. One subscriber pays for it. |
| **B. Gmail "Send mail as" + Brevo SMTP relay** | ₹0 | `contact@autodine.in` | **Dead end — do not build on it.** Google ends "Send as" for third-party (non-Google-hosted) addresses in **January 2027**, and already restricts new configurations. It would work for a few weeks and then stop. |
| **C. Reply from Gmail, sign it** | ₹0 | `autodine.in@gmail.com`, body signed "AutoDine — contact@autodine.in" | Honest and zero-risk. For a pre-launch product this is acceptable; it is not what a paying customer should get. |
| **D. Gmail "Send mail as" with a verification code but no real sending auth** | ₹0 | `contact@autodine.in` until Google re-checks | **Do not use.** The code arrives through the forwarder, so it can be completed, and the identity then sends unaligned mail that fails this domain's own DMARC — indistinguishable from spoofing. |

**Recommended:** C until the first paying restaurant, then A. B is a trap because
of a deadline, not because of cost: Google's removal is announced for January
2027 and new configurations are already being restricted, so any setup built on
it has weeks, not years, of life.

**App mail needs none of this.** Brevo (API) and the Supabase SMTP relay are
*sending* paths — they need DKIM/DMARC, not a mailbox. A mailbox exists for one
job only: a human replying by hand.

## 6. Verify before claiming it works

1. From a **different** mailbox (not the Gmail you are forwarding to), send a
   message to `contact@autodine.in`. It appears in Gmail within a minute, and
   the forwarded copy still shows the original sender.
2. `nslookup -type=mx autodine.in` returns only `*.efwd.spaceship.net`.
3. `https://autodine.in/privacy` shows `contact@autodine.in`.
4. Page source on `/` contains `"email":"contact@autodine.in"` in the
   Organization JSON-LD.
5. Send a **reply** from Gmail to the original sender and check what they see.
   This is the step that reveals §4.1, and it is better to learn it now.

## 7. What NOT to do

- Do not delete the `google-site-verification` TXT record — Search Console
  ownership depends on it.
- Do not add Zoho, Spacemail or any other provider's MX records now. One set of
  MX records per domain; extra ones fight over delivery.
- Do not assume forwarding leaves SPF alone. **Spaceship writes one for you:**

  ```
  v=spf1 include:spf.efwd.spaceship.net ~all
  ```

  It authorises Spaceship to send bounces and forwards *from* your domain —
  and it is why forwarding must stay switched on for the domain's mail to
  work end to end. Brevo's records are added to **this same record**, never as
  a second one (§3 of `BREVO_EMAIL_RUNBOOK.md`).
- Do not publish a second `_dmarc` record. There is exactly one, and Brevo's
  §3 owns its final value.
- Do not put the forwarder's rules, Gmail credentials, or Brevo keys in chat,
  git, or `.env.example`.
