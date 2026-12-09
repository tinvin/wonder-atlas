import test from 'node:test';
import assert from 'node:assert/strict';
import {compileTaxonomy, organizeShelves} from './taxonomy.mjs';

const sections = [{id:'rivers', parent:'nature'}, {id:'ponds',parent:'nature'}];
const layout = {
  rootOrder:['nature'], hubs:[{id:'nature',title:'Nature',cover:'rivers'}],
  children:{nature:['rivers','ponds']}, aliases:{streams:'rivers'},
  shelves:{rivers:[{title:'Waterways',from:['Large rivers','Small rivers']}]}
};

test('taxonomy places collections and resolves their aliases', () => {
  const result = compileTaxonomy(layout,sections);
  assert.equal(result.parents.rivers,'nature');
  assert.equal(result.parents.nature,null);
  assert.equal(result.aliases.streams,'rivers');
  assert.deepEqual(result.children.nature,['rivers','ponds']);
});

test('consolidating shelves preserves card identities and leaves independent shelves visible', () => {
  const card = {id:'tributary'};
  const card2 = {id:'estuary'};
  const card3 = {id:'otter'};
  const shelves = [{title:'Large rivers',cards:[card]}, {title:'Small rivers',cards:[card2]},
    {title:'Animals',cards:[card3]}];
  const arranged = organizeShelves(shelves,layout.shelves.rivers);
  assert.deepEqual(arranged.map(shelf=>shelf.title),['Waterways','Animals']);
  assert.equal(arranged[0].cards[0],card);
  assert.deepEqual(arranged.flatMap(shelf=>shelf.cards),[card,card2,card3]);
  assert.deepEqual(organizeShelves(shelves,[{title:'Empty',from:['Missing']}]),shelves);
});

test('invalid taxonomy changes fail before publication', () => {
  const change = () => structuredClone(layout);
  let invalid = change();
  invalid.rootOrder.push('nature');
  assert.throws(()=>compileTaxonomy(invalid,sections),/more than once/);
  invalid = change();
  invalid.rootOrder = [];
  invalid.children.rivers = ['nature'];
  assert.throws(()=>compileTaxonomy(invalid,sections),/cycle/);
  invalid = change();
  invalid.aliases.old = 'missing';
  assert.throws(()=>compileTaxonomy(invalid,sections),/alias target/);
  invalid = change();
  invalid.shelves.rivers.push(invalid.shelves.rivers[0]);
  assert.throws(()=>compileTaxonomy(invalid,sections),/shelf title/);
});
