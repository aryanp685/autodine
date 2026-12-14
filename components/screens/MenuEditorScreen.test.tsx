import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * Renders the live editor -- the branch that needs a signed-in restaurant,
 * which a plain HTTP request in this sandbox cannot reach -- and asserts on
 * the markup the owner actually sees.
 *
 * The actions are stubbed because a 'use server' module cannot be imported
 * outside Next's build. What is under test is the markup: which controls
 * appear, what they say, and what state they report.
 */

const mocks = vi.hoisted(() => ({
  action: (name: string) => {
    const fn = () => {};
    Object.defineProperty(fn, 'name', { value: name });
    return fn;
  },
}));

vi.mock('@/app/(staff)/dashboard/menus/actions', () => ({
  addAddonAction: mocks.action('addAddonAction'),
  addAddonGroupAction: mocks.action('addAddonGroupAction'),
  addCategoryAction: mocks.action('addCategoryAction'),
  addItemAction: mocks.action('addItemAction'),
  bulkAddItemsAction: mocks.action('bulkAddItemsAction'),
  addPresetCategoriesAction: mocks.action('addPresetCategoriesAction'),
  addVariantAction: mocks.action('addVariantAction'),
  createMenuAction: mocks.action('createMenuAction'),
  selectMenuAction: mocks.action('selectMenuAction'),
  deleteAddonAction: mocks.action('deleteAddonAction'),
  deleteAddonGroupAction: mocks.action('deleteAddonGroupAction'),
  deleteCategoryAction: mocks.action('deleteCategoryAction'),
  deleteItemAction: mocks.action('deleteItemAction'),
  deleteVariantAction: mocks.action('deleteVariantAction'),
  generateDescriptionsAction: mocks.action('generateDescriptionsAction'),
  saveDescriptionsAction: mocks.action('saveDescriptionsAction'),
  moveCategoryAction: mocks.action('moveCategoryAction'),
  moveItemAction: mocks.action('moveItemAction'),
  publishMenuAction: mocks.action('publishMenuAction'),
  restoreItemAction: mocks.action('restoreItemAction'),
  saveItemAction: mocks.action('saveItemAction'),
  setAllAvailabilityAction: mocks.action('setAllAvailabilityAction'),
  setItemAvailabilityAction: mocks.action('setItemAvailabilityAction'),
  updateCategoryStationAction: mocks.action('updateCategoryStationAction'),
  uploadDishPhotoAction: mocks.action('uploadDishPhotoAction'),
  removeDishPhotoAction: mocks.action('removeDishPhotoAction'),
}));

import { MenuEditorScreen } from './MenuEditorScreen';
import type { EditorItem, MenuEditorData } from '@/lib/db/menu-editor';

function data(over: Partial<MenuEditorData> = {}): MenuEditorData {
  return {
    restaurantName: 'Maddi',
    menuId: 'm-1',
    menuName: 'Main menu',
    published: false,
    menus: [{ id: 'm-1', name: 'Main menu', published: false, categoryCount: 0 }],
    items: [],
    categories: [],
    readOnlyReason: null,
    canImport: true,
    ...over,
  };
}

type ItemOverride = Partial<Omit<EditorItem, 'id' | 'name'>>;

const item = (id: string, name: string, over: ItemOverride = {}): EditorItem => ({
  id,
  name,
  desc: `${name} description`,
  pricePaise: 25000,
  veg: true,
  available: true,
  img: null,
  sortOrder: 0,
  categoryId: 'c-1',
  spokenName: '',
  variants: [],
  addonGroups: [],
  ...over,
});

const render = (
  d: MenuEditorData | null,
  undo?: string,
  filters: {
    query?: string;
    show?: string;
    sort?: string;
    cat?: string;
    selectedId?: string;
    bulkMode?: boolean;
    enhanceConfigured?: boolean;
  } = {}
) => renderToStaticMarkup(<MenuEditorScreen data={d} undo={undo} {...filters} />);

/** Nine dishes, enough that the find bar is worth showing. */
const crowded = (over: Partial<MenuEditorData> = {}) =>
  data({
    categories: [{ id: 'c-1', name: 'Starters', itemCount: 9, sortOrder: 0 }],
    items: [
      item('it-1', 'Paneer Tikka', { pricePaise: 32000 }),
      item('it-2', 'Chicken Tikka', { pricePaise: 38000, veg: false }),
      item('it-3', 'Dal Bukhara', { pricePaise: 27000 }),
      item('it-4', 'Butter Naan', { pricePaise: 6000 }),
      item('it-5', 'Masala Papad', { pricePaise: 9000, available: false }),
      item('it-6', 'Tomato Shorba', { pricePaise: 18000 }),
      item('it-7', 'Malai Kofta', { pricePaise: 34000, available: false }),
      item('it-8', 'Jeera Rice', { pricePaise: 14000 }),
      item('it-9', 'Gulab Jamun', { pricePaise: 12000 }),
    ],
    ...over,
  });

/**
 * Every table row, in order, as its own markup string.
 *
 * Searching the whole document for a dish name is a trap: the detail panel
 * beside the table also names every field it edits, so the first hit is often
 * the panel rather than the row. Rows are what the filter changes.
 */
const rowsOf = (html: string) => html.match(/<tr[\s\S]*?<\/tr>/g) ?? [];

/** The row markup for one dish, or '' when that dish is not in the table. */
const rowOf = (html: string, name: string) =>
  rowsOf(html).find((row) => row.includes(name)) ?? '';

/** The dish names as they appear down the table, top to bottom. */
const orderOf = (html: string, names: string[]) =>
  rowsOf(html)
    .map((row) => names.find((n) => row.includes(n)))
    .filter((n): n is string => Boolean(n));

describe('MenuEditorScreen, live', () => {
  it('offers every preset category as a chip when none exist yet', () => {
    const html = render(data());

    for (const name of ['Starters', 'Main Course', 'Breads', 'Rice &amp; Biryani', 'Beverages', 'Desserts']) {
      expect(html).toContain(`+ ${name}`);
    }
  });

  it('seeds all six in one press from an empty menu', () => {
    // The complaint this answers: getting from nothing to a first item meant
    // typing each category name by hand first.
    const html = render(data());
    expect(html).toContain('Add the usual 6 categories');
  });

  it('shows a preset as on, and offers to remove it, once it exists', () => {
    const html = render(data({ categories: [{ id: 'c-1', name: 'Starters', itemCount: 0, sortOrder: 0 }] }));

    expect(html).toContain('Starters ✓');
    expect(html).toContain('Remove category Starters');
    // No longer offered as something to add.
    expect(html).not.toContain('+ Starters');
  });

  it('matches a preset against a hand-typed name instead of duplicating it', () => {
    // Live data had a category saved as lower-case "starter". Case-folding is
    // what stops the chip list offering a near-duplicate beside it.
    const html = render(data({ categories: [{ id: 'c-1', name: 'starters', itemCount: 0, sortOrder: 0 }] }));

    expect(html).toContain('Starters ✓');
    expect(html).not.toContain('+ Starters');
  });

  it('puts every field for a new item on the add row', () => {
    const html = render(data({ categories: [{ id: 'c-1', name: 'Starters', itemCount: 0, sortOrder: 0 }] }));

    expect(html).toContain('name="name"');
    expect(html).toContain('name="price"');
    expect(html).toContain('max="100000"');
    expect(html).toContain('name="veg"');
    expect(html).toContain('name="categoryId"');
    // Renamed from "Add item" to "Add dish" in the 2026-10-24 redesign: the
    // screen is a menu, and "item" is what the database calls it.
    expect(html).toContain('Add dish');
  });

  it('hides the add row until a category exists, since an uncategorised item is invisible', () => {
    const html = render(data());
    expect(html).toContain('Add a category on the left');
    expect(html).not.toContain('New dish name');
  });

  it('heads the sizes column with what a guest actually picks', () => {
    // Renamed from "Portions" in the 2026-10-24 redesign. A guest choosing
    // Half or Full is picking a size at one price; the detail panel still
    // talks about portions, which is the word the action names use.
    const html = render(data({ items: [item('i-1', 'Paneer Tikka')] }));

    expect(html).toContain('>Sizes<');
    expect(html).not.toContain('Variants');
  });

  it('counts the portions on each row', () => {
    const html = render(
      data({
        items: [
          item('i-1', 'Paneer Tikka', {
            variants: [
              { id: 'v-1', name: 'Half', pricePaise: 21000, sortOrder: 1 },
              { id: 'v-2', name: 'Full', pricePaise: 32000, sortOrder: 2 },
            ],
          }),
          item('i-2', 'Dal Bukhara'),
        ],
      })
    );

    // Two sizes on the first row, plain words on the one with none — an em
    // dash there read as a broken column rather than a dish sold one way.
    expect(html).toContain('data-portion-count="2"');
    expect(html).toContain('data-portion-none');
    expect(html).toContain('One price');
  });

  it('says the menu is live and offers to take it down when published', () => {
    const html = render(data({ published: true }));

    expect(html).toContain('Live — diners can see this menu');
    expect(html).toContain('Unpublish');
    expect(html).toContain('value="false"');
    // The old build showed a disabled button reading "Published", which read
    // as broken rather than as the state it was reporting.
    expect(html).not.toContain('>Published<');
  });

  it('offers to publish a menu that is still a draft', () => {
    const html = render(data({ published: false }));

    expect(html).toContain('Publish menu');
    expect(html).not.toContain('Unpublish');
  });

  it('counts items that no category owns, which diners cannot see', () => {
    const html = render(
      data({
        categories: [{ id: 'c-1', name: 'Starters', itemCount: 1, sortOrder: 0 }],
        items: [item('i-1', 'Filed'), item('i-2', 'Orphan', { categoryId: null })],
      })
    );

    expect(html).toContain('Uncategorised');
    expect(html).toContain('Diners cannot see this item');
  });

  it('puts a delete control on every live row', () => {
    const html = render(
      data({
        categories: [{ id: 'c-1', name: 'Starters', itemCount: 2, sortOrder: 0 }],
        items: [item('i-1', 'Paneer Tikka'), item('i-2', 'Chicken 65')],
      })
    );

    expect(html).toContain('Delete Paneer Tikka');
    expect(html).toContain('Delete Chicken 65');
    expect(html).toContain('data-row-delete');
    expect(html).toContain('name="itemId" value="i-1"');
  });

  it('offers an undo carrying the row back, after a delete', () => {
    const payload = JSON.stringify({
      id: '05979fc9-ad4d-482d-950f-27d3d0e1e519',
      name: 'Butter Chicken',
      description: null,
      pricePaise: 46900,
      isVeg: false,
      isAvailable: true,
      categoryId: '937a3c2a-1331-43be-9d03-ecf6e9f84165',
      sortOrder: 0,
    });

    const html = render(data(), payload);

    expect(html).toContain('Undo');
    expect(html).toContain('Butter Chicken');
    // The payload has to survive into a hidden field, or the undo cannot
    // put the row back with the same id and the same category.
    expect(html).toContain('name="undo"');
    expect(html).toContain('05979fc9-ad4d-482d-950f-27d3d0e1e519');
  });

  it('shows one banner after a delete, not a notice and an undo stacked', () => {
    const html = render(data(), JSON.stringify({ id: '05979fc9-ad4d-482d-950f-27d3d0e1e519', name: 'X', pricePaise: 0 }));

    expect(html).toContain('data-banner="undo"');
    // Two strips would read as two things having happened when one did.
    expect(html).not.toContain('data-banner="notice"');
  });

  it('shows the plain notice when there is nothing to undo', () => {
    const html = renderToStaticMarkup(<MenuEditorScreen data={data()} notice="Saved." />);

    expect(html).toContain('data-banner="notice"');
    expect(html).not.toContain('data-banner="undo"');
  });

  it('keeps the demo board when there is no data', () => {
    const html = render(null);

    expect(html).toContain('Curries &amp; Mains');
    // Escaped ONCE. The heading used to be an HTML entity inside a JS string,
    // so the ampersand was escaped twice and the board literally read
    // "Curries &amp; Mains". ``toContain('Curries &amp; Mains')`` passed
    // happily through that, because the broken string contains the fixed one.
    expect(html).not.toContain('&amp;amp;');
    // Demo rows carry real variant data, so that column is not a lie there.
    expect(html).toContain('Portions');
    // Nothing to delete: there is no database behind these rows. The editor
    // form still carries an itemId field of its own, so the check is on the
    // delete control, not on the field name.
    expect(html).not.toContain('data-row-delete');
  });

  it('counts the sample rail from the sample rows, not the fixture totals', () => {
    // The rail used to print `categories[].count` from the fixture — 6 starters,
    // 8 curries — beside a board holding 4, so the column contradicted the rows
    // directly underneath it.
    const html = render(null);

    const rows = html.split('data-demo-count="').slice(1);
    const curries = rows.find((row) => row.includes('Curries &amp; Mains'));
    expect(curries?.match(/^(\d+)/)?.[1]).toBe('4');
    expect(html).not.toContain('data-demo-count="8"');
  });
});

describe('portions', () => {
  const variant = (n: number, name: string, paise: number) => ({
    id: `v-${n}`,
    name,
    pricePaise: paise,
    sortOrder: n,
  });

  it('lists the portions with their prices, in rupees', () => {
    const html = render(
      data({
        items: [
          item('i-1', 'Paneer Tikka', {
            variants: [variant(1, 'Half', 21000), variant(2, 'Full', 32000)],
          }),
        ],
      })
    );

    expect(html).toContain('Half');
    expect(html).toContain('Full');
    // Stored in paise, shown in rupees: 21000 paise is Rs 210.
    expect(html).toContain('₹210');
    expect(html).toContain('₹320');
  });

  it('offers a remove control per portion', () => {
    // Same shape as an item delete: one small control per row, no dialog.
    const html = render(
      data({
        items: [item('i-1', 'Paneer Tikka', { variants: [variant(1, 'Half', 21000)] })],
      })
    );

    expect(html).toContain('name="variantId"');
    expect(html).toContain('data-remove-portion');
  });

  it('offers a form to add a portion, carrying the item id', () => {
    const html = render(data({ items: [item('i-1', 'Paneer Tikka')] }));

    expect(html).toContain('name="variantName"');
    expect(html).toContain('name="variantPrice"');
    expect(html).toContain('Add portion');
  });

  it('says plainly when a dish has no portions', () => {
    const html = render(data({ items: [item('i-1', 'Paneer Tikka')] }));
    expect(html).toContain('sold at one price');
  });

  it('never renders the add form as live when there is no database', () => {
    // A form that looks like it saves and cannot is worse than a control that
    // plainly does nothing.
    const html = render(null);
    expect(html).toContain('Add portion');
    expect(html).toContain('disabled');
  });
});

describe('spoken name', () => {
  it('shows the exact Devanagari the kitchen board will say', () => {
    const html = renderToStaticMarkup(
      <MenuEditorScreen data={data({ items: [item('i-1', 'Butter Chicken')] })} selectedId="i-1" />,
    );

    expect(html).toContain('Spoken name');
    // The preview is the sentence the voice gets, not a promise about it.
    expect(html).toContain('बटर चिकन');
  });

  it('uses the saved pronunciation when the restaurant has set one', () => {
    const html = renderToStaticMarkup(
      <MenuEditorScreen
        data={data({
          items: [item('i-1', 'Bhaji', { spokenName: 'भज्जी' })],
        })}
        selectedId="i-1"
      />,
    );

    expect(html).toContain('भज्जी');
  });

  it('names the words it had to guess, so they can be fixed', () => {
    const html = renderToStaticMarkup(
      <MenuEditorScreen data={data({ items: [item('i-1', 'Shawarma')] })} selectedId="i-1" />,
    );

    expect(html).toContain('Guessed, not known');
    expect(html).toContain('Shawarma');
  });

  it('says nothing needs checking when every word is known', () => {
    const html = renderToStaticMarkup(
      <MenuEditorScreen data={data({ items: [item('i-1', 'Paneer Tikka')] })} selectedId="i-1" />,
    );

    expect(html).toContain('Every word is known');
  });
});

/**
 * Add-ons in the editor.
 *
 * The point of the section is that the number typed here is the number a guest
 * pays, so the tests are about what the owner can see and act on: a price that
 * is shown, a zero that reads as free rather than as missing, and a way to add
 * a choice without leaving the dish.
 */
describe('MenuEditorScreen add-ons', () => {
  const withAddons = item('i-1', 'Butter Naan', {
    addonGroups: [
      {
        id: 'g-1',
        name: 'Add a little extra',
        minSelect: 0,
        maxSelect: 2,
        sortOrder: 0,
        addons: [
          { id: 'a-1', name: 'Extra cheese', pricePaise: 4000, available: true, sortOrder: 0 },
          { id: 'a-2', name: 'Jain', pricePaise: 0, available: true, sortOrder: 1 },
        ],
      },
    ],
  });

  const html = renderToStaticMarkup(
    <MenuEditorScreen data={data({ items: [withAddons] })} selectedId="i-1" />,
  );

  it('shows the group, so the owner can see what a diner will be offered', () => {
    expect(html).toContain('Add a little extra');
    expect(html).toContain('Choose up to 2');
    expect(html).toContain('optional');
  });

  it('shows what each choice adds to the bill', () => {
    expect(html).toContain('Extra cheese');
    expect(html).toContain('₹40');
  });

  it('calls a free add-on free, not blank', () => {
    // "Jain" costs nothing and still has to reach the kitchen. An empty price
    // cell would read as a number that failed to load.
    expect(html).toContain('Jain');
    expect(html).toContain('Free');
  });

  it('offers a form to add a choice to the group without leaving the dish', () => {
    expect(html).toContain('Add choice');
    expect(html).toContain('name="groupName"');
  });

  it('says a dish has no add-ons rather than showing an empty section', () => {
    const bare = renderToStaticMarkup(
      <MenuEditorScreen data={data({ items: [item('i-2', 'Masala Dosa')] })} selectedId="i-2" />,
    );

    expect(bare).toContain('No add-ons');
  });
});

describe('MenuEditorScreen menu tabs', () => {
  it('draws one real tab per menu, with the draft ones marked', () => {
    const html = renderToStaticMarkup(
      <MenuEditorScreen
        data={data({
          menus: [
            { id: 'm-1', name: 'Breakfast', published: true, categoryCount: 2 },
            { id: 'm-2', name: 'Dinner', published: false, categoryCount: 0 },
          ],
          menuId: 'm-2',
          menuName: 'Dinner',
        })}
      />,
    );

    // The tab bar used to be three decorative spans that did nothing. If it
    // ever goes back to being decoration these will not be submit buttons.
    expect(html).toContain('Breakfast');
    expect(html).toContain('Dinner');
    expect(html).toContain('data-menu-tab=');
    expect(html).toContain('Draft');
    // A real form carrying the id, so switching actually switches.
    expect(html).toContain('name="menuId" value="m-1"');
  });

  it('offers a way to add a menu, and says where the new one goes', () => {
    const html = renderToStaticMarkup(<MenuEditorScreen data={data()} />);
    expect(html).toContain('New menu');
    expect(html).toContain('aria-label="Add this menu"');
  });

  it('does not offer a menu control when there is no database to write to', () => {
    // Demo mode: the form cannot save. A button that looks like it creates a
    // menu and cannot is worse than no button.
    const html = renderToStaticMarkup(<MenuEditorScreen />);
    expect(html).toContain('Main menu');
    expect(html).not.toContain('aria-label="Add this menu"');
  });
});

/**
 * The item table used to carry a "Status" column holding the MENU's Live/Draft
 * badge, printed identically on every row. A column of one value reads as
 * per-dish state and is not: a dish is live because the menu is. What the table
 * actually needs to say is which row the editor on the right is holding open —
 * and the owner asked for that to be the row's own tint and rail, not an
 * "Editing" chip sitting in the actions column.
 */
describe('the item table', () => {
  it('marks the row being edited instead of repeating the menu badge', () => {
    const html = render(
      data({
        categories: [{ id: 'c-1', name: 'Starters', itemCount: 1, sortOrder: 0 }],
        items: [item('it-1', 'Paneer Tikka')],
      }),
    );

    expect(html).toContain('data-row-selected="true"');
    // "Editing draft" is the dish panel's own heading; what must be gone is the
    // per-row "Editing" chip that sat in the actions column.
    expect(html).not.toContain('>Editing<');
    // The menu's own state stays on the page head, not in a column of rows.
    expect(html).not.toContain('>Status</th>');
  });

  it('keeps the delete control in the row it belongs to', () => {
    const html = render(
      data({
        categories: [{ id: 'c-1', name: 'Starters', itemCount: 1, sortOrder: 0 }],
        items: [item('it-1', 'Paneer Tikka')],
      }),
    );
    expect(html).toContain('data-menu-items');
    expect(html).toContain('aria-label="Delete');
  });
});

describe('MenuEditorScreen, finding a dish in a menu that grows', () => {
  it('leaves a short menu alone', () => {
    // Four rows need no filter, and a search box over four rows is furniture.
    const html = render(
      data({
        categories: [{ id: 'c-1', name: 'Starters', itemCount: 2, sortOrder: 0 }],
        items: [item('a', 'Paneer Tikka'), item('b', 'Dal Bukhara')],
      })
    );
    expect(html).not.toContain('data-menu-filter');
  });

  it('keeps the way out when a category filter leaves a short table', () => {
    // A category with four dishes drops the find bar (it is furniture over so
    // few rows), which used to drop the "Show every category" link with it and
    // leave the owner stuck inside the filter.
    const html = render(
      data({
        categories: [
          { id: 'c-1', name: 'Starters', itemCount: 4, sortOrder: 0 },
          { id: 'c-2', name: 'Breads', itemCount: 6, sortOrder: 1 },
        ],
        items: [item('a', 'Paneer Tikka'), item('b', 'Dal Bukhara')],
      }),
      undefined,
      { cat: 'c-1' }
    );

    expect(html).toContain('Show every category');
  });

  it('promises the rows the find bar actually searches', () => {
    // The bar used to read "Search 5 dishes" while inside a category that only
    // holds 2, because the count came from the whole menu. It now promises the
    // category's own rows, and the whole menu only when no category is open.
    const menu = data({
      categories: [
        { id: 'c-1', name: 'Starters', itemCount: 3, sortOrder: 0 },
        { id: 'c-2', name: 'Breads', itemCount: 3, sortOrder: 1 },
      ],
      items: [
        item('a', 'Paneer Tikka'),
        item('b', 'Dal Bukhara'),
        item('f', 'Tomato Shorba'),
        item('c', 'Garlic Naan', { categoryId: 'c-2' }),
        item('d', 'Butter Naan', { categoryId: 'c-2' }),
        item('e', 'Laccha Paratha', { categoryId: 'c-2' }),
      ],
    });

    expect(render(menu, undefined, { cat: 'c-1' })).toContain(
      'placeholder="Search 3 in this category"'
    );
    expect(render(menu)).toContain('placeholder="Search 6 dishes"');
  });

  it('narrows the sample board to the category the owner picked', () => {
    // The sample board shows one category by default; a rail click has to win
    // over that default, or the rail looks broken in the demo. The editor
    // panel beside the table names the selected dish too, so the check reads
    // the table body rather than the whole page.
    const html = render(null, undefined, { cat: 'breads' });
    expect(html).toContain('Show every category');
    const tbody = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'));
    expect(tbody).toContain('Garlic Naan');
    expect(tbody).not.toContain('Butter Chicken');
  });

  it('counts the picked category, not the sample default, in the strip and header', () => {
    // The strip and the board header kept counting the curries while the table
    // showed Desserts' two rows, so the page said "4 dishes" above a 2-row table.
    const html = render(null, undefined, { cat: 'desserts' });

    expect(html).toContain('in Desserts');
    expect(html).not.toContain('in Curries &amp; Mains');

    const strip = html.slice(html.indexOf('Menu at a glance'), html.indexOf('Main menu</h2>'));
    expect(strip).toContain('>2</strong>');
    expect(strip).toMatch(/Sold out<\/span><strong[^>]*>0<\/strong>/);
    // The editor follows the table: it used to stay on Butter Chicken while
    // the board showed Desserts.
    expect(html).toContain('name="name" value="Gulab Jamun"');
  });

  it('lets the sample board open any dish by link, and the editor follows', () => {
    // Sample rows used to be plain text, so an owner could not click through
    // the board to see what editing a dish looks like before connecting.
    const html = render(null, undefined, { cat: 'desserts' });
    expect(html).toContain('/dashboard/menus?item=it-rasmalai&amp;cat=desserts');

    const opened = render(null, undefined, { selectedId: 'it-rasmalai' });
    expect(opened).toContain('name="name" value="Rasmalai"');
    // Opening a dessert with no category in the URL still lists Desserts,
    // rather than the curries beside a dessert in the editor.
    expect(opened).toContain('in Desserts');
  });

  it('offers a find bar once the table is long enough to need one', () => {
    const html = render(crowded());

    expect(html).toContain('data-menu-filter');
    expect(html).toContain('name="q"');
    expect(html).toContain('name="show"');
    expect(html).toContain('name="sort"');
    // A GET form: it must work before hydration and survive a reload.
    expect(html).toContain('method="get"');
  });

  it('narrows to the dish being searched for', () => {
    const html = render(crowded(), undefined, { query: 'tik' });

    expect(rowOf(html, 'Paneer Tikka')).not.toBe('');
    expect(rowOf(html, 'Chicken Tikka')).not.toBe('');
    expect(rowOf(html, 'Dal Bukhara')).toBe('');
    expect(rowOf(html, 'Gulab Jamun')).toBe('');
  });

  it('ignores case, because nobody types it', () => {
    const html = render(crowded(), undefined, { query: 'GULAB' });
    expect(rowOf(html, 'Gulab Jamun')).not.toBe('');
  });

  it('shows only what is sold out when asked', () => {
    const html = render(crowded(), undefined, { show: 'soldout' });

    expect(rowOf(html, 'Masala Papad')).not.toBe('');
    expect(rowOf(html, 'Malai Kofta')).not.toBe('');
    expect(rowOf(html, 'Paneer Tikka')).toBe('');
  });

  it('shows only what is on sale when asked', () => {
    const html = render(crowded(), undefined, { show: 'available' });

    expect(rowOf(html, 'Paneer Tikka')).not.toBe('');
    expect(rowOf(html, 'Masala Papad')).toBe('');
  });

  it('orders by price, and reverses it', () => {
    const names = ['Butter Naan', 'Masala Papad', 'Paneer Tikka', 'Chicken Tikka'];
    const low = orderOf(render(crowded(), undefined, { sort: 'price-asc' }), names);
    const high = orderOf(render(crowded(), undefined, { sort: 'price-desc' }), names);

    expect(low).toEqual(['Butter Naan', 'Masala Papad', 'Paneer Tikka', 'Chicken Tikka']);
    expect(high).toEqual(['Chicken Tikka', 'Paneer Tikka', 'Masala Papad', 'Butter Naan']);
  });

  it('orders by name', () => {
    const names = ['Butter Naan', 'Chicken Tikka', 'Dal Bukhara'];
    expect(orderOf(render(crowded(), undefined, { sort: 'name' }), names)).toEqual(names);
  });

  it('keeps every dish on screen for a filter value it does not recognise', () => {
    // A hand-edited URL must not produce an empty table that reads as an
    // empty menu.
    const html = render(crowded(), undefined, { show: 'veg-only' });
    expect(rowOf(html, 'Paneer Tikka')).not.toBe('');
    expect(rowOf(html, 'Gulab Jamun')).not.toBe('');
  });

  it('says the dishes still exist when a search finds none', () => {
    const html = render(crowded(), undefined, { query: 'sushi' });

    expect(html).toContain('No dishes match this view. All 9 are still here.');
    expect(html).toContain('Clear the filter');
  });

  it('offers a clear control only while something is narrowed', () => {
    // Two different clears, for two different situations: the bar offers one
    // as soon as anything is narrowed, and the empty table offers its own.
    expect(render(crowded())).not.toContain('>Clear<');
    expect(render(crowded(), undefined, { query: 'dal' })).toContain('>Clear<');
  });
});

describe('MenuEditorScreen, the bulk writes', () => {
  const bulk = (html: string) => {
    const start = html.indexOf('Mark all sold out');
    const from = html.lastIndexOf('<button', start);
    const to = html.indexOf('</form>', start);
    return html.slice(from, to);
  };

  it('asks before marking the whole menu sold out', () => {
    const html = render(crowded());
    const control = bulk(html);

    // Armed by a click, not fired by it: the first press is a plain button,
    // and the write only happens from the confirm the press reveals.
    expect(control).toContain('type="button"');
    expect(control).not.toContain('type="submit"');
    expect(html).not.toContain('Yes, all sold out');
  });

  it('puts dishes back on sale in one press, because nothing is lost', () => {
    const html = render(crowded());
    const start = html.indexOf('Mark all available');
    const from = html.lastIndexOf('<button', start);
    expect(html.slice(from, start)).toContain('type="submit"');
  });
});

describe('MenuEditorScreen, ordering', () => {
  /** Two categories with the dishes interleaved in the array, as a re-shuffle
      would leave them — the table must cluster by category. */
  const twoCategories = () =>
    data({
      categories: [
        { id: 'c-1', name: 'Starters', itemCount: 2, sortOrder: 0 },
        { id: 'c-2', name: 'Mains', itemCount: 2, sortOrder: 1 },
      ],
      items: [
        item('it-1', 'Paneer Tikka', { sortOrder: 0 }),
        item('it-2', 'Butter Chicken', { categoryId: 'c-2', veg: false, sortOrder: 0 }),
        item('it-3', 'Chicken Tikka', { veg: false, sortOrder: 1 }),
        item('it-4', 'Dal Makhani', { categoryId: 'c-2', sortOrder: 1 }),
      ],
    });

  it('groups the table by category in menu order — the order guests read', () => {
    const html = render(twoCategories());

    expect(orderOf(html, ['Paneer Tikka', 'Chicken Tikka', 'Butter Chicken', 'Dal Makhani'])).toEqual([
      'Paneer Tikka',
      'Chicken Tikka',
      'Butter Chicken',
      'Dal Makhani',
    ]);
  });

  it('offers move arrows on rows, disabled at the category edges', () => {
    const html = render(twoCategories());
    const paneerRow = rowOf(html, 'Paneer Tikka');
    const chickenRow = rowOf(html, 'Chicken Tikka');

    const up = (row: string) => row.match(/<button[^>]*data-move-item="up"[^>]*>/)?.[0] ?? '';
    const down = (row: string) => row.match(/<button[^>]*data-move-item="down"[^>]*>/)?.[0] ?? '';

    // First in Starters: up is refused, down is open. The check is for the
    // disabled ATTRIBUTE — the button classes contain 'disabled:' variants.
    expect(up(paneerRow)).toContain('disabled=""');
    expect(down(paneerRow)).not.toContain('disabled=""');
    // Last in Starters: the other way round.
    expect(up(chickenRow)).not.toContain('disabled=""');
    expect(down(chickenRow)).toContain('disabled=""');
  });

  it('hides the move arrows in a name-ordered table — that view is not the menu order', () => {
    const html = render(twoCategories(), undefined, { sort: 'name' });

    expect(html).not.toContain('data-move-item');
  });

  it('offers category move arrows, disabled at the ends of the menu', () => {
    const html = render(twoCategories());

    expect(html).toMatch(/aria-label="Move category Starters up"[^>]*disabled/);
    expect(html).toMatch(/aria-label="Move category Mains down"[^>]*disabled/);
  });

  it('keeps KOT station controls inside the category rail', () => {
    const html = render(twoCategories());
    const row =
      html.match(
        /<li class="grid min-w-0 grid-cols-\[minmax\(0,1fr\)_auto\][^>]*>[\s\S]*?aria-label="KOT station for Starters"[\s\S]*?<\/li>/,
      )?.[0] ?? '';
    const station = row.match(/<select[^>]*aria-label="KOT station for Starters"[^>]*>/)?.[0] ?? '';
    const css = readFileSync('app/globals.css', 'utf8');

    expect(row).not.toBe('');
    expect(row).toContain('col-start-2');
    expect(station).toContain('w-[104px]');
    expect(station).toContain('pr-7');
    // The generic arrow/padding reset must be a base rule so compact utilities win.
    expect(css).toMatch(/@layer base\s*\{\s*select\s*\{/);
  });

  it('shows no arrows for a single category or in the demo', () => {
    expect(render(crowded())).not.toContain('data-move-category');
    expect(render(null)).not.toContain('data-move-item');
  });
});

describe('MenuEditorScreen, bulk add', () => {
  it('swaps in the bulk panel on request — a paste area and a file, both', () => {
    const html = render(crowded(), undefined, { bulkMode: true });

    expect(html).toContain('Add many dishes at once');
    expect(html).toContain('aria-label="Add dishes in bulk"');
    expect(html).toContain('name="text"');
    expect(html).toContain('accept=".csv');
    // The chosen category is the destination, and the panel says so.
    expect(html).toContain('name="categoryId"');
    expect(html).toContain('Every dish goes into the category you pick.');
  });

  it('keeps the single-dish form as the default, with the bulk link beside it', () => {
    const html = render(crowded());

    expect(html).toContain('aria-label="Add a dish"');
    expect(html).toContain('Add many at once');
    expect(html).not.toContain('name="text"');
    expect(html).not.toContain('accept=".csv');
  });

  it('shows neither form in the demo', () => {
    expect(render(null, undefined, { bulkMode: true })).not.toContain('Add many dishes at once');
    expect(render(null)).not.toContain('Add many at once');
  });

  it('offers no bulk panel before there is a category to hold the dishes', () => {
    const html = render(data({ items: [item('it-1', 'Paneer Tikka')] }), undefined, { bulkMode: true });

    expect(html).not.toContain('Add many dishes at once');
    expect(html).toContain('Add a category on the left');
  });
});

describe('MenuEditorScreen, the description writer', () => {
  const withBlank = () =>
    data({
      categories: [{ id: 'c-1', name: 'Starters', itemCount: 1, sortOrder: 0 }],
      items: [item('it-1', 'Paneer Tikka', { desc: '' })],
    });

  it('puts the writer button on the description field when it is switched on', () => {
    const html = render(withBlank(), undefined, { enhanceConfigured: true });

    expect(html).toContain('Write with AI');
    expect(html).toContain('name="description"');
    // The owner can hand the AI details — the honest fix for a thin name.
    expect(html).toContain('aria-label="Details for the AI"');
  });

  it('keeps the field plain when the writer is not switched on', () => {
    const html = render(withBlank());

    expect(html).toContain('name="description"');
    expect(html).not.toContain('Write with AI');
    expect(html).not.toContain('Enhance menu with AI');
  });

  it('offers the bulk review when dishes are missing descriptions', () => {
    const html = render(withBlank(), undefined, { enhanceConfigured: true });

    expect(html).toContain('Enhance menu with AI');
    expect(html).toContain('1 dish is missing a description.');
  });

  it('offers nothing to enhance when every dish has a description', () => {
    const html = render(crowded(), undefined, { enhanceConfigured: true });

    expect(html).not.toContain('Enhance menu with AI');
  });

  it('shows no writer in the demo', () => {
    const html = render(null, undefined, { enhanceConfigured: true });

    expect(html).not.toContain('Write with AI');
    expect(html).not.toContain('Enhance menu with AI');
  });
});

describe('MenuEditorScreen masthead', () => {
  it('states the published state once, in the eyebrow', () => {
    // The state used to be printed as a meta line, a tag and a chip badge in
    // one viewport. One statement is the contract now.
    const live = render(data({ published: true }));
    expect(live).toContain('Menu · Live to guests');
    expect(live.match(/Live to guests/g)).toHaveLength(1);

    const draft = render(data({ published: false }));
    expect(draft).toContain('Menu · Draft');
  });

  it('counts the dishes, the sold-out dishes and the categories in the strip', () => {
    const html = render(crowded());

    // crowded() has nine dishes on one category, two of them unavailable.
    expect(html).toContain('2 sold out today');
    expect(html).toContain('9 dishes');
    expect(html).toContain('Categories');
  });

  it('says a preview saves nothing instead of claiming the menu is live', () => {
    const html = render(null);

    expect(html).toContain('Preview · nothing saved');
    expect(html).not.toContain('Menu · Live to guests');
  });
});

describe('MenuEditorScreen filters and the dish form', () => {
  it('searches a small menu instead of quietly returning every dish', () => {
    // Three dishes is under the threshold that used to switch filtering off:
    // the search was applied only when the table had more than five rows, so a
    // small menu ignored `?q=` and showed everything.
    const small = data({
      categories: [{ id: 'c-1', name: 'Starters', itemCount: 3, sortOrder: 0 }],
      items: [
        item('it-1', 'Paneer Tikka'),
        item('it-2', 'Chicken Tikka', { veg: false }),
        item('it-3', 'Dal Bukhara'),
      ],
    });

    const html = render(small, undefined, { query: 'dal' });
    const tbody = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'));

    expect(tbody).toContain('Dal Bukhara');
    expect(tbody).not.toContain('Paneer Tikka');
  });

  it('keeps the category when the filter bar is cleared', () => {
    const html = render(crowded(), undefined, { cat: 'c-1', query: 'tikka' });

    // Clearing resets the search, not the category the owner is working in.
    expect(html).toContain('href="/dashboard/menus?cat=c-1"');
  });

  it('offers "No category" so saving cannot file an uncategorised dish', () => {
    const html = render(
      data({
        categories: [{ id: 'c-1', name: 'Starters', itemCount: 1, sortOrder: 0 }],
        items: [item('it-1', 'Paneer Tikka', { categoryId: null })],
      })
    );

    expect(html).toContain('No category — hidden from guests');
    expect(html).toContain('value="none" selected=""');
  });

  it('keeps "Not marked" as a food type, and never defaults a new dish to veg', () => {
    const html = render(
      data({
        categories: [{ id: 'c-1', name: 'Starters', itemCount: 1, sortOrder: 0 }],
        items: [item('it-1', 'Paneer Tikka', { veg: null })],
      })
    );

    // The editor used to open on "Vegetarian" and save `is_veg = true` for a
    // dish nobody had classified.
    expect(html).toContain('>Not marked<');
    expect(html).toContain('<option value="not" selected="">Not marked</option>');
  });

  it('files a new dish into the category the owner is looking at', () => {
    const html = render(
      data({
        categories: [
          { id: 'c-1', name: 'Starters', itemCount: 0, sortOrder: 0 },
          { id: 'c-2', name: 'Desserts', itemCount: 0, sortOrder: 1 },
        ],
        items: [],
      }),
      undefined,
      { cat: 'c-2' }
    );

    // The add form's category default follows `?cat=`, so a dish typed while
    // the table is filtered to Desserts lands in Desserts.
    expect(html).toContain('<option value="c-2" selected="">Desserts</option>');
  });
});

describe('MenuEditorScreen, a read-only account', () => {
  const tag = (html: string, label: string) =>
    html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? '';

  /** The attribute, not the `disabled:` class names in the class list. */
  const isDisabled = (markup: string) => /\sdisabled(?:="")?(?=[\s>])/.test(markup);

  const board = data({
    readOnlyReason: 'role',
    categories: [
      { id: 'c-1', name: 'Starters', itemCount: 2, sortOrder: 0 },
      { id: 'c-2', name: 'Mains', itemCount: 0, sortOrder: 1 },
    ],
    items: [
      item('it-1', 'Paneer Tikka'),
      item('it-2', 'Dal Bukhara', { sortOrder: 1 }),
    ],
  });

  it('disables every write control on the board, not just the save buttons', () => {
    // The move arrows, the delete crosses and the preset chips are plain
    // submit buttons, so they used to stay live on a read-only page and fail
    // only after the round trip.
    const html = render(board);

    for (const label of [
      'Move category Starters down',
      'Move category Mains up',
      'Delete category Mains',
      'Add category Breads',
      'Move Paneer Tikka down in its category',
      'Move Dal Bukhara up in its category',
      'Delete Paneer Tikka',
    ]) {
      expect(isDisabled(tag(html, label)), label).toBe(true);
    }
  });

  it.each(['role', 'plan'] as const)('disables the KOT station selector for a read-only %s account', (reason) => {
    const html = render({ ...board, readOnlyReason: reason });
    const station = html.match(/<select[^>]*aria-label="KOT station for Starters"[^>]*>/)?.[0] ?? '';

    expect(isDisabled(station)).toBe(true);
  });

  it('leaves the KOT station selector live when the account can write', () => {
    const html = render({ ...board, readOnlyReason: null });
    const station = html.match(/<select[^>]*aria-label="KOT station for Starters"[^>]*>/)?.[0] ?? '';

    expect(isDisabled(station)).toBe(false);
  });

  it('leaves the same controls live when the account can write', () => {
    const html = render({ ...board, readOnlyReason: null });

    expect(isDisabled(tag(html, 'Delete category Mains'))).toBe(false);
    expect(isDisabled(tag(html, 'Delete Paneer Tikka'))).toBe(false);
  });
});

describe('the masthead counters', () => {
  it('counts availability from the same dishes as the dish count', () => {
    // The sample board holds all of the fixture's dishes, but only the curries
    // are "on this menu". The lead sentence used to subtract from every row,
    // so it printed "4 dishes · 21 available" — more available dishes than the
    // menu contains.
    const html = render(null);
    const clock = html.slice(html.indexOf('On the menu'), html.indexOf('Preview · nothing saved'));
    const dishes = Number(clock.match(/(\d+) dishes/)?.[1]);
    const available = Number(clock.match(/(\d+) available/)?.[1]);
    const soldOut = Number(clock.match(/(\d+) sold out/)?.[1]);

    expect(dishes).toBe(4);
    expect(available + soldOut).toBe(dishes);
  });
});

describe('menu import entry point', () => {
  /* Starter does not carry `import` in plan_features(), and the server action
     refuses the write from that same list. A button that leads to a refusal is
     worse than no button: the plan is stated on the pricing page instead. */
  it('offers Import a menu when the plan carries import', () => {
    const html = renderToStaticMarkup(<MenuEditorScreen data={data()} />);
    expect(html).toContain('Import a menu');
  });

  it('hides the import entry when the plan does not carry import', () => {
    const html = renderToStaticMarkup(<MenuEditorScreen data={data({ canImport: false })} />);
    expect(html).not.toContain('Import a menu');
  });
});
