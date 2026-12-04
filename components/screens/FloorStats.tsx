'use client';

/**
 * The floor at a glance.
 *
 * Three of these are read-only counts. The fourth is the one an owner acts on:
 * a table nobody can scan into is the reason they opened this screen, so the
 * tile narrows the board below to exactly those tables. It talks to the board
 * through one DOM event, because the two sit on opposite sides of the on-site
 * code plate and neither should own the other's state. It deliberately does not
 * scroll: the page jump slid the screen's own heading under the sticky bar.
 */
import type { FloorFilterKey } from '@/lib/floor-filter';
import { KpiIcon, KpiWave } from '@/components/owner/KpiGlyph';

export function FloorStats({
  total,
  live,
  needsAttention,
  off,
}: {
  total: number;
  live: number;
  needsAttention: number;
  off: number;
}) {
  function showAttention() {
    document.dispatchEvent(
      new CustomEvent<FloorFilterKey>('floor:filter', { detail: 'attention' }),
    );
  }

  return (
    <section aria-label="The floor at a glance" className="ledger-stats counter-stats">
      <div className="ledger-stat counter-stat">
        <div className="staff-kpi-row">
          <KpiIcon name="table" tone="forest" />
          <div className="staff-kpi-body">
            <span className="ledger-stat-label">Tables</span>
            <span className="ledger-stat-value tnum">{total}</span>
          </div>
        </div>
        <KpiWave tone="green" variant="a" id="tbl-wave-total" />
      </div>
      <div className="ledger-stat counter-stat" data-tone="calm">
        <div className="staff-kpi-row">
          <KpiIcon name="check" tone="pine" />
          <div className="staff-kpi-body">
            <span className="ledger-stat-label">Taking orders</span>
            <span className="ledger-stat-value tnum">{live}</span>
          </div>
        </div>
        <KpiWave tone="green" variant="b" id="tbl-wave-live" />
      </div>
      {/* A button, because this count is the one with something to do about it.
          The spoken name carries the whole sentence with no comma-free reading
          order to guess at. */}
      <button
        type="button"
        onClick={showAttention}
        aria-label={`Needs attention, ${needsAttention} of ${total} tables`}
        className="ledger-stat counter-stat floor-stat-button"
        data-tone={needsAttention > 0 ? 'due' : undefined}
      >
        <div className="staff-kpi-row">
          <KpiIcon name="alert" tone={needsAttention > 0 ? 'due' : 'orange'} />
          <div className="staff-kpi-body">
            <span className="ledger-stat-label">Needs attention</span>
            <span className="ledger-stat-value tnum">{needsAttention}</span>
          </div>
        </div>
        <KpiWave tone="orange" variant="c" id="tbl-wave-attn" />
      </button>
      <div className="ledger-stat counter-stat">
        <div className="staff-kpi-row">
          <KpiIcon name="powerOff" tone="orange" />
          <div className="staff-kpi-body">
            <span className="ledger-stat-label">Switched off</span>
            <span className="ledger-stat-value tnum">{off}</span>
          </div>
        </div>
        <KpiWave tone="orange" variant="d" id="tbl-wave-off" />
      </div>
    </section>
  );
}
