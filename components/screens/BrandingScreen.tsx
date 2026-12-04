import Link from 'next/link';
import Image from 'next/image';
import { SignInPrompt } from '@/components/SignInPrompt';
import { MenuIdentity } from '@/components/MenuIdentity';
import { PromoBannerCarousel } from '@/components/PromoBannerCarousel';
import { StorefrontDesignPicker } from '@/components/StorefrontDesignPicker';
import type { OutletBar } from '@/lib/outlets';
import type { BrandingScreenData } from '@/lib/db/branding-screen';
import { MAX_PROMO_BANNERS, PROMO_SUBTITLE_MAX, PROMO_TITLE_MAX } from '@/lib/branding/promo-banners';
import { guestBrandStyle } from '@/lib/branding/guest-theme';
import {
  movePromoBannerAction,
  removeBannerAction,
  removeLogoAction,
  removePromoBannerAction,
  uploadBannerAction,
  uploadLogoAction,
  uploadPromoBannerAction,
} from '@/app/(staff)/dashboard/branding/actions';
import {
  updateAnnouncementAction,
  updateOrderingStatusAction,
  rollbackPublishFormAction,
} from '@/app/(staff)/dashboard/menus/brand-actions';
import { inr } from '@/lib/demo-data';
import {
  BtnLink,
  Card,
  Field,
  Notice,
  OwnerPage,
  Panel,
  SectionHead,
  Tag,
  btn,
  inputClass,
} from '@/components/owner/chrome';
import { SubmitButton } from '@/components/owner/SubmitButton';
import { OpsSurface } from '@/components/owner/OpsSurface';
import { ImagePick } from '@/components/owner/ImagePick';
import { CopyButton } from '@/components/CopyButton';
import { BrandMark } from '@/components/BrandMark';

/**
 * Menu branding.
 *
 * WHAT THIS SCREEN IS FOR
 *
 * A guest's first two seconds on the menu are spent deciding whether this is
 * the restaurant they sat down in. The name, a mark and a photograph are what
 * answer that. Nothing here changes the layout or the colours -- the menu is
 * shared and stays shared, and every restaurant's guests see the same design
 * (lib/branding/palette.ts, guestAccentStyle) -- so the whole task is three
 * decisions: mark, banner, and checking the result.
 *
 * WHAT THE AUDIT FOUND (2026-10-24)
 *
 *   - Four hand-drawn callouts (failed save, saved, no database, read-only) in
 *     the same three reds the rest of the product had already replaced with the
 *     kit's Notice.
 *   - The screen's PRIMARY control was a `rounded-full h-8` pill: a status
 *     shape at a height nothing else on the surface uses, next to a rectangular
 *     Upload button on the same line. Fixed in owner/ImagePick.tsx.
 *   - Two buttons both called "Upload", on the same page, writing two different
 *     things.
 *   - `slug` was loaded by the data loader and never used, so the screen
 *     promised "this is what they see" with no way to reach what they see. It
 *     now offers the real guest menu, in a new tab.
 *   - The preview's dish rows ended in a copper circle with a "+" in it:
 *     pixel-for-pixel the guest menu's add button, and not a control. The row
 *     is now explicitly inert and says so once.
 *
 * THE ACCENT PICKER IS GONE, AND WHY
 *
 * It used to sit here, with six swatches and a Save button, and it repainted
 * the guest menu. When the guest flow became one design for every customer
 * that control stopped doing anything visible -- a colour an owner could
 * choose, save, and never see. A control that changes nothing is worse than no
 * control: it costs a decision and returns a lie. `restaurants.accent` still
 * holds the old value, untouched, in case per-restaurant theming ever becomes
 * a product decision rather than a side effect of plumbing.
 *
 * THE PREVIEW IS THE REAL HEADER
 *
 * The panel at the bottom renders `MenuIdentity`, the exact component the
 * guest menu renders, with this restaurant's data. It is not a mockup, so it
 * cannot drift from the product -- and it is the reason the screen can promise
 * "this is what they see" without a second implementation to maintain.
 *
 * WHY EVERY CONTROL IS A FORM
 *
 * These are server actions posting FormData with a File. They work with
 * JavaScript disabled, they cannot be replayed from a stale render, and the
 * restaurant id never travels in the payload -- it comes from the session on
 * the server (see lib/db/staff.ts).
 */
export function BrandingScreen({
  data,
  outlet,
  error,
  notice,
}: {
  data: BrandingScreenData | null;
  outlet?: OutletBar | null;
  error?: string;
  notice?: string;
}) {
  if (data?.blocked) {
    return (
      <OwnerPage active="branding" outlet={outlet}>
  <OpsSurface>
        <SignInPrompt reason={data.blocked} screen="branding screen" />
  </OpsSurface>
      </OwnerPage>
    );
  }

  const live = Boolean(data);
  const canEdit = Boolean(data?.canEdit);
  const disabled = !live || !canEdit;
  const name = data?.name || 'Your restaurant';

  // The real guest page for this restaurant. Built from the loaded slug, never
  // from a query string on this side -- and `data.slug` only exists when the
  // caller has a restaurant of their own.
  const guestMenuHref = live && data?.slug ? `/menu?s=${encodeURIComponent(data.slug)}` : null;

  // The glance strip reads the same rows the panels below edit, so a stat can
  // never promise something its control contradicts.
  const currentDesign = data?.designs.find((d) => d.id === data.currentDesignId) ?? null;
  const designLabel = currentDesign?.name ?? 'Your own';
  const storefrontCount = Math.max(data?.storefronts.length ?? 0, live ? 1 : 0);
  const promoBanners = data?.promoBanners ?? [];
  const promoDisabled = disabled || Boolean(data?.promoBannersUnavailable);

  return (
    <OwnerPage active="branding" outlet={outlet}>
      <OpsSurface>
      <header className="overview-welcome counter-hero branding-hero">
        <div className="overview-welcome-copy">
          <p className="overview-eyebrow">
            <span aria-hidden="true" />
            {live ? 'Branding · guest storefront' : 'Branding · preview'}
          </p>
          <h1>{name}</h1>
          <p className="overview-intro">
            Your mark, banner and design are the first two seconds of the guest menu. Set them
            here once — every storefront of this restaurant wears them.
          </p>
          <div className="overview-actions">
            {guestMenuHref ? (
              <a
                href={guestMenuHref}
                target="_blank"
                rel="noreferrer"
                className="branding-open"
              >
                Open guest menu
              </a>
            ) : null}
            {live ? (
              <BtnLink href="/dashboard/branding/preview" tone="solid" size="md">
                Preview as a guest
              </BtnLink>
            ) : null}
          </div>
          <p className="counter-brand">
            <BrandMark size={16} />
            <span>AutoDine · Menu branding</span>
            {!live ? <em>· nothing can save</em> : null}
          </p>
        </div>
        {/* Each line under the address says what it is. A bare tagline sitting
            under a URL reads as leftover placeholder text, and a capped
            "GUESTS CAN ORDER" hides the part the owner actually needs: that
            payment stays at the counter. */}
        <div className="overview-clock branding-clock">
          <span className="overview-clock-label">The storefront</span>
          <strong className="tnum">{`/menu?s=${data?.slug || 'your-address'}`}</strong>
          <dl className="branding-facts">
            <div>
              <dt>Tagline</dt>
              <dd>
                {data?.tagline ? data.tagline : 'Not set yet — the menu shows your name alone.'}
              </dd>
            </div>
            <div>
              <dt>Ordering</dt>
              <dd>
                {live
                  ? data?.orderingOpen !== false
                    ? 'Open — guests order from the QR and pay at the counter.'
                    : 'Closed — guests see the menu, new orders are blocked.'
                  : 'Preview only — guests order from the QR and pay at the counter. Nothing saves yet.'}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {live ? (
        <section aria-label="Branding at a glance" className="ledger-stats counter-stats">
          <div
            className="ledger-stat counter-stat"
            data-tone={data?.orderingOpen ? 'calm' : 'accent'}
          >
            <span className="ledger-stat-label">Ordering</span>
            <strong className="ledger-stat-value">{data?.orderingOpen ? 'Open' : 'Closed'}</strong>
            <span className="ledger-stat-note">
              {data?.orderingOpen
                ? 'guests can order right now'
                : 'guests see a closed note'}
            </span>
          </div>
          <div className="ledger-stat counter-stat" data-tone="ink">
            <span className="ledger-stat-label">Logo</span>
            <strong className="ledger-stat-value">{data?.logoUrl ? 'Set' : 'Not set'}</strong>
            <span className="ledger-stat-note">
              {data?.logoUrl ? 'beside your name on the menu' : 'your initials show for now'}
            </span>
          </div>
          <div className="ledger-stat counter-stat" data-tone="money">
            <span className="ledger-stat-label">Banner</span>
            <strong className="ledger-stat-value">{data?.bannerUrl ? 'Set' : 'Paper header'}</strong>
            <span className="ledger-stat-note">
              {data?.bannerUrl ? 'the wide photo at the top' : 'optional — paper works too'}
            </span>
          </div>
          <div className="ledger-stat counter-stat" data-tone="calm">
            <span className="ledger-stat-label">Design · {storefrontCount}</span>
            <strong className="ledger-stat-value">{designLabel}</strong>
            <span className="ledger-stat-note">
              {storefrontCount === 1 ? 'one storefront wearing it' : 'storefronts wearing it'}
            </span>
          </div>
        </section>
      ) : null}

      {error ? (
        <Notice tone="due" role="alert" label="Nothing was saved.">
          {error}
        </Notice>
      ) : null}
      {notice ? (
        <Notice tone="accent" role="status" label="Saved.">
          {notice}
        </Notice>
      ) : null}

      {!live ? (
        <Notice tone="due" label="The database is not connected.">
          There is no restaurant to brand, so these controls cannot save. Nothing here is sample
          data.
        </Notice>
      ) : null}

      {live && !canEdit ? (
        <Notice tone="plain" label={<Tag tone="neutral">{data?.role || 'staff'}</Tag>}>
          <strong className="font-semibold text-gink">Read-only for your role.</strong> Branding is
          changed by the owner or a manager.
        </Notice>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
        {/* --------------------------------------------------------------- logo
            Both asset panels have the same anatomy -- the artefact at the size a
            guest sees it, one line of copy, then the controls -- so the two sit
            side by side without one looking like an afterthought. */}
        <Panel
          title="Logo"
          meta={data?.logoUrl ? 'Set' : 'Not set'}
          bodyClassName="flex flex-1 flex-col px-4 py-4 sm:px-5"
        >
          <div className="flex items-start gap-4">
            <div className="shrink-0">
              {data?.logoUrl ? (
                <Image
                  src={data.logoUrl}
                  alt={`${name} logo`}
                  width={72}
                  height={72}
                  className="size-[72px] rounded-full object-cover ring-1 ring-hair"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid size-[72px] place-items-center rounded-full bg-paper-deep text-[20px] font-medium tracking-[-0.02em] text-gink-46"
                >
                  {initials(name)}
                </span>
              )}
            </div>
            <p className="m-0 max-w-[34ch] text-[12.5px] leading-[1.55] text-gink-46">
              In a circle beside your name on the guest menu. Square works best.
              {!data?.logoUrl ? ' Until one is uploaded, your initials show.' : ''}
            </p>
          </div>

          <div className="mt-auto flex flex-wrap items-start gap-2 pt-4">
            <ImagePick
              kind="logo"
              name="logo"
              action={uploadLogoAction}
              label="Choose a logo"
              replaceLabel="Replace logo"
              uploadLabel="Upload logo"
              hint="JPG, PNG or WebP · up to 2 MB"
              disabled={disabled}
              current={Boolean(data?.logoUrl)}
            />

            {data?.logoUrl ? (
              <form action={removeLogoAction}>
                <SubmitButton
                  tone="quiet"
                  pendingLabel="Removing…"
                  className="hover:text-[var(--p-due)]"
                  disabled={disabled}
                >
                  Remove logo
                </SubmitButton>
              </form>
            ) : null}
          </div>
        </Panel>

        {/* ------------------------------------------------------------- banner */}
        <Panel
          title="Banner"
          meta={data?.bannerUrl ? 'Set' : 'Optional'}
          bodyClassName="flex flex-1 flex-col px-4 py-4 sm:px-5"
        >
          <div className="relative aspect-[16/7] w-full overflow-hidden rounded-[var(--p-r-control)] border border-hair bg-paper-deep">
            {data?.bannerUrl ? (
              <Image
                src={data.bannerUrl}
                alt="Current banner"
                fill
                sizes="(max-width: 900px) 100vw, 520px"
                className="object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="grid size-full place-items-center px-4 text-center text-[11.5px] leading-[1.4] text-gink-46"
              >
                No banner — the header uses your paper background instead
              </span>
            )}
          </div>

          <p className="mt-2.5 max-w-[46ch] text-[12.5px] leading-[1.55] text-gink-46">
            A wide photo across the top. Optional — skip it and the header uses paper.
          </p>

          <div className="mt-auto flex flex-wrap items-start gap-2 pt-4">
            <ImagePick
              kind="banner"
              name="banner"
              action={uploadBannerAction}
              label="Choose a banner"
              replaceLabel="Replace banner"
              uploadLabel="Upload banner"
              hint="JPG, PNG or WebP · up to 4 MB · wide, at least 1200px across"
              disabled={disabled}
              current={Boolean(data?.bannerUrl)}
            />

            {data?.bannerUrl ? (
              <form action={removeBannerAction}>
                <SubmitButton
                  tone="quiet"
                  pendingLabel="Removing…"
                  className="hover:text-[var(--p-due)]"
                  disabled={disabled}
                >
                  Remove banner
                </SubmitButton>
              </form>
            ) : null}
          </div>
        </Panel>
      </div>

      {/* --------------------------------------------------- sliding banners */}
      <section aria-labelledby="branding-promo-banners" className="mt-6">
        <Panel
          title={<span id="branding-promo-banners">Sliding menu banners</span>}
          meta={`${promoBanners.length} / ${MAX_PROMO_BANNERS}`}
          bodyClassName="px-4 py-4 sm:px-5"
        >
          <p className="m-0 text-[12.5px] leading-[1.55] text-gink-46">
            Add up to {MAX_PROMO_BANNERS} custom banners (offers, combos, specials). They
            auto-slide at the top of the guest menu right after QR scan.
          </p>

          {data?.promoBannersUnavailable ? (
            <Notice tone="plain" label="Migration pending" className="mt-3 mb-0">
              Run migration <span className="font-mono text-[11.5px]">20261204010000_promo_banners.sql</span> to
              enable saving sliding banners on this database.
            </Notice>
          ) : null}

          {promoBanners.length > 0 ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {promoBanners.map((slide, i) => (
                <div
                  key={slide.id}
                  data-promo-admin-slide={slide.id}
                  className="overflow-hidden rounded-[var(--p-r-control)] border border-hair bg-paper-deep"
                >
                  <div className="relative aspect-[16/7] w-full overflow-hidden bg-paper-deep">
                    <Image
                      src={slide.imageUrl}
                      alt={slide.title ?? `Slide ${i + 1}`}
                      fill
                      sizes="(max-width: 900px) 100vw, 420px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-hair bg-card px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-gink">
                        {slide.title || `Banner ${i + 1}`}
                      </div>
                      {slide.subtitle ? (
                        <div className="truncate text-[11.5px] text-gink-46">{slide.subtitle}</div>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {promoBanners.length > 1 ? (
                        <>
                          <form action={movePromoBannerAction}>
                            <input type="hidden" name="slideId" value={slide.id} />
                            <input type="hidden" name="dir" value="prev" />
                            <button
                              type="submit"
                              disabled={promoDisabled || i === 0}
                              aria-label={`Move slide ${i + 1} earlier`}
                              className={btn('ghost', 'sm')}
                            >
                              ←
                            </button>
                          </form>
                          <form action={movePromoBannerAction}>
                            <input type="hidden" name="slideId" value={slide.id} />
                            <input type="hidden" name="dir" value="next" />
                            <button
                              type="submit"
                              disabled={promoDisabled || i === promoBanners.length - 1}
                              aria-label={`Move slide ${i + 1} later`}
                              className={btn('ghost', 'sm')}
                            >
                              →
                            </button>
                          </form>
                        </>
                      ) : null}
                      <form action={removePromoBannerAction}>
                        <input type="hidden" name="slideId" value={slide.id} />
                        <SubmitButton
                          tone="quiet"
                          size="sm"
                          pendingLabel="Removing…"
                          className="hover:text-[var(--p-due)]"
                          disabled={promoDisabled}
                        >
                          Remove
                        </SubmitButton>
                      </form>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {promoBanners.length < MAX_PROMO_BANNERS ? (
            <form
              action={uploadPromoBannerAction}
              className="mt-4 grid gap-3 rounded-[var(--p-r-control)] border border-hair bg-paper-deep p-3.5"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Banner image"
                  htmlFor="promo-banner-file"
                  hint="JPG, PNG or WebP · wide (16:7) · up to 4 MB"
                >
                  <input
                    id="promo-banner-file"
                    name="promoBanner"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    data-promo-banner-pick=""
                    disabled={promoDisabled}
                    className={inputClass}
                  />
                </Field>
                <div className="grid gap-2.5">
                  <Field
                    label="Title (optional)"
                    htmlFor="promo-banner-title"
                    hint="Leave blank if your image already has text."
                  >
                    <input
                      id="promo-banner-title"
                      name="title"
                      type="text"
                      maxLength={PROMO_TITLE_MAX}
                      placeholder="e.g. Weekend Thali Special"
                      disabled={promoDisabled}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Subtitle (optional)" htmlFor="promo-banner-subtitle">
                    <input
                      id="promo-banner-subtitle"
                      name="subtitle"
                      type="text"
                      maxLength={PROMO_SUBTITLE_MAX}
                      placeholder="e.g. Freshly cooked · Ask at your table"
                      disabled={promoDisabled}
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
              <div>
                <SubmitButton tone="solid" pendingLabel="Adding…" disabled={promoDisabled}>
                  Add slide
                </SubmitButton>
              </div>
            </form>
          ) : (
            <p className="mt-3 mb-0 text-[11.5px] text-gink-46">
              All {MAX_PROMO_BANNERS} banner slots are full. Remove a slide to add a new one.
            </p>
          )}
        </Panel>
      </section>

      {/* -------------------------------------------------------------- preview */}
      <section aria-labelledby="branding-preview" className="mt-6">
        <SectionHead
          title={<span id="branding-preview">Preview</span>}
          meta="The real header, with your data — not a mock-up"
          action={
            live ? (
              <BtnLink href="/dashboard/branding/preview" tone="ghost" size="sm">
                Open full preview
              </BtnLink>
            ) : null
          }
        />

        <Card
          className="bg-paper-deep px-4 py-6"
          /* Exactly what a guest sees: the same decider (lib/branding/
             guest-theme.ts), so the preview cannot promise something the
             menu does not do. */
          style={guestBrandStyle(data?.brand ?? null).style as React.CSSProperties}
          {...guestBrandStyle(data?.brand ?? null).attrs}
        >
          {/* A phone, at phone width. Narrower and the header wraps differently
              from the real thing; wider and it stops being a preview. */}
          <div className="mx-auto w-full max-w-[340px] overflow-hidden rounded-[var(--p-r-card)] border border-hair-strong bg-card">
            <MenuIdentity
              name={name}
              tagline={data?.tagline}
              logoUrl={data?.logoUrl}
              bannerUrl={data?.bannerUrl}
              tableLabel="Table 7"
            />
            {promoBanners.length > 0 ? (
              <div className="px-3 pt-2.5">
                <PromoBannerCarousel slides={promoBanners} autoPlay={false} compact />
              </div>
            ) : null}

            {/*
             * Inert on purpose, and marked as such.
             *
             * This block wears the guest menu's dish rows -- including the
             * copper "+" -- and none of it is a control. Without
             * `pointer-events-none` and `aria-hidden` the row is
             * pixel-for-pixel the real add button, which is the exact class of
             * fake control this product has had to remove before.
             */}
            <div aria-hidden="true" className="pointer-events-none select-none px-4 py-3">
              {(data?.sampleDishes ?? []).slice(0, 3).map((dish) => (
                <div
                  key={dish.id}
                  className="flex items-center justify-between gap-3 border-b border-hair py-2 last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-medium text-gink">{dish.name}</div>
                    <div className="text-[11.5px] text-gink-46 tabular-nums">{inr(dish.price)}</div>
                  </div>
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--p-accent)] text-[15px] leading-none text-[var(--p-on-ink)]">
                    +
                  </span>
                </div>
              ))}

              {(data?.sampleDishes ?? []).length === 0 ? (
                <p className="m-0 py-2 text-center text-[11.5px] leading-[1.5] text-gink-46">
                  Add a dish and it appears here.
                </p>
              ) : null}
            </div>
          </div>
        </Card>

        <p className="mt-2 text-[11.5px] leading-[1.55] text-gink-46">
          The real guest header. The dishes below are not tappable here — a sample.
        </p>

        {live && !data?.hasPublishedMenu ? (
          <Notice
            tone="due"
            label="Nothing is published yet."
            className="mt-3 mb-0"
            action={
              <Link href="/dashboard/menus" className={btn('ghost', 'sm')}>
                Go to Menus
              </Link>
            }
          >
            Guests still see a closed menu, so none of this is visible to them yet. Publish a menu
            when you are ready.
          </Notice>
        ) : null}
      </section>

      {/* ------------------------------------------------------------- design
          The storefront design, open for the life of the storefront — the same
          two candidates the import offered at the end of its journey, each one
          previewed with the guest's own paint functions over this restaurant's
          dishes. The apply is a draft save before the first publish and an
          instant, rollbackable switch after it. */}
      {live && data && data.designs.length > 0 && (data.hasPublishedMenu || data.hasDraft) ? (
        <section aria-labelledby="branding-design" className="mt-6">
          <SectionHead
            title={<span id="branding-design">Storefront design</span>}
            meta="Two looks, your own colours"
          />
          <div className="mt-3">
            <StorefrontDesignPicker
              designs={data.designs}
              currentDesignId={data.currentDesignId}
              name={name}
              logoUrl={data.logoUrl}
              bannerUrl={data.bannerUrl}
              dishes={data.sampleDishes.map((d) => ({
                category: d.category,
                name: d.name,
                pricePaise: d.pricePaise,
              }))}
              published={Boolean(data.hasPublishedMenu)}
              canEdit={canEdit}
            />
          </div>
        </section>
      ) : null}

      {/* -------------------------------------------------- storefront settings
          The announcement banner and the ordering status. Both are things the
          owner flips mid-service, so they sit here with the storefront, not in
          Settings among the tax rows. The address is only pointed at: it is
          edited in Settings, where its old-link warning already lives. */}
      <section aria-labelledby="branding-storefront" className="mt-6">
          <SectionHead
            title={<span id="branding-storefront">Storefront settings</span>}
            meta={live ? 'What guests read before they order' : 'Preview — nothing saves yet'}
          />
          {!live ? (
            <Notice tone="plain" label="Not connected" className="mb-3">
              These controls show where each setting lives. They stay disabled until a restaurant
              is connected, so a preview can never write over real data.
            </Notice>
          ) : null}
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Panel
              title="Guest announcement"
              meta={live ? (data?.announcement.on ? 'On the guest menu' : 'Off') : 'Preview'}
              bodyClassName="px-4 py-4"
            >
              <form action={updateAnnouncementAction} className="grid gap-3">
                <Field
                  label="What guests should know"
                  htmlFor="branding-announcement-text"
                  hint="One line at the top of the guest menu."
                >
                  <textarea
                    id="branding-announcement-text"
                    name="text"
                    rows={2}
                    maxLength={200}
                    defaultValue={data?.announcement.text ?? ''}
                    disabled={!canEdit}
                    className={`${inputClass} min-h-[72px] resize-none`}
                  />
                </Field>
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    name="on"
                    defaultChecked={data?.announcement.on ?? false}
                    disabled={!canEdit}
                    className="mt-[2px] size-4 shrink-0 accent-[var(--p-accent)]"
                  />
                  <span className="text-[12.5px] leading-[1.5] text-gink-64">
                    Show it on the guest menu. Off, the text is kept but guests see nothing.
                  </span>
                </label>
                <div>
                  <SubmitButton pendingLabel="Saving…" disabled={!canEdit} tone="solid">
                    Save banner
                  </SubmitButton>
                </div>
              </form>
            </Panel>

            <Panel
              title="Ordering status"
              meta={
                live
                  ? data?.orderingOpen
                    ? 'Open — guests can order'
                    : 'Closed — new orders are blocked'
                  : 'Preview'
              }
              bodyClassName="px-4 py-4"
            >
              <form action={updateOrderingStatusAction} className="grid gap-3">
                <fieldset className="m-0 border-0 p-0">
                  <legend className="text-[12.5px] font-medium text-gink">Is the storefront taking orders?</legend>
                  <div className="mt-2 grid gap-2">
                    <label className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="open"
                        value="open"
                        defaultChecked={data?.orderingOpen ?? true}
                        disabled={!canEdit}
                        className="mt-[3px] size-4 shrink-0 accent-[var(--p-accent)]"
                      />
                      <span className="text-[12.5px] leading-[1.5] text-gink">Open — guests can order</span>
                    </label>
                    <label className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="open"
                        value="closed"
                        defaultChecked={data ? !data.orderingOpen : false}
                        disabled={!canEdit}
                        className="mt-[3px] size-4 shrink-0 accent-[var(--p-accent)]"
                      />
                      <span className="text-[12.5px] leading-[1.5] text-gink">Closed — block new orders</span>
                    </label>
                  </div>
                </fieldset>
                <p className="m-0 text-[11.5px] leading-[1.5] text-gink-64">
                  Closed, guests see a closed note and cannot order. Orders already placed and the
                  kitchen keep running.
                </p>
                <div>
                  <SubmitButton pendingLabel="Saving…" disabled={!canEdit} tone="solid">
                    Save status
                  </SubmitButton>
                </div>
              </form>
            </Panel>
          </div>

          <Notice tone="plain" label="Storefront address" className="mt-3">
            <span className="font-mono text-[12.5px]">{`/menu?s=${data?.slug || 'your-address'}`}</span>
            {' — the guest address. Change it in '}
            <Link
              href="/dashboard/settings"
              className="font-medium text-gink underline decoration-hair-strong underline-offset-2"
            >
              Settings
            </Link>
            .
          </Notice>
        </section>

      {/* ------------------------------------------------------ your storefronts
          The chain view. One card per outlet: the guest link, the code and
          whether guests can actually use it right now. Only when the account
          really has several outlets — for the one shop, the sections above
          already are its storefront. Adding and switching outlets stays in
          Settings, where it lives; this is the read-across. */}
      {live && data && data.storefronts.length > 1 ? (
        <section aria-labelledby="branding-storefronts" className="mt-6">
          <SectionHead
            title={<span id="branding-storefronts">Your storefronts</span>}
            meta="Every outlet's guest link, code and status"
          />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {data.storefronts.map((s) => {
              const status = !s.open
                ? ({ tone: 'due', label: 'Closed' } as const)
                : !s.published
                  ? ({ tone: 'neutral', label: 'No menu published' } as const)
                  : ({ tone: 'live', label: 'Live' } as const);
              return (
                <Card key={s.id} className="px-4 py-4">
                  <div className="flex items-start gap-3.5">
                    {s.qr ? (
                      <span
                        className="block shrink-0 rounded-[8px] border border-hair bg-white p-1.5 [&>svg]:block [&>svg]:size-full"
                        style={{ width: 88, height: 88 }}
                        // Generated server-side by lib/qr.ts from a URL we
                        // build. Nothing a restaurant types reaches this
                        // string, so it is injected rather than parsed.
                        dangerouslySetInnerHTML={{ __html: s.qr }}
                      />
                    ) : (
                      <span
                        className="grid shrink-0 place-items-center rounded-[8px] border border-hair bg-paper-deep text-center text-[10.5px] leading-[1.4] text-gink-46"
                        style={{ width: 88, height: 88 }}
                      >
                        No code
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <p className="m-0 min-w-0 truncate text-[13.5px] font-semibold text-gink">
                          {s.name}
                        </p>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <Tag tone={status.tone}>{status.label}</Tag>
                          {s.isCurrent ? <Tag tone="work">Editing</Tag> : null}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <a
                          id={`storefront-url-${s.id}`}
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="min-w-0 flex-1 truncate rounded-[var(--p-r-chip)] border border-hair bg-paper-deep px-2.5 py-1.5 font-mono text-[11.5px] text-gink underline decoration-hair-strong underline-offset-2 hover:decoration-gink"
                        >
                          {`/menu?s=${s.slug}`}
                        </a>
                        <CopyButton
                          value={s.url}
                          selectId={`storefront-url-${s.id}`}
                          className={btn('ghost', 'sm')}
                        />
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          <Notice tone="plain" label="The rest lives in Settings" className="mt-3">
            Print or download a code — or add and switch outlets — in{' '}
            <Link
              href="/dashboard/settings"
              className="font-medium text-gink underline decoration-hair-strong underline-offset-2"
            >
              Settings
            </Link>
            .
          </Notice>
        </section>
      ) : null}

      {/* ------------------------------------------------------------- versions
          Publish history for the Brand Studio pair. Only shown when something
          has actually been published through it — a "restore" button over an
          empty history is a button that always fails. */}
      {data?.hasPublishHistory ? (
        <section aria-labelledby="branding-versions" className="mt-6">
          <SectionHead
            title={<span id="branding-versions">Versions</span>}
            meta="The last publish is live; the one before it can come back"
          />
          <form action={rollbackPublishFormAction} className="mt-3">
            <button type="submit" className={btn('quiet', 'sm')}>
              Restore previous menu and brand
            </button>
          </form>
        </section>
      ) : null}

      {/* ------------------------------------------------------------- the note
          One line, not a lecture: where the name lives. Everything else on
          this page is already an action. */}
      <Notice tone="plain" className="mt-4">
        Logo and banner are the top of the guest menu. Name and tagline live in{' '}
        <Link
          href="/dashboard/settings"
          className="font-medium text-gink underline decoration-hair-strong underline-offset-2"
        >
          Settings
        </Link>
        .
      </Notice>
      </OpsSurface>
    </OwnerPage>
  );
}

/** Two letters, for the placeholder before a logo exists. */
function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean).slice(0, 2);
  return words.map((w) => w[0]?.toUpperCase() ?? '').join('') || 'A';
}
