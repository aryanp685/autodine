# GA4 debug — ek page me sab kuch

## Pehle do URLs kholo (10 second)

```
https://autodine.in/api/health/analytics   → kya build me ID hai
https://autodine.in/api/health/csp         → kya browser ko tag load karne ki permission hai
```

Dono chahiye. Ek bhi "blocked" bole to GA4 me kuch bhi badalne se fayda nahi.


Aapke browser me Console kholiye (F12 → **Console**), autodine.in par jaiye,
banner me **Accept analytics** dabaiye, aur ye poora block paste karke Enter
dabaiye. Jo output aaye wo mujhe bhej dijiye.

```js
(async () => {
  const out = {};

  // 1. Did the built app carry a measurement ID?
  try {
    const r = await fetch('/api/health/analytics?t=' + Date.now());
    out.health = await r.json();
  } catch (e) { out.health = 'fetch failed: ' + e.message; }

  // 2. Is gtag present, and what did it get configured with?
  out.gtagFunction = typeof window.gtag === 'function';
  const dl = Array.isArray(window.dataLayer) ? window.dataLayer : [];
  out.dataLayerEntries = dl.length;
  out.configCalls = dl
    .filter((a) => a && a[0] === 'config')
    .map((a) => a[1]);
  out.consentCalls = dl
    .filter((a) => a && a[0] === 'consent')
    .map((a) => a[1] + ':' + JSON.stringify(a[2]));

  // 3. Which gtag.js script actually got injected?
  out.gtagScripts = [...document.querySelectorAll('script[src*="googletagmanager"]')]
    .map((s) => s.src);

  // 4. Consent record
  try {
    out.consentRecord = localStorage.getItem('autodine.consent.v1');
  } catch (e) { out.consentRecord = 'blocked'; }

  // 5. Cookies GA wrote (none before consent, by design)
  out.gaCookies = document.cookie
    .split(';').map((c) => c.trim()).filter((c) => /^_ga/.test(c));

  // 6. Can we actually reach Google? (this is the real test)
  try {
    const probe = await fetch(
      'https://www.googletagmanager.com/gtag/js?id=G-FEFHYC684E',
      { mode: 'no-cors', cache: 'no-store' },
    );
    out.googleReachable = 'yes (status ' + probe.status + ')';
  } catch (e) {
    out.googleReachable = 'BLOCKED: ' + e.message;
  }

  console.log(JSON.stringify(out, null, 2));
  return out;
})();
```

## Har field ka matlab

| Field | Sahi value | Agar galat ho to |
|---|---|---|
| `health.googleAnalytics` | `"configured"` | `"missing"` → Vercel me variable + **redeploy** |
| `gtagFunction` | `true` | `false` → script load nahi hua (neeche dekho) |
| `configCalls` | `["G-FEFHYC684E"]` | Koi doosri ID → **Vercel me wo ID daalo** |
| `consentCalls` | `default:denied…` + `update:granted…` | `update` me `denied` → consent grant nahi hua |
| `gtagScripts` | ek URL `googletagmanager.com/gtag/js?id=G-FEFHYC684E` | Khaali → CSP ya blocker ne roka |
| `consentRecord` | `{"analytics":true,...}` | `null` → Accept nahi dabaya / storage blocked |
| `gaCookies` | `_ga=…` | Khaali → beacon kabhi nahi gaya |
| `googleReachable` | `yes` | **`BLOCKED`** → aapke network/ad-blocker/DNS ne Google block kiya |

## Sabse zyada kya matter karta hai

**`configCalls` me jo ID hai, wahi GA4 property kholiye.**

Aapke GA4 URL me property `418715071` hai. Health check `G-FE…` prefix batata
hai, par **kaunsi property** — wo sirf aap dekh sakte hain:

> GA4 → **Admin** (bottom left gear) → **Data streams** → jo stream
> `autodine.in` ke liye hai → uski **Measurement ID** dekhiye.

Agar wo `G-FEFHYC684E` **nahi** hai, to:

1. Wahi ID copy kariye
2. Vercel → Settings → Environment Variables →
   `NEXT_PUBLIC_GA4_MEASUREMENT_ID` → **Edit** → naya ID paste
3. **Deployments → latest → ⋯ → Redeploy**
4. Health endpoint dobara kholiye — prefix badal jaana chahiye

## Agar `googleReachable: "BLOCKED"` aaye

Tab GA4 me kuch bhi theek karne se fayda nahi — **aapka browser Google tak
pahunch hi nahi raha**. Check kariye:

- Brave browser? Shields off kariye
- uBlock / AdGuard / NextDNS / Pi-hole? `googletagmanager.com` allow kariye
- Office/college Wi-Fi? Mobile hotspot se test kariye
- Antivirus web shield? Temporarily off kariye

Aur ek baar **phone ke mobile data** par try kariye — agar wahan Realtime me
user dikh jaye, to problem aapke network me hai, site me nahi.
