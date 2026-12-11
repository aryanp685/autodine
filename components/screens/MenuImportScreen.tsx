'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState, useTransition } from 'react';
import { SignInPrompt } from '@/components/SignInPrompt';
import { attachImportPhotosAction, type CropUpload } from '@/app/(staff)/dashboard/menus/import-actions';
import { createImportPairAction } from '@/app/(staff)/dashboard/menus/brand-actions';
import { BrandReview, brandStateToDraft, type BrandReviewState } from '@/components/screens/BrandReview';
import { DesignChooser } from '@/components/screens/DesignChooser';
import { designCandidates, type DesignId } from '@/lib/branding/designs';
import { ImportShowcase } from '@/components/screens/ImportShowcase';
import { PhotoImportPanel, type PhotoDraft } from '@/components/PhotoImportPanel';
import { TextImportPanel } from '@/components/TextImportPanel';
import { cropFromImage } from '@/lib/import/crop';
import {
  MAX_PHOTO_CROP_BYTES,
  MAX_PHOTO_CROPS_PER_ACTION,
  MAX_PHOTO_CROPS_PER_IMPORT,
} from '@/lib/import/photo-upload-limits';
import { generateAttemptUuid } from '@/lib/order-recovery';
import type { OutletBar } from '@/lib/outlets';
import { Card, Notice, OwnerPage, btn } from '@/components/owner/chrome';
import { OpsSurface } from '@/components/owner/OpsSurface';
import { KpiIcon, KpiWave } from '@/components/owner/KpiGlyph';

/**
 * The menu import journey: add a menu, check it, optionally choose a design,
 * then publish the saved draft from the menu editor.
 *
 * Two readers feed one draft slot each — a photo read and a text read — and
 * the screen keeps them apart until one is explicitly the active source. They
 * used to share a single slot, so clearing the textarea silently threw away a
 * photo that had already been read while its upload stayed attached.
 *
 * No menu or live-brand state is written until the one Save. Picking a photo
 * may persist it as a private Brand Studio source for later review; the Save
 * itself writes a DRAFT, leaving the live menu untouched until publish in the
 * editor, which is why the last step stays dashed here.
 */
const STEPS = [
  { label: 'Add Menu', sub: 'Upload or import' },
  { label: 'Review', sub: 'Check dishes & brand' },
  { label: 'Choose Design', sub: 'Optional style' },
  { label: 'Publish later', sub: 'From the menu editor' },
];

/** Which reader produced the draft the screen is showing. */
type ImportSource = 'photo' | 'text';

const BENEFITS = [
  {
    title: 'Auto Extract Menu',
    sub: 'Dishes, prices & categories',
    icon: (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4">
        <path
          d="M11 2L4 11h4l-1 7 7-10h-4l1-6z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    title: 'Detect Your Brand',
    sub: 'Logo, colours & style',
    icon: (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4">
        <path
          d="M10 2l7 3.5-7 3.5-7-3.5L10 2zM3 9.5l7 3.5 7-3.5M3 13l7 3.5 7-3.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    title: 'Get 2 Design Options',
    sub: 'Branded storefront styles',
    icon: (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4">
        <rect x="2.5" y="4" width="9" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        <rect x="8.5" y="6.5" width="9" height="9.5" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    title: 'Publish when ready',
    sub: 'Review the draft in your menu editor',
    icon: (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4">
        <path
          d="M2.5 9.5L17 3l-4.5 14.5-3-6-7-2z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
];

export function MenuImportScreen({
  outlet,
  role,
  blocked,
  canSaveDraft: canSaveDraftAllowed,
  writeBlockedByPlan = false,
  planAccessUnknown = false,
  planLocked = false,
  visionEnabled = false,
}: {
  outlet?: OutletBar | null;
  /** owner/manager can write; anyone else can read this screen and not save. */
  role?: string;
  blocked?: 'signed-out' | 'no-membership';
  /** True only when this account's entitlement and role both permit writes. */
  canSaveDraft?: boolean;
  /** This owner/manager's account is read-only because the trial/paid period ended. */
  writeBlockedByPlan?: boolean;
  /** The entitlement read failed, so plan access could not be confirmed safely. */
  planAccessUnknown?: boolean;
  /**
   * The account's plan does not carry `import` (Starter). The form is not
   * shown at all: a screen that invites work the server will refuse is the
   * same lie as a price the database does not charge.
   */
  planLocked?: boolean;
  /** Does this deployment have a vision key for the optional photo path? */
  visionEnabled?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [writing, startWriting] = useTransition();

  const canUseImport = !blocked && (role === 'owner' || role === 'manager');
  const canSaveDraft = canSaveDraftAllowed ?? canUseImport;
  const readOnlyMessage = planAccessUnknown
    ? 'We could not confirm this account’s plan access. Refresh this page before trying to save.'
    : writeBlockedByPlan
      ? 'This plan is read-only. You can preview the import, but renew the plan before saving a draft.'
      : 'Only an owner or manager can save a menu draft.';
  const photoReadOnlyMessage =
    role !== 'owner' && role !== 'manager'
      ? 'Only an owner or manager can read a photo menu.'
      : planAccessUnknown
        ? 'We could not confirm this account’s plan access. Refresh the page before reading a photo.'
        : 'Photo reading is not available for this account.';

  /* The stable import identifier: the menu draft and the brand draft share
     it, and a repeated Create finds the same pair instead of doubling it. */
  const [importId] = useState(() => generateAttemptUuid());
  const [menuFile, setMenuFile] = useState<File | null>(null);
  const [brandState, setBrandState] = useState<BrandReviewState | null>(null);
  /**
   * One slot per reader, so a text read cannot throw away a photo read (or the
   * other way round). `lastSource` remembers which reader produced the newest
   * draft; the screen falls back to the other slot when that one is cleared.
   */
  const [drafts, setDrafts] = useState<{ photo: PhotoDraft | null; text: PhotoDraft | null }>({
    photo: null,
    text: null,
  });
  const [lastSource, setLastSource] = useState<ImportSource | null>(null);
  /**
   * The chosen storefront design — step 3. Optional on purpose: with no pick
   * the save keeps the extracted style exactly as it always has.
   */
  const [designPick, setDesignPick] = useState<DesignId | null>(null);

  /**
   * One stable callback per reader, and a setter that bails on no change.
   *
   * The readers report their draft through an effect that depends on this
   * prop. A callback built inline here is a new identity on every render, so
   * the effect re-fired on every render, wrote the same draft back into state
   * and re-rendered -- a loop with no idle frame. That loop is what made this
   * screen feel stuck, and it is why no other screen opened afterwards: the
   * router never got a commit to start the next route in.
   */
  const receiveDraft = useCallback((source: ImportSource, next: PhotoDraft | null) => {
    setDrafts((current) => (current[source] === next ? current : { ...current, [source]: next }));
    if (next) setLastSource(source);
  }, []);
  const receivePhotoDraft = useCallback(
    (next: PhotoDraft | null) => receiveDraft('photo', next),
    [receiveDraft],
  );
  const receiveTextDraft = useCallback(
    (next: PhotoDraft | null) => receiveDraft('text', next),
    [receiveDraft],
  );

  const activeSource: ImportSource | null =
    lastSource && drafts[lastSource]
      ? lastSource
      : drafts.photo
        ? 'photo'
        : drafts.text
          ? 'text'
          : null;
  const photoDraft = activeSource ? drafts[activeSource] : null;
  const otherSource: ImportSource | null = activeSource
    ? activeSource === 'photo'
      ? 'text'
      : 'photo'
    : null;
  const spareDraft = otherSource ? drafts[otherSource] : null;

  const designs = designCandidates(brandState?.theme ?? null);
  const chosenDesign = designs.find((design) => design.id === designPick) ?? null;

  /* The real extracted rows, for the design previews: the same names and
     prices the save will write. */
  const previewDishes = photoDraft
    ? photoDraft.payload.categories.flatMap((category) =>
        category.items.map((item) => ({
          category: category.name,
          name: item.name,
          pricePaise: item.pricePaise,
        }))
      )
    : [];

  /* Counted from the payload on screen, not from a flag a reader set: a dish
     with no usable price is the one thing that stops the save, so the number
     the owner sees has to come from the rows themselves. */
  const saveCount = previewDishes.length;
  const categoryCount = photoDraft?.payload.categories.length ?? 0;
  const unpricedCount = previewDishes.filter((dish) => !(dish.pricePaise > 0)).length;
  const unnamedCount = previewDishes.filter((dish) => dish.name.trim() === '').length;
  const readCategories = photoDraft
    ? photoDraft.payload.categories.map((category) => ({
        name: category.name,
        count: category.items.length,
      }))
    : [];

  /*
   * The one save, below the brand review on purpose: whatever the owner
   * checked — dishes and brand style — goes in together, as one draft. Dish
   * photos are cropped after the menu exists and may fail without losing the
   * import.
   */
  function saveImport() {
    setError(null);
    if (!photoDraft) return;
    if (saveCount === 0) {
      setError('Keep at least one dish in the draft before saving.');
      return;
    }
    if (unnamedCount > 0) {
      setError(
        `${unnamedCount} dish${unnamedCount === 1 ? ' needs' : 'es need'} a name. Type one in the draft, or remove the dish before saving.`,
      );
      return;
    }
    if (unpricedCount > 0) {
      setError(
        `${unpricedCount} dish${unpricedCount === 1 ? ' has' : 'es have'} no valid price. Type one in the draft, or remove the dish before saving.`,
      );
      return;
    }

    startWriting(async () => {
      try {
        // The pair: menu draft AND brand draft, one import id. A failure in the
        // brand half rolls the menu half back (createImportPairAction). A
        // chosen design replaces the auto-resolved style in that same draft.
        const brand = brandState ? brandStateToDraft(brandState, importId) : null;
        const brandDraft = chosenDesign
          ? { ...(brand ?? { importId }), theme: chosenDesign.theme }
          : (brand ?? { importId });
        const result = await createImportPairAction({
          menu: { ...photoDraft.payload, importId },
          brand: brandDraft,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }

        let photoNote = '';
        const allCrops = photoDraft.crops;
        if (allCrops.length > 0 && photoDraft.file) {
          if (photoDraft.file.type === 'application/pdf') {
            // Honest limit, said out loud: a PDF is read for dishes and
            // prices, but dish photos are cropped from images only.
            photoNote = ' Dish photos were not copied from the PDF — add them by hand in the editor.';
          } else {
            // Keep optional crop work bounded and each Server Action request
            // comfortably below hosted request-body limits.
            const crops = allCrops.slice(0, MAX_PHOTO_CROPS_PER_IMPORT);
            const notAttempted = Math.max(0, allCrops.length - crops.length);
            const ready: CropUpload[] = [];
            for (const crop of crops) {
              try {
                const cut = await cropFromImage(photoDraft.file, crop.box);
                if (cut && cut.bytes <= MAX_PHOTO_CROP_BYTES) {
                  ready.push({
                    categoryIndex: crop.categoryIndex,
                    itemIndex: crop.itemIndex,
                    dataUrl: cut.dataUrl,
                  });
                }
              } catch {
                // A bad image decoder must not turn a completed menu save into
                // a false "nothing was changed" error.
              }
            }

            let serverSkipped = 0;
            const skippedNames: string[] = [];
            let attachError: string | null = null;
            for (let offset = 0; offset < ready.length; offset += MAX_PHOTO_CROPS_PER_ACTION) {
              const batch = ready.slice(offset, offset + MAX_PHOTO_CROPS_PER_ACTION);
              try {
                const attached = await attachImportPhotosAction(result.menuId, batch);
                if (!attached.ok) {
                  attachError = attached.error;
                  break;
                }
                serverSkipped += attached.skipped;
                for (const name of attached.skippedNames) {
                  if (skippedNames.length < 3) skippedNames.push(name);
                }
              } catch {
                // The menu and brand drafts already exist. A rejected photo
                // action is an optional-asset failure, not a failed save.
                attachError = 'The photo upload did not finish';
                break;
              }
            }

            const cropSkipped = crops.length - ready.length + notAttempted;
            const skipped = cropSkipped + serverSkipped;
            if (attachError) {
              photoNote = ` Some dish photos may not have copied (${attachError}) — check the draft and add any missing photos in the editor.`;
            } else if (skipped > 0) {
              const names = skippedNames.length > 0 ? ` (${skippedNames.join(', ')})` : '';
              photoNote = ` ${skipped} dish photo${skipped === 1 ? '' : 's'} could not be copied${names} — add them by hand in the editor.`;
            }
          }
        }

        router.push(
          `/dashboard/menus?menu=${result.menuId}&notice=${encodeURIComponent(
            `Draft imported with ${result.items} dish${result.items === 1 ? '' : 'es'}.${photoNote} Check it, then publish when you are ready.`,
          )}`,
        );
      } catch {
        // A thrown server action must not leave the Save button stuck —
        // blocked buttons with a draft that never arrived is the bug class
        // this catch prevents.
        setError('We could not confirm whether the menu and brand draft were saved. Check the menu board before retrying.');
      }
    });
  }

  if (planLocked) {
    return (
      <OwnerPage active="import" outlet={outlet}>
        <OpsSurface>
          <section className="mx-auto mt-6 max-w-xl" aria-label="Import a menu">
            <Notice tone="accent" label="Professional and Business">
              Reading a menu from a photo or a paste is not on the Starter plan. Your menu board, categories and
              dishes are all yours to edit on Starter; to bring in a whole card at once, change plan under
              Subscription.
            </Notice>
            <div className="mt-4">
              <Link href="/dashboard/menus" className="import-back">
                Back to the menu board
              </Link>
            </div>
          </section>
        </OpsSurface>
      </OwnerPage>
    );
  }

  return (
    <OwnerPage active="import" outlet={outlet}>
      <OpsSurface>
      {/* The masthead on the same tokens as Overview, Orders, Kitchen and the
          menu board, with the menu-to-storefront showcase beside it. The
          showcase is a demonstration on design-system tokens — flat paper. */}
      <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.85fr)] xl:items-center">
        <div className="min-w-0">
          <header className="overview-welcome menu-hero import-hero">
            <div className="overview-welcome-copy">
              <p className="overview-eyebrow">
                <span aria-hidden="true" />
                Menu · {activeSource ? 'Import · review' : 'Import'}
              </p>
              <h1>
                Import a menu<span className="import-hero-dot">.</span>
              </h1>
              <div className="overview-actions">
                <Link href="/dashboard/menus" className="import-back">
                  <svg aria-hidden="true" viewBox="0 0 12 12" fill="none">
                    <path
                      d="M7.5 2.5L4 6l3.5 3.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Back to the menu board
                </Link>
                {photoDraft && canSaveDraft ? (
                  <a href="#import-save" className={btn('solid', 'sm')}>
                    Review and save {saveCount} dish{saveCount === 1 ? '' : 'es'}
                  </a>
                ) : null}
              </div>
            </div>
          </header>

          {/* The journey so far, from real state only: publish stays dashed
              because it happens on the menu draft, in the editor. */}
          {!blocked && (
            <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5" data-import-steps>
              {STEPS.map((step, index) => {
                /* Read off real state: a draft makes step 1 done, the design
                   pick closes step 2 and 3, and publishing stays dashed
                   because it happens on the draft, in the editor. */
                const state =
                  index === 3
                    ? 'upcoming'
                    : !photoDraft
                      ? index === 0
                        ? 'active'
                        : 'todo'
                      : index === 0
                        ? 'done'
                        : index === 1
                          ? designPick
                            ? 'done'
                            : 'active'
                          : designPick
                            ? 'done'
                            : 'todo';
                return (
                  <li key={step.label} className="flex min-w-0 items-center gap-1">
                    <span
                      data-step={state}
                      aria-current={state === 'active' ? 'step' : undefined}
                      className={[
                        'flex w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-[var(--p-shadow-1)] sm:w-auto',
                        state === 'active'
                          ? 'border-[var(--p-accent)] bg-[var(--p-accent)] font-semibold text-onink'
                          : state === 'done'
                            ? 'border-[var(--p-live)] bg-[var(--p-live)] text-onink'
                            : state === 'todo'
                              ? 'border-hair bg-card text-gink'
                              : 'border-dashed border-hair bg-card text-gink-28 shadow-none',
                      ].join(' ')}
                    >
                      <span
                        aria-hidden="true"
                        className={[
                          'grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold',
                          state === 'active'
                            ? 'bg-onink text-[var(--p-accent)]'
                            : state === 'done'
                              ? 'bg-onink text-gink'
                              : 'bg-gink-07 text-gink-46',
                        ].join(' ')}
                      >
                        {index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[11.5px] leading-tight">{step.label}</span>
                        <span
                          className={[
                            'hidden truncate text-[10px] leading-tight sm:block',
                            state === 'active'
                              ? 'text-onink'
                              : state === 'done'
                                ? 'text-onink-64'
                                : 'text-gink-46',
                          ].join(' ')}
                        >
                          {step.sub}
                        </span>
                      </span>
                    </span>
                    {index < STEPS.length - 1 ? (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 12 12"
                        fill="none"
                        className="hidden size-3 shrink-0 text-gink-28 sm:block"
                      >
                        <path
                          d="M4 2.5L7.5 6L4 9.5"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="import-showcase-frame min-w-0">
          <ImportShowcase />
        </div>
      </div>

      {blocked && <SignInPrompt reason={blocked} screen="menu import" />}

      {!blocked && (
        <section aria-label="Import at a glance" className="ledger-stats counter-stats mt-5">
          <div className="ledger-stat counter-stat" data-tone={photoDraft ? 'accent' : 'ink'}>
            <div className="staff-kpi-row">
              <KpiIcon name="upload" tone="forest" />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Source</span>
                <strong className="ledger-stat-value">
                  {activeSource === 'photo' ? 'Photo' : activeSource === 'text' ? 'Paste' : 'Not read'}
                </strong>
              </div>
            </div>
            <KpiWave tone="green" variant="a" id="imp-wave-src" />
          </div>
          <div className="ledger-stat counter-stat" data-tone="ink">
            <div className="staff-kpi-row">
              <KpiIcon name="list" tone="orange" />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Dishes read</span>
                <strong className="ledger-stat-value">{photoDraft ? saveCount : '—'}</strong>
                {photoDraft ? (
                  <span className="ledger-stat-note">
                    {categoryCount} categor{categoryCount === 1 ? 'y' : 'ies'}
                  </span>
                ) : null}
              </div>
            </div>
            <KpiWave tone="orange" variant="b" id="imp-wave-dishes" />
          </div>
          <div className="ledger-stat counter-stat" data-tone={unpricedCount > 0 ? 'due' : 'calm'}>
            <div className="staff-kpi-row">
              <KpiIcon name="check" tone={unpricedCount > 0 ? 'due' : 'pine'} />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Prices</span>
                <strong className="ledger-stat-value">
                  {!photoDraft ? '—' : unpricedCount > 0 ? `${unpricedCount} to fix` : 'All priced'}
                </strong>
              </div>
            </div>
            <KpiWave tone="green" variant="c" id="imp-wave-prices" />
          </div>
          <div className="ledger-stat counter-stat" data-tone={designPick ? 'accent' : 'ink'}>
            <div className="staff-kpi-row">
              <KpiIcon name="palette" tone="orange" />
              <div className="staff-kpi-body">
                <span className="ledger-stat-label">Design</span>
                <strong className="ledger-stat-value">{chosenDesign ? chosenDesign.name : 'Not picked'}</strong>
              </div>
            </div>
            <KpiWave tone="orange" variant="d" id="imp-wave-design" />
          </div>
        </section>
      )}

      {!blocked && (
        <section className="import-block" aria-labelledby="import-source-head">
          <div className="import-block-head">
            <h2 id="import-source-head">Add your menu</h2>
            {spareDraft ? (
              <p className="import-block-note">The other read is kept, not thrown away.</p>
            ) : null}
          </div>

          <div className="import-sources" data-active-source={activeSource ?? 'none'}>
            {visionEnabled && (
              <PhotoImportPanel
                canWrite={canUseImport && !planAccessUnknown}
                readOnlyMessage={photoReadOnlyMessage}
                onFileChange={setMenuFile}
                onDraftChange={receivePhotoDraft}
              />
            )}
            <TextImportPanel
              canWrite={canSaveDraft}
              active={activeSource === 'text'}
              readOnlyMessage={readOnlyMessage}
              onDraftChange={receiveTextDraft}
            />
          </div>
        </section>
      )}

      {/* What the save will write, from the rows themselves — the owner should
          not have to press Save to find out what was read. */}
      {photoDraft && (
        <Card className="import-draft">
          <div className="import-draft-head">
            <div className="min-w-0">
              <p className="import-draft-kicker">
                <span aria-hidden="true" />
                Draft from {activeSource === 'photo' ? 'your photo' : 'your paste'}
              </p>
              <h2 className="import-draft-title">
                {saveCount} dish{saveCount === 1 ? '' : 'es'} · {categoryCount}{' '}
                categor{categoryCount === 1 ? 'y' : 'ies'}
              </h2>
            </div>
            <span className={unpricedCount > 0 || unnamedCount > 0 || saveCount === 0 ? 'import-draft-flag is-due' : 'import-draft-flag'}>
              {unnamedCount > 0
                ? `${unnamedCount} need a name`
                : unpricedCount > 0
                  ? `${unpricedCount} need a price`
                  : saveCount === 0
                    ? 'Keep a dish to save'
                    : 'Ready to save'}
            </span>
          </div>
          <ul className="import-draft-cats">
            {readCategories.map((category) => (
              <li key={category.name}>
                <span className="import-draft-cat-name">{category.name}</span>
                <span className="import-draft-cat-count">{category.count}</span>
              </li>
            ))}
          </ul>
          <p className="import-draft-foot">
            {activeSource === 'photo'
              ? 'Dish photos are cropped from this upload after the menu exists.'
              : 'Prices were read as printed; unclear lines are listed under the paste box.'}
          </p>
        </Card>
      )}

      {/* The brand half of the import. Independent extraction, independent
          review — one Create writes both drafts. */}
      <BrandReview
        enabled={visionEnabled}
        canWrite={canUseImport}
        canRead={canUseImport && !planAccessUnknown}
        readOnlyMessage={photoReadOnlyMessage}
        existingName={outlet?.outlets.find((o) => o.id === outlet.activeId)?.name ?? ''}
        file={menuFile}
        onStateChange={(state) => setBrandState((current) => (current === state ? current : state))}
      />

      {/* Step 3: the storefront design — real previews of the real draft,
          painted by the same pipeline the guest menu uses. Optional: with no
          pick, the save keeps the extracted style. Read-only accounts still
          see the previews, with the picks disabled. */}
      {!blocked && photoDraft && (
        <DesignChooser
          designs={designs}
          selectedId={designPick}
          onSelect={setDesignPick}
          disabled={!canSaveDraft}
          name={
            brandState?.name ??
            outlet?.outlets.find((o) => o.id === outlet.activeId)?.name ??
            'Your restaurant'
          }
          logoUrl={brandState?.logoUrl ?? null}
          bannerUrl={brandState?.bannerUrl ?? null}
          dishes={previewDishes}
        />
      )}

      {/* The one save. Below the brand review on purpose: dishes and brand
          style go in together. Its own failure shows here, next to the button
          that failed, not a screen above it. */}
      {!blocked && canSaveDraft && photoDraft && (
        <Card className="mt-4" >
          <div className="import-save" id="import-save">
            <div className="import-save-copy">
              <h2 className="import-save-title">Save the draft</h2>
              <p className="import-save-note">
                {saveCount} dish{saveCount === 1 ? '' : 'es'} and the brand style save together as
                one draft{chosenDesign ? ` wearing ${chosenDesign.name}` : ''}. Your live menu is
                untouched — publish it from the editor when you are happy.
              </p>
            </div>
            <div className="import-save-actions">
              <button
                type="button"
                className={btn('solid')}
                onClick={saveImport}
                disabled={writing || saveCount === 0 || unpricedCount > 0 || unnamedCount > 0}
              >
                {writing ? 'Saving…' : `Save ${saveCount} dish${saveCount === 1 ? '' : 'es'} as a draft`}
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="import-save-error">
              {error}
            </p>
          )}
        </Card>
      )}

      {!blocked && !canSaveDraft && (
        <Notice tone="plain" label={planAccessUnknown ? 'Plan access unavailable' : 'Read-only account'}>
          {planAccessUnknown ? (
            <>We could not confirm this account’s plan access. Refresh the page; no plan was inferred, and saving stays disabled until access can be checked.</>
          ) : writeBlockedByPlan ? (
            <>
              Your trial or paid period has ended, so this account is read-only. You can still read a
              menu and preview the designs; renew or choose a plan under Subscription to save a draft.
            </>
          ) : (
            <>
              You can read a menu and preview the designs here. Saving a draft needs an owner or
              manager sign-in.
            </>
          )}
        </Notice>
      )}

      {/* What this journey does, in four lines — the page-end summary, after
          the actions instead of in their way. */}
      <section
        aria-label="What the import does"
        className="mt-6 grid gap-x-6 gap-y-4 border-t border-hair pt-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {BENEFITS.map((benefit) => (
          <div key={benefit.title} className="flex min-w-0 items-start gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-[var(--p-accent-deep)]"
            >
              {benefit.icon}
            </span>
            <div className="min-w-0">
              <p className="m-0 text-[13px] leading-[1.3] font-semibold text-gink">{benefit.title}</p>
              <p className="m-0 mt-0.5 text-[11.5px] leading-[1.4] text-gink-46">{benefit.sub}</p>
            </div>
          </div>
        ))}
      </section>
      </OpsSurface>
    </OwnerPage>
  );
}
