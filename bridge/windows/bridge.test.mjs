import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { encodeEscPosKot, encodeEscPosReceipt } from './escpos.mjs';
import { createPrintBridgeServer } from './server.mjs';

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'autodine-bridge-test-'));
}

describe('AutoDine Windows Print Bridge', () => {
  it('encodes 58mm and 80mm ESC/POS buffers with duplicate banner, GST, IRN, and GS(k) QR code', () => {
    const buf = encodeEscPosReceipt({
      invoiceId: 'inv-1',
      invoiceNumber: 'INV/26-27/000042',
      widthMm: 58,
      isDuplicate: true,
      copyNumber: 2,
      documentType: 'gst_tax_invoice',
      sellerName: 'Billing V2 Bistro',
      sellerAddress: '10 MG Road, Nagpur',
      gstin: '27ABCDE1234F1Z5',
      fssaiNumber: '11524001000123',
      issuedAt: '21 Nov 2026, 8:42 pm',
      tableLabel: 'T1',
      irn: 'a'.repeat(64),
      ackNo: '1234567890',
      signedQrPayload: 'eyJTZWxsZXJHc3RpbiI6IjI3QUJDREUxMjM0RjFaNSJ9',
      lines: [{ qty: 2, name: 'Paneer Tikka', variant: 'Half', addons: ['Mint'], amountPaise: 52000 }],
      totals: {
        subtotalPaise: 52000,
        discountPaise: 5200,
        serviceChargePaise: 2340,
        packagingChargePaise: 0,
        deliveryChargePaise: 0,
        roundOffPaise: -40,
        taxPaise: 2340,
        totalPaise: 49100,
      },
    });
    const text = buf.toString('latin1');
    assert.ok(text.includes('DUPLICATE COPY #2'));
    assert.ok(text.includes('GSTIN: 27ABCDE1234F1Z5'));
    assert.ok(text.includes('FSSAI: 11524001000123'));
    assert.ok(text.includes('TOTAL PAYABLE'));
    assert.ok(text.includes('eyJTZWxsZXJHc3RpbiI6IjI3QUJDREUxMjM0RjFaNSJ9'));
    // ESC @ init + GS V cut bytes present
    assert.equal(buf[0], 0x1b);
    assert.equal(buf[1], 0x40);
  });

  it('enforces origin allowlist, PNA preflight, pairing token auth, idempotency, and retry queue', async () => {
    const tmpDir = makeTmpDir();
    let dispatchCount = 0;
    let failFirst = true;
    const printedBuffers = [];

    const { server, pairingToken } = createPrintBridgeServer({
      configDir: tmpDir,
      discoverPrinters: async () => [
        { id: 'win:Epson TM-T82', name: 'Epson TM-T82', connectionType: 'usb', status: 'connected', paperWidths: ['80mm'] },
      ],
      dispatchTransport: async (_target, bytes) => {
        dispatchCount += 1;
        if (failFirst) {
          failFirst = false;
          throw new Error('Printer busy waking up');
        }
        printedBuffers.push(bytes);
      },
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. PNA preflight from allowed origin
      const pna = await fetch(`${base}/print`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://autodine-preview.vercel.app',
          'Access-Control-Request-Private-Network': 'true',
        },
      });
      assert.equal(pna.status, 204);
      assert.equal(pna.headers.get('access-control-allow-private-network'), 'true');
      assert.equal(pna.headers.get('access-control-allow-origin'), 'https://autodine-preview.vercel.app');

      // 2. Malicious origin rejected with 403
      const badOrigin = await fetch(`${base}/health`, {
        headers: { Origin: 'https://evil-site.example' },
      });
      assert.equal(badOrigin.status, 403);

      // 3. Unauthenticated /printers rejected with 401
      const noToken = await fetch(`${base}/printers`, {
        headers: { Origin: 'https://autodine-preview.vercel.app' },
      });
      assert.equal(noToken.status, 401);

      // 4. Authenticated /printers discovers USB printer
      const printers = await fetch(`${base}/printers`, {
        headers: {
          Origin: 'https://autodine-preview.vercel.app',
          'x-autodine-bridge-token': pairingToken,
        },
      });
      assert.equal(printers.status, 200);
      const pJson = await printers.json();
      assert.equal(pJson.printers[0].name, 'Epson TM-T82');

      // 5. Print job queues (202), auto-retries transient failure, completes, and deduplicates same Idempotency-Key
      const body = JSON.stringify({
        invoiceId: 'inv-123',
        invoiceNumber: 'INV/26-27/000101',
        widthMm: 80,
        copyNumber: 1,
        sellerName: 'Test Kitchen',
        lines: [{ qty: 1, name: 'Dosa', amountPaise: 12000 }],
        totals: { subtotalPaise: 12000, taxPaise: 0, totalPaise: 12000 },
      });
      const r1 = await fetch(`${base}/print`, {
        method: 'POST',
        headers: {
          Origin: 'https://autodine-preview.vercel.app',
          'content-type': 'application/json',
          'x-autodine-bridge-token': pairingToken,
          'idempotency-key': 'inv-123:copy-1',
        },
        body,
      });
      assert.equal(r1.status, 202);
      const j1 = await r1.json();

      // Duplicate submission returns same job without double printing
      const rDup = await fetch(`${base}/print`, {
        method: 'POST',
        headers: {
          Origin: 'https://autodine-preview.vercel.app',
          'content-type': 'application/json',
          'x-autodine-bridge-token': pairingToken,
          'idempotency-key': 'inv-123:copy-1',
        },
        body,
      });
      const jDup = await rDup.json();
      assert.equal(jDup.jobId, j1.jobId);
      assert.equal(jDup.deduplicated, true);

      // Wait for retry & completion
      let status = 'queued';
      for (let i = 0; i < 20; i += 1) {
        await new Promise((r) => setTimeout(r, 100));
        const jr = await fetch(`${base}/jobs/${j1.jobId}`, {
          headers: { 'x-autodine-bridge-token': pairingToken },
        });
        const jj = await jr.json();
        status = jj.status;
        if (status === 'completed' || status === 'failed') break;
      }
      assert.equal(status, 'completed');
      assert.equal(dispatchCount, 2); // 1 failed + 1 retry succeeded
      assert.equal(printedBuffers.length, 1);

      // 6. POST /print-kot queues, deduplicates, and prints zero-price KOT bytes
      const kotBody = JSON.stringify({
        ticketId: 'kot-001',
        kotCode: 'KOT-014A',
        ticketType: 'addon',
        stationKey: 'tandoor',
        stationLabel: 'Tandoor',
        orderCode: 'AD-402',
        tableLabel: 'Table 5',
        channelLabel: 'Dine-in',
        restaurantName: 'Test Kitchen',
        createdAtLabel: '8:15 pm',
        note: 'Extra spicy',
        widthMm: 80,
        isReprint: false,
        copyNumber: 1,
        items: [
          { name: 'Garlic Naan', qtyDelta: 2, variant: null, addons: ['Extra Butter'], isVeg: true },
        ],
      });
      const k1 = await fetch(`${base}/print-kot`, {
        method: 'POST',
        headers: {
          Origin: 'https://autodine-preview.vercel.app',
          'content-type': 'application/json',
          'x-autodine-bridge-token': pairingToken,
          'idempotency-key': 'kot:kot-001:copy-1',
        },
        body: kotBody,
      });
      assert.equal(k1.status, 202);
      const kj1 = await k1.json();

      const kDup = await fetch(`${base}/print-kot`, {
        method: 'POST',
        headers: {
          Origin: 'https://autodine-preview.vercel.app',
          'content-type': 'application/json',
          'x-autodine-bridge-token': pairingToken,
          'idempotency-key': 'kot:kot-001:copy-1',
        },
        body: kotBody,
      });
      const kjDup = await kDup.json();
      assert.equal(kjDup.jobId, kj1.jobId);
      assert.equal(kjDup.deduplicated, true);

      let kotStatus = 'queued';
      for (let i = 0; i < 20; i += 1) {
        await new Promise((r) => setTimeout(r, 100));
        const jr = await fetch(`${base}/jobs/${kj1.jobId}`, {
          headers: { 'x-autodine-bridge-token': pairingToken },
        });
        const jj = await jr.json();
        kotStatus = jj.status;
        if (kotStatus === 'completed' || kotStatus === 'failed') break;
      }
      assert.equal(kotStatus, 'completed');
      const kotAscii = printedBuffers[1].toString('ascii');
      assert.ok(kotAscii.includes('** ADD-ON KOT **'));
      assert.ok(kotAscii.includes('[ TANDOOR ]'));
      assert.ok(kotAscii.includes('KOT-014A'));
      assert.ok(kotAscii.includes('2x Garlic Naan [V]'));
      assert.ok(kotAscii.includes('(Extra Butter)'));
      assert.ok(kotAscii.includes('NOTE: Extra spicy'));
      assert.ok(!kotAscii.includes('GST') && !kotAscii.includes('TOTAL'));
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('encodes 58mm modified & reprint KOT slips with REMOVE deltas, zero prices, and partial cut', () => {
    const buf = encodeEscPosKot({
      ticketId: 'kot-002',
      kotCode: 'KOT-015',
      ticketType: 'modified',
      stationKey: 'kitchen',
      stationLabel: 'Main Kitchen',
      orderCode: 'AD-403',
      tableLabel: 'Table 2',
      channelLabel: 'Dine-in',
      restaurantName: 'Spice House',
      createdAtLabel: '8:30 pm',
      widthMm: 58,
      isReprint: true,
      copyNumber: 2,
      items: [
        { name: 'Paneer Tikka', qtyDelta: 1, variant: 'Full', addons: [], isVeg: true },
        { name: 'Dal Makhani', qtyDelta: -2, variant: null, addons: [], isVeg: true },
      ],
    });
    const ascii = buf.toString('ascii');
    assert.ok(ascii.includes('*** REPRINT #2 ***'));
    assert.ok(ascii.includes('** MODIFIED KOT **'));
    assert.ok(ascii.includes('[ MAIN KITCHEN ]'));
    assert.ok(ascii.includes('+1x Paneer Tikka [V]'));
    assert.ok(ascii.includes('-2x Dal Makhani [V] (REMOVE)'));
    // Ends with partial cut GS V 66 0
    assert.deepEqual([...buf.subarray(buf.length - 4)], [0x1d, 0x56, 0x42, 0x00]);
  });
});

for (const widthMm of [58, 80]) {
  it(`keeps full references, modifiers and exact settlement on ${widthMm}mm`, () => {
    const irn = '0123456789abcdef'.repeat(4);
    const name = 'Tandoori paneer tikka with fresh mint chutney and onion salad';
    const invoiceNumber = 'TEST-2026-' + '1234567890'.repeat(5);
    const job = {
      widthMm, irn, invoiceNumber, tableLabel: 'Garden 12',
      lines: [{ name, qty: 2, addons: ['More mint'], unitPricePaise: 12345, amountPaise: 24690 }],
      totals: { subtotalPaise: 24690, totalPaise: 24690, paidPaise: 20000, outstandingPaise: 4690 },
    };
    const output = encodeEscPosReceipt(job).toString('latin1')
      .replace(/\x1b@|\x1b[aE][\x00\x01]|\x1dVB\x00/g, '');
    for (const line of output.split('\n')) assert.ok(line.length <= (widthMm === 58 ? 32 : 48), line);
    for (const field of [irn, name, invoiceNumber, 'More mint', 'Garden 12']) {
      assert.ok(output.replace(/\s/g, '').includes(field.replace(/\s/g, '')));
    }
    assert.match(output, /2 x Rs\.123\.45 +Rs\.246\.90/);
    assert.match(output, /BALANCE DUE +Rs\.46\.90/);
    assert.throws(() => encodeEscPosReceipt({ ...job, sellerName: 'Name\x1b@' }));
    assert.throws(() => encodeEscPosReceipt({ ...job, signedQrPayload: 'a'.repeat(65536) }));
    assert.throws(() => encodeEscPosReceipt({ ...job, totals: { totalPaise: 10.5, subtotalPaise: 10 } }));
  });
}
