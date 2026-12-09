# Google Analytics 4 — setup aur troubleshooting (AutoDine)

Property: **G-FEFHYC684E**. Symptom: GA4 Home par *"No data received from your
website yet"*.

---

## Pehle ye ek URL kholiye (sabse fast answer)

```
https://autodine.in/api/health/analytics
```

Ye endpoint batata hai ki **jo build abhi live hai** usme measurement ID hai ya
nahi. `NEXT_PUBLIC_*` values build ke waqt code me inline hoti hain, isliye
"Vercel me variable set hai" ka matlab "live build me hai" **nahi** hota.

### Case A — `"googleAnalytics": "missing"`

Live build me tag hi nahi hai. Matlab variable us deploy ke waqt maujood nahi
tha (ya us environment ke liye set nahi tha).

**Fix:** Vercel → project `new` → Settings → Environment Variables → confirm
`NEXT_PUBLIC_GA4_MEASUREMENT_ID = G-FEFHYC684E` on **Production** → phir
**Deployments → latest → ⋯ → Redeploy**.

> Sirf variable save karne se purana build nahi badalta. `NEXT_PUBLIC_*` build
> ke andar bake ho jaata hai. **Redeploy zaroori hai.**

### Case B — `"googleAnalytics": "configured"`

Tag live build me hai. Ab browser-side check (section 2).

---

## 1. Code me kya hai (aur kya jaan-boojh kar nahi hai)

| Cheez | Kahan |
|---|---|
| gtag load (consent ke baad) | `lib/analytics-consent.ts` |
| Consent banner | `components/Analytics.tsx` |
| Page views | `components/Analytics.tsx` (`useAnalytics`) |
| GA4 event mapping | `lib/analytics.ts` |
| CSP me Google hosts | `lib/csp.ts` |
| Health check | `app/api/health/analytics/route.ts` |

**Google tag HTML me hardcoded nahi hai.** Wo consent milne ke baad JavaScript
se inject hota hai (Consent Mode v2). Isliye:

- ❌ GA ka "Get tagging instructions" wala manual snippet **mat paste karo** —
  double counting + consent bypass hoga.
- ❌ "Page source me gtag nahi dikh raha" **normal hai**. View Source me kabhi
  nahi dikhega.

---

## 2. Browser me verify (2 minute)

Site kholiye → **F12** → **Network** tab → filter `gtag`.

**Accept dabane se pehle:** kuch nahi. Ye sahi hai.

**Accept dabane ke baad** ye dikhna chahiye:

```
https://www.googletagmanager.com/gtag/js?id=G-FEFHYC684E
https://region1.google-analytics.com/g/collect?...&en=page_view
```

Aur **Console** tab check kariye — koi `Content Security Policy` error nahi hona
chahiye. (Pehle yahi error aa raha tha; ab fix ho chuka hai.)

Console me `window.dataLayer` type kariye. Ye 4 entries dikhni chahiye:

```js
["js", Date]
["consent", "default", {analytics_storage: "denied", …}]
["consent", "update",  {analytics_storage: "granted", …}]
["config", "G-FEFHYC684E", {anonymize_ip: true, send_page_view: false}]
```

`config` wali line me **jo ID hai** — wahi GA4 property check kariye.

---

## 3. Ab bhi zero? Ye 5 cheezein check kariye

### (a) Aap galat property dekh rahe hain — sabse common

Aapke GA4 URL me property ID `418715071` dikh rahi hai. Confirm kariye ki
`G-FEFHYC684E` **isi** property ka stream hai.

**Check:** GA4 → **Admin** → **Data streams** → jo stream `autodine.in` ke liye
hai uski Measurement ID dekhiye. Agar wo kuch aur hai (jaise `G-XXXXXX`), to
wahi ID Vercel me daalni hogi.

> Ek GA account me multiple properties hoti hain. Screenshot me brand name
> "AutoDine" show ho raha hai, par property ID verify karna zaroori hai.

### (b) Consent nahi diya

Har naye visitor ke liye banner aata hai. **"Accept analytics"** dabana zaroori
hai. "Reject" dabaya to kuch nahi jaayega — by design.

**Reset karke test kariye:** F12 → Console → `localStorage.clear()` → page
reload → banner → Accept.

### (c) Ad blocker

uBlock / Brave Shields / Safari ITP `googletagmanager.com` block karte hain —
bina kisi visible error ke. **Incognito + blocker off** karke test kariye.

### (d) Realtime vs Reports timing

- **Realtime** = turant (30 second)
- **Home / Reports** = 24–48 ghante lag sakte hain nayi property me

Aapke screenshot me *Realtime* bhi 0 hai, isliye (d) akela kaaran nahi ho sakta.

### (e) `www.autodine.in` vs `autodine.in`

Aapne kis URL se test kiya? Dono same build serve karte hain, par GA4 stream me
ek hi domain list hota hai. Health check dono par try kariye.

---

## 4. GA4 admin ki 3 settings

**Admin → Data collection → Data streams → (your web stream):**

- [ ] **Enhanced measurement** ON
- [ ] **Page changes based on browser history events** ON — Next.js SPA
      navigation ke liye zaroori, warna `/pricing` par jaane ka view miss hoga
- [ ] Stream URL = `https://autodine.in`

**Admin → Data settings → Data retention:** 14 months (default 2 hai).

---

## 5. Jo bugs maine is session me theek kiye

### Bug 1 — CSP Google tag block kar raha tha (production me live)

`lib/csp.ts` har page par strict CSP bhejta tha. `script-src` me sirf
`'self'` + nonce tha — **Google ka host hi nahi**. Browser `gtag.js` refuse kar
raha tha, aur uske baad har beacon bhi. Consent banner normal dikhta tha, Accept
kaam karta tha, page bhi theek — par ek byte Google tak nahi jaata tha.

**Fix:** `NEXT_PUBLIC_GA4_MEASUREMENT_ID` set ho to policy me
`script-src https://www.googletagmanager.com` + `connect-src`/`img-src`
`*.google-analytics.com` add hote hain. ID na ho to policy band rehti hai —
build jo tag ship nahi karta use phone-home ki permission bhi nahi milni chahiye.

> Ye fix **production me live hai** (deploy `dpl_HcGYP4fv3LCd3LJpw715ecWxKL7B`).

### Bug 2 — pehla page_view kho jaata tha

`page_viewed` mount par fire hota hai, yaani consent se pehle — jab GA4 sink
install nahi hota. Event silently drop ho jaata tha.

**Fix:** Consent se pehle ke events bounded queue (max 20) me rukte hain, sink
install hote hi order me deliver hote hain. **Reject** par queue discard ho jaati
hai — refusal poore visit par lagoo.

### Naya: health check endpoint

`/api/health/analytics` — batata hai ki live build me ID hai ya nahi. Isse ye
pata chalta hai ki problem **deployment** ki hai ya **browser** ki.

---

## 6. Agar phir bhi na aaye

Mujhe ye 3 cheezein bataiye, main exact wajah pakad lunga:

1. `https://autodine.in/api/health/analytics` ka output
2. F12 → Console ka screenshot (Accept ke baad)
3. F12 → Network → `gtag` filter ka screenshot (Accept ke baad)

Aur ek zaroori sawaal: **GA4 → Admin → Data streams** me `autodine.in` stream
ki Measurement ID kya hai? Agar wo `G-FEFHYC684E` nahi hai, to bas wahi ID
Vercel me daalni hai.
