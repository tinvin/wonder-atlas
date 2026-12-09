// Prevent silent partial publication: every card of a delivered roadmap tranche (committed, finished,
// or whose pack file exists) must be in the compiled catalog with its parent, credited image and narration.
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {deliveredPlans,loadRoadmap,packPlans} from './roadmap.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const roadmap=loadRoadmap(root);
const {sections,taxonomy}=runInNewContext(readFileSync(join(root,'dist/atlas-content.js'),'utf8')+'\n({sections:atlasContentSections,taxonomy:atlasTaxonomy});');
const catalog=new Map();
for(const section of sections)for(const shelf of section.shelves)for(const card of shelf.cards){
 assert(!catalog.has(card.id),'Duplicate published card '+card.id);
 catalog.set(card.id,{card,section:section.id});
}
const plans=process.argv.includes('--all')?packPlans(roadmap):deliveredPlans(roadmap);
let count=0;
for(const plan of plans){
 const parent=plan.sectionId===plan.parent?null:plan.parent;
 assert.equal(taxonomy.parents[plan.sectionId],parent,plan.id+' has the wrong navigation parent');
 for(const cardId of plan.cards){
  const published=catalog.get(cardId);assert(published,'Missing planned card '+cardId+' ('+plan.id+')');
  assert.equal(published.section,plan.sectionId,cardId+' is in the wrong collection');
  const {card}=published;
  assert(card.image.alt.trim()&&card.image.source.startsWith('https:')&&card.image.credit?.trim(),cardId+' needs image credits');
  assert(statSync(join(root,'dist',card.image.file)).size>100,cardId+' image is empty');
  assert(statSync(join(root,'dist/audio',card.narrationFile)).size>1000,cardId+' narration is empty');count++;
 }
}
console.log('Verified '+count+' roadmap cards across '+plans.length+' tranches and enhancements, including images, audio and navigation.');
