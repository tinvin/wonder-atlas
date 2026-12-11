/* Voyage tab content: a temporary showcase of one resort trip. Original text; pictures are linked
   from Wikimedia Commons (credits beside each) and are not stored in Git.
   "DJ" is the young traveller the checker is set up for. Rules come from the resort's and park's own
   pages and travel listings found in December 2026; where sources disagree the item is marked
   unconfirmed so the checker says "ask" instead of "yes". Confirm with the resort before booking. */
(function (global) {
  'use strict';
  var S = {
    kids: 'https://www.hotelxcaretmexico.com/en/xcaret-kids',
    ent: 'https://www.hotelxcaretmexico.com/en/entertainment/',
    blogKids: 'https://blog.xcaret.com/en/what-to-do-with-children-at-hotel-xcaret-mexico',
    blogFam: 'https://blog.xcaret.com/en/best-family-vacation-spots/',
    xplor: 'https://www.xcaret.com/en/faqs/xplor/',
    xavage: 'https://www.xcaret.com/en/faqs/xavage/',
    xplorTix: 'https://xcaret.com/en/parks-and-tours/xplor-admission/',
    xavageTix: 'https://xcaret.com/en/parks-and-tours/xavage-admission/',
    hotel: 'https://www.xcaret.com/en/hotel-xcaret-mexico'
  };

  var trip = {
    traveller: 'DJ',
    defaults: { age: 5, heightInches: 45 },
    title: 'Hotel Xcaret México',
    place: 'Riviera Maya, Quintana Roo, Mexico',
    tagline: 'A temporary trip showcase: the all-parks, all-fun resort, and what DJ can do there.',
    sources: S,
    // Pictures: file is a Commons thumbnail URL; page is its Commons description page.
    gallery: [
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3a/Parque_arqueol%C3%B3gico_xcaret.jpg/960px-Parque_arqueol%C3%B3gico_xcaret.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Parque_arqueol%C3%B3gico_xcaret.jpg",
        "alt": "Mayan ruins in the archaeological zone at Xcaret.",
        "caption": "Ruins at Xcaret",
        "credit": "Karla Quiñonez · CC BY-SA 3.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Tulum_2.jpg/960px-Tulum_2.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Tulum_2.jpg",
        "alt": "The clifftop Mayan site of Tulum, a short drive down the coast.",
        "caption": "Tulum",
        "credit": "Popo le Chien · CC BY-SA 3.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/ff/Cenote_2.jpg/960px-Cenote_2.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Cenote_2.jpg",
        "alt": "A cenote is a freshwater sinkhole in the limestone of the Yucatán.",
        "caption": "A cenote",
        "credit": "Son of Groucho · CC BY 2.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/Cancun_Strand_Luftbild_%2822143397586%29.jpg/960px-Cancun_Strand_Luftbild_%2822143397586%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Cancun_Strand_Luftbild_(22143397586).jpg",
        "alt": "The beaches of Cancún from the air.",
        "caption": "Cancún coast",
        "credit": "dronepicr · CC BY 2.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/de/Isla_cozumel_April17-2001-crop.jpg/960px-Isla_cozumel_April17-2001-crop.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Isla_cozumel_April17-2001-crop.jpg",
        "alt": "Cozumel from space, off the coast of the Riviera Maya.",
        "caption": "Cozumel island",
        "credit": "NASA · Public domain · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b6/Yucatan_peninsula_250m.jpg/960px-Yucatan_peninsula_250m.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Yucatan_peninsula_250m.jpg",
        "alt": "Satellite view of the peninsula the Riviera Maya sits on.",
        "caption": "The Yucatán Peninsula",
        "credit": "Nasa · Public domain · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/PlayadelCarmen3.png/960px-PlayadelCarmen3.png",
        "page": "https://commons.wikimedia.org/wiki/File:PlayadelCarmen3.png",
        "alt": "Map of the Playa del Carmen area, the nearest town.",
        "caption": "Playa del Carmen",
        "credit": "Unknown · CC BY 4.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/RivieraMayaMap.svg/960px-RivieraMayaMap.svg.png",
        "page": "https://commons.wikimedia.org/wiki/File:RivieraMayaMap.svg",
        "alt": "The coastal strip from Cancún to Tulum.",
        "caption": "Riviera Maya map",
        "credit": "JMPerez · Public domain · Wikimedia Commons"
      },
      {
        "file": "https://upload.wikimedia.org/wikipedia/commons/7/70/Reef_snorkeler.jpg_unscaled",
        "page": "https://commons.wikimedia.org/wiki/File:Reef_snorkeler.jpg",
        "alt": "A snorkeller over a reef (not at the hotel).",
        "caption": "Snorkelling",
        "credit": "Masato Ikeda · CC BY 2.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a3/Green_sea_turtle_%28Chelonia_mydas%29_Moorea.jpg/960px-Green_sea_turtle_%28Chelonia_mydas%29_Moorea.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Green_sea_turtle_(Chelonia_mydas)_Moorea.jpg",
        "alt": "Sea turtles nest on Riviera Maya beaches (photo taken in Moorea).",
        "caption": "Green sea turtle",
        "credit": "Charles J. Sharp · CC BY-SA 4.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f6/Similan_Dive_Center_-_great_whale_shark.jpg/960px-Similan_Dive_Center_-_great_whale_shark.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Similan_Dive_Center_-_great_whale_shark.jpg",
        "alt": "Whale sharks visit these waters in summer (photo taken in Thailand).",
        "caption": "Whale shark",
        "credit": "Abe Khao Lak · CC BY-SA 4.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Tursiops_truncatus_01.jpg/960px-Tursiops_truncatus_01.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Tursiops_truncatus_01.jpg",
        "alt": "Dolphins live in the Caribbean Sea.",
        "caption": "Bottlenose dolphin",
        "credit": "NASA · Public domain · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/Manatee_with_calf.PD_-_colour_corrected.jpg/960px-Manatee_with_calf.PD_-_colour_corrected.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Manatee_with_calf.PD_-_colour_corrected.jpg",
        "alt": "West Indian manatees are found in the Caribbean.",
        "caption": "Manatee and calf",
        "credit": "Galen Rathbun · Public domain · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/21/American_Flamingo_JG.jpg/960px-American_Flamingo_JG.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:American_Flamingo_JG.jpg",
        "alt": "Flamingos are found along the Yucatán coast.",
        "caption": "American flamingo",
        "credit": "JeffreyGammon · CC BY 4.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/47/Scarlet_macaw_%28Ara_macao_cyanopterus%29_Copan.jpg/960px-Scarlet_macaw_%28Ara_macao_cyanopterus%29_Copan.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Scarlet_macaw_(Ara_macao_cyanopterus)_Copan.jpg",
        "alt": "Scarlet macaws are a Central American bird (photo taken in Honduras).",
        "caption": "Scarlet macaw",
        "credit": "Charles J. Sharp · CC BY-SA 4.0 · Wikimedia Commons"
      },
      {
        "file": "https://upload.wikimedia.org/wikipedia/commons/0/0a/Standing_jaguar.jpg_unscaled",
        "page": "https://commons.wikimedia.org/wiki/File:Standing_jaguar.jpg",
        "alt": "Jaguars still roam Yucatán jungles.",
        "caption": "Jaguar",
        "credit": "USFWS · Public domain · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/76/Blue_Linckia_Starfish.JPG/960px-Blue_Linckia_Starfish.JPG",
        "page": "https://commons.wikimedia.org/wiki/File:Blue_Linckia_Starfish.JPG",
        "alt": "A reef starfish (photo taken in the Pacific).",
        "caption": "Blue starfish",
        "credit": "Richard Ling · CC BY-SA 3.0 · Wikimedia Commons"
      },
      {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d7/Wet%27n%27Wild_Water_World_Australia_Mach_5.jpg/960px-Wet%27n%27Wild_Water_World_Australia_Mach_5.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Wet%27n%27Wild_Water_World_Australia_Mach_5.jpg",
        "alt": "What a big water slide looks like (a waterpark in Australia, not the hotel).",
        "caption": "Water slide",
        "credit": "Koala:Bear · CC BY-SA 2.0 · Wikimedia Commons"
      }
    ],
    // Amenities at the hotel itself. kind: 'included' (in the stay) or 'extra' (may cost more).
    amenities: [
      { icon: '🧸', name: 'Xiquillos kids club', kind: 'included', src: S.kids,
        text: 'The resort kids club, in Casa Luna: role play, crafts and games with supervised play. The hotel lists ages 5 to 9; a travel listing says 4 to 12 and notes evening sessions can cost extra.',
        rule: { minAgeYears: 5, unconfirmed: 'Ages are listed as 5–9 by the hotel and 4–12 by a travel site. Ask the front desk.' } },
      { icon: '🧩', name: 'Lunateca toy library', kind: 'included', src: S.kids,
        text: 'A parent-and-toddler play library with early-learning screens and puzzles, for ages 0 to 4.',
        rule: { maxAgeYears: 4 } },
      { icon: '🐙', name: 'Octopus pool and slides', kind: 'included', src: S.ent,
        text: 'An octopus-shaped pool in Casa Viento with a climbing area and wading pool, plus a family pool with four slides at Casa Vida.',
        rule: { unconfirmed: 'No height or age limit was published for the slides. Ask the lifeguards on arrival.' } },
      { icon: '🏊', name: 'Family pools and beach', kind: 'included', src: S.blogFam,
        text: 'Resort pools and beach time, with kayaking and snorkelling equipment listed as included. Young swimmers should stay with an adult.',
        rule: {} },
      { icon: '🎨', name: 'Daily activities and shows', kind: 'included', src: S.ent,
        text: 'Entertainment and activities are part of the stay; the resort publishes the daily schedule.',
        rule: {} },
      { icon: '🍽️', name: 'Kid-friendly restaurants', kind: 'included', src: S.hotel,
        text: 'Dining is part of the all-inclusive stay, with several restaurants across the resort.',
        rule: {} },
      { icon: '🧑‍🤝‍🧑', name: 'Teen space (not for DJ yet)', kind: 'extra', src: S.blogFam,
        text: 'A teen space, listed as exclusive to guests of one hotel house.',
        rule: { minAgeYears: 13 } }
    ],
    // Parks and tours included with the stay, and the child rules the parks publish.
    attractions: [
      { icon: '🐬', name: 'Xcaret park: Children’s World', kind: 'included', src: S.blogKids,
        text: 'A play area for little ones inside the Xcaret park, listed as open 9 a.m. to 6 p.m.',
        rule: { unconfirmed: 'No age or height limit published for Children’s World. Ask at the park entrance.' } },
      { icon: '🐠', name: 'Xel-Há: snorkelling and river tubing', kind: 'included', src: S.hotel,
        text: 'A nature park for snorkelling and floating, included with the stay. A grown-up should stay in the water with DJ.',
        rule: { unconfirmed: 'Individual Xel-Há activities have their own height rules. Check the park map.' } },
      { icon: '🛶', name: 'Xplor: rafts and stalactite river swim', kind: 'included', src: S.xplor,
        text: 'Paddle through caves and float a cool underground river. Minimum height 1.00 m (39.4 in) per Xcaret’s FAQ; the park minimum age is 5.',
        rule: { minAgeYears: 5, minHeightCm: 100 } },
      { icon: '🚙', name: 'Xplor: amphibious vehicles and underground expedition', kind: 'included', src: S.xplorTix,
        text: 'Drive an amphibious truck through jungle and water, or explore caverns by foot. Minimum height 1.10 m (43.3 in).',
        rule: { minAgeYears: 5, minHeightCm: 110 } },
      { icon: '🌊', name: 'Xplor: Toboganxote waterslide', kind: 'included', src: S.xplorTix,
        text: 'A fast waterslide with a helmet and swimming required. Minimum height 1.30 m (51.2 in).',
        rule: { minAgeYears: 5, minHeightCm: 130 } },
      { icon: '🪢', name: 'Xplor: ziplines', kind: 'included', src: S.xplorTix,
        text: 'Long lines through jungle and caves. Minimum height 1.40 m (55.1 in) and 40 kg.',
        rule: { minAgeYears: 5, minHeightCm: 140 } },
      { icon: '🧗', name: 'Xavage: most adventure activities', kind: 'included', src: S.xavage,
        text: 'The adventure park. Minimum age 5; most activities need 1.20 m (47.2 in) and a weight under 136 kg.',
        rule: { minAgeYears: 5, minHeightCm: 120 } },
      { icon: '🔭', name: 'Xenses and Xenotes', kind: 'included', src: S.hotel,
        text: 'Two more parks listed as included with the stay.',
        rule: { unconfirmed: 'Several Xenotes thrills have height limits. Check at the entrance.' } }
    ],
    notes: [
      '45 inches is 114.3 cm. Park heights are measured at the gate with shoes on; plan for the gate measure, not home.',
      'The checker shows how many inches are left to grow for each thing that says Not yet.',
      'Rules change and sources disagree. Treat everything here as a planning guide and confirm with the resort before you go.'
    ]
  };
  global.VoyageTrip = trip;
  if (typeof module !== 'undefined' && module.exports) module.exports = trip;
})(typeof window !== 'undefined' ? window : globalThis);
