import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { ScmGameState } from '../src/engine/ScmGameState';
import { PRICE_SECTION } from '../src/engine/ScmShopping';
import { captureShoppingCheckpoint, readShoppingCheckpoint, restoreShoppingCheckpoint } from '../src/simulation/shoppingCheckpoint';

const prices = readFileSync('public/play/world/files/data/shopping.dat', 'latin1');
function player(load = true) {
  const game = new ScmGameState();
  game.money = 1000;
  game.shopping.host = {
    level: () => 1,
    modelIndex: name => name.toLowerCase() === 'clucklow' ? 2215 : -1,
    giveWeapon: vi.fn(), setCurrentWeapon: vi.fn(), setArmour: vi.fn(),
  };
  game.stats.player = { body: { health: 50 }, info: game.playerInfo, hunger: { hoursDidntEat: 0 } };
  if (load) game.shopping.load(prices);
  return game;
}

function purchases() {
  const game = player(), shop = game.shopping;
  shop.loadPrices('Clothes');
  shop.buy(game, shop.getKey('vestblack', PRICE_SECTION.clothes));
  shop.buy(game, shop.getKey('tshirtblunts', PRICE_SECTION.clothes));
  shop.loadPrices('Haircuts');
  shop.buy(game, shop.getKey('hairblue', PRICE_SECTION.haircuts));
  shop.loadPrices('Tattoos');
  shop.buy(game, shop.getKey('4spider', PRICE_SECTION.tattoos));
  shop.loadShop('FDchick');
  shop.buy(game, 2215);
  shop.buy(game, 2215);
  shop.addPriceModifier(2215, 17);
  return game;
}

test('ownership, appearance and meal totals survive a save without replaying purchase effects', () => {
  const before = purchases();
  const saved = readShoppingCheckpoint(JSON.parse(JSON.stringify(captureShoppingCheckpoint(before))))!;
  expect(saved.purchased).toHaveLength(5);
  expect(saved.stats).toMatchObject({ 14: 30, 20: 4, 30: 60, 31: 200, 62: 294, 200: 2 });
  const after = player(), shop = after.shopping;
  after.money = before.money;
  after.stats.set(21, 18);
  restoreShoppingCheckpoint(after, saved);
  expect(captureShoppingCheckpoint(after)).toEqual(saved);
  expect(after.money).toBe(706);
  expect(after.stats.player!.body.health).toBe(50);
  expect(after.stats.foodHealthCredit).toBe(0);
  expect(after.stats.get(21)).toBe(18);
  expect(after.clothes.haveBeenStored).toBe(false);
  expect(shop.shopLoaded).toBe('');
  const vest = shop.getKey('vestblack', PRICE_SECTION.clothes);
  const shirt = shop.getKey('tshirtblunts', PRICE_SECTION.clothes);
  shop.loadPrices('Clothes');
  shop.loadShop('bought');
  expect(shop.shopContents.slice(0, shop.numItemsInShop)).toEqual(expect.arrayContaining([vest, shirt]));
  expect(after.clothes.textureKeys[0]).toBe(shirt);
  expect(shop.hasPlayerBought(2215)).toBe(true);
  shop.loadShop('FDchick');
  expect(shop.price(2215)).toBe(17);
  shop.buy(after, 2215);
  expect(after.money).toBe(689);
  expect(after.stats.get(200)).toBe(3);
  expect(after.stats.get(62)).toBe(311);
  expect(saved.stats[200]).toBe(2);
});

test('a second save before shopping.dat arrives preserves ownership, including high unsigned keys', () => {
  const before = purchases(), late = player(false);
  before.clothes.setTextureAndModelKeys(0xffffffff, 0x80000000, 3);
  const saved = captureShoppingCheckpoint(before);
  restoreShoppingCheckpoint(late, saved);
  expect(captureShoppingCheckpoint(late)).toEqual(saved);
  late.shopping.load(prices);
  expect(late.shopping.hasBought.filter(Boolean)).toHaveLength(5);
  expect(captureShoppingCheckpoint(late)).toEqual(saved);
});

test('loading another slot replaces flags and price overrides even with the same catalog', () => {
  const game = purchases();
  const empty = captureShoppingCheckpoint(player());
  restoreShoppingCheckpoint(game, empty);
  expect(game.shopping.hasPlayerBought(2215)).toBe(false);
  expect(captureShoppingCheckpoint(game)).toEqual(empty);
});

test('legacy or corrupt records cannot partially overwrite the player', () => {
  const saved = captureShoppingCheckpoint(purchases());
  for (const bad of [undefined, null, {}, { ...saved, models: [3] },
    { ...saved, textures: Array(18).fill(-1) }, { ...saved, purchased: [2 ** 32] },
    { ...saved, modifiers: [{ key: 3, price: 1.5 }] }, { ...saved, stats: { ...saved.stats, 66: NaN } },
    { ...saved, stats: { ...saved.stats, 200: 3.5 } }]) {
    expect(readShoppingCheckpoint(bad)).toBeUndefined();
  }
});

test('loading a save during a preview invalidates the old outfit snapshot',()=>{
 const save=captureShoppingCheckpoint(purchases());
 const game=player();
 game.clothes.setTextureAndModel('vest','torso',0);
 game.clothes.storeState();
 game.clothes.setTextureAndModel('suit','jacket',0);
 restoreShoppingCheckpoint(game,save);
 game.clothes.restoreState();
 expect(game.clothes.haveBeenStored).toBe(false);
 expect(captureShoppingCheckpoint(game)).toEqual(save);
});

test('a paid outfit replaces the earlier snapshot, then cancelling restores all its model and texture keys',()=>{
 const game=player(),c=game.clothes;
 const textures=c.textureKeys,models=c.modelKeys;
 c.storeState();
 c.setTextureAndModel('tash','head',1);
 c.setTextureAndModel('hat','hatmodel',16);
 c.storeState();
 const paid=captureShoppingCheckpoint(game);
 // A preview or a mission disguise can clear the hat and replace the hair and model.
 c.setTextureAndModelKeys(0,0,16);
 c.setTextureAndModel('afro','afro',1);
 c.setTextureAndModel('croupier','valet',17);
 c.restoreState();
 expect(c.textureKeys).toBe(textures);
 expect(c.modelKeys).toBe(models);
 expect(captureShoppingCheckpoint(game)).toEqual(paid);
});
