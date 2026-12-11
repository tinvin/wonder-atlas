/* Voyage tab content: DJ's trip guide to Hotel Xcaret México and the parks that come with the stay.
   Original text. Photos are linked from Wikimedia Commons with their credits (see `photos`); they
   are not stored in Git. Rules come from the parks' and hotel's own pages and family travel reviews
   read in December 2026. Where sources disagree or say nothing, the rule is marked unconfirmed so
   the badge says "ask" rather than "yes". Confirm with the resort before booking. */
(function (global) {
  'use strict';
  var S = {
    hotelKids: 'https://www.hotelxcaretmexico.com/en/xcaret-kids',
    hotelFun: 'https://www.hotelxcaretmexico.com/en/entertainment/',
    hotelIncl: 'https://www.hotelxcaretmexico.com/en/experiences/',
    hotelGallery: 'https://www.hotelxcaretmexico.com/en/',
    familyReview: 'https://www.thefamilyvoyage.com/hotel-xcaret-mexico-review-with-kids/',
    xcaretKids: 'https://blog.xcaret.com/en/10-things-that-will-amaze-your-kids-in-xcaret/',
    xcaretChildren: 'https://xcaret.com/en/attractions/world-of-children',
    xelhaChildren: 'https://www.xcaret.com/en/xelha-attractions/children-world/',
    xelhaLighthouse: 'https://www.xelha.com/en/attractions/scenic-lighthouse/',
    xelhaKids: 'https://blog.xcaret.com/en/10-activities-for-children-at-xelha',
    xplorFaq: 'https://www.xcaret.com/en/faqs/xplor/',
    xplorTix: 'https://xcaret.com/en/parks-and-tours/xplor-admission/',
    xavageFaq: 'https://www.xcaret.com/en/faqs/xavage/'
  };

  var trip = {
    traveller: 'DJ',
    defaults: { age: 5, heightInches: 45 },
    kicker: 'DJ’s trip guide',
    title: 'Adventure at Xcaret!',
    lead: 'Our hotel by the Caribbean Sea, and the giant parks next door: water slides, secret caves, jungle animals and an aquarium full of fish. Every activity says if DJ can go.',
    hero: 'h_canal',
    // Filled from Wikimedia Commons: id -> {file, big, page, alt, caption, credit}.
    photos: {
      "hero": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Xcaret-vista_a_la_playa.jpg/960px-Xcaret-vista_a_la_playa.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Xcaret-vista_a_la_playa.jpg/1280px-Xcaret-vista_a_la_playa.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret-vista_a_la_playa.jpg",
        "alt": "A sunny bay with palm trees, a thatched hut and people swimming in turquoise water.",
        "caption": "The Xcaret beach",
        "credit": "Gomezjanette · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "cove": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Xcaret_2004.jpg/960px-Xcaret_2004.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Xcaret_2004.jpg/1280px-Xcaret_2004.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_2004.jpg",
        "alt": "Rocky coves of clear blue sea with thatched umbrellas.",
        "caption": "Turquoise coves",
        "credit": "P.Fossas · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "beach": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/The_Beach_at_Xcaret_Park.jpg/960px-The_Beach_at_Xcaret_Park.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/The_Beach_at_Xcaret_Park.jpg/1280px-The_Beach_at_Xcaret_Park.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:The_Beach_at_Xcaret_Park.jpg",
        "alt": "A palm tree leaning over a quiet beach and the sea.",
        "caption": "A palm tree beach",
        "credit": "FeldBum · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "lagoon": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/95/Xcaret_05.JPG/960px-Xcaret_05.JPG",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/95/Xcaret_05.JPG/1280px-Xcaret_05.JPG",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_05.JPG",
        "alt": "A lagoon with rocks, palms and thatched huts by the sea.",
        "caption": "The lagoon",
        "credit": "Juan Carlos Garcia · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "buses": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4d/Xcaret_-_Autobuses_de_Colores.jpg/960px-Xcaret_-_Autobuses_de_Colores.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4d/Xcaret_-_Autobuses_de_Colores.jpg/1280px-Xcaret_-_Autobuses_de_Colores.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_-_Autobuses_de_Colores.jpg",
        "alt": "A row of brightly painted buses parked under trees.",
        "caption": "The colourful buses",
        "credit": "Joaquin Moreno · CC BY 2.0 · Wikimedia Commons"
      },
      "entrance": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fa/Xcaret_-_panoramio_%281%29.jpg/960px-Xcaret_-_panoramio_%281%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fa/Xcaret_-_panoramio_%281%29.jpg/1280px-Xcaret_-_panoramio_%281%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_-_panoramio_(1).jpg",
        "alt": "A stone archway with XCARET carved on a big rock in front.",
        "caption": "The Xcaret gate",
        "credit": "jc_castaneda · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "letters": {
        "file": "https://upload.wikimedia.org/wikipedia/commons/3/30/Xcaret_Letras.jpg",
        "big": "https://upload.wikimedia.org/wikipedia/commons/3/30/Xcaret_Letras.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_Letras.jpg",
        "alt": "Giant XCARET stone letters with pink flamingos in front.",
        "caption": "Flamingos by the big letters",
        "credit": "Tativert · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "map": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/68/Map_of_Xcaret.jpg/960px-Map_of_Xcaret.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/68/Map_of_Xcaret.jpg/1280px-Map_of_Xcaret.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Map_of_Xcaret.jpg",
        "alt": "A big colourful map of Xcaret park.",
        "caption": "The park map",
        "credit": "Leonora (Ellie) Enking · CC BY-SA 2.0 · Wikimedia Commons"
      },
      "slidepool": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Xcaret_parque_tem%C3%A1tico.jpg/960px-Xcaret_parque_tem%C3%A1tico.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Xcaret_parque_tem%C3%A1tico.jpg/1280px-Xcaret_parque_tem%C3%A1tico.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_parque_tem%C3%A1tico.jpg",
        "alt": "A natural sea-water pool with a white slide, beside thatched huts.",
        "caption": "A sea pool with a slide",
        "credit": "Karla Quiñonez · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "rivercave": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/61/Xcaretcave.jpg/960px-Xcaretcave.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/61/Xcaretcave.jpg/1280px-Xcaretcave.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaretcave.jpg",
        "alt": "A narrow canyon of rock with a river running into a dark cave.",
        "caption": "The underground river",
        "credit": "Dylanpack · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "cavewater": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/Xcaret_01.JPG/960px-Xcaret_01.JPG",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/Xcaret_01.JPG/1280px-Xcaret_01.JPG",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_01.JPG",
        "alt": "Blue-green water under a low rocky cave roof.",
        "caption": "Cave over the water",
        "credit": "Juan Carlos Garcia · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "cenote": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/45/Xcaret_-_panoramio_%282%29.jpg/960px-Xcaret_-_panoramio_%282%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/45/Xcaret_-_panoramio_%282%29.jpg/1280px-Xcaret_-_panoramio_%282%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_-_panoramio_(2).jpg",
        "alt": "A clear blue pool in a rocky hollow surrounded by plants.",
        "caption": "A jungle pool",
        "credit": "jc_castaneda · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "river": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d0/Xcaret_Pond.jpg/960px-Xcaret_Pond.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d0/Xcaret_Pond.jpg/1280px-Xcaret_Pond.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_Pond.jpg",
        "alt": "A calm river winding through green jungle.",
        "caption": "The jungle river",
        "credit": "AMAPO · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "riverstart": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Xcaret_actividades_en_el_parque.jpg/960px-Xcaret_actividades_en_el_parque.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Xcaret_actividades_en_el_parque.jpg/1280px-Xcaret_actividades_en_el_parque.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_actividades_en_el_parque.jpg",
        "alt": "People with life jackets at steps leading into a river.",
        "caption": "Getting into the river",
        "credit": "Karla Quiñonez · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "waterfall": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Xcaret_waterfall.jpg/960px-Xcaret_waterfall.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Xcaret_waterfall.jpg/1280px-Xcaret_waterfall.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_waterfall.jpg",
        "alt": "A small waterfall tumbling over mossy rocks.",
        "caption": "A jungle waterfall",
        "credit": "Van helsing · CC BY 2.5 · Wikimedia Commons"
      },
      "stalactites": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Xplor%2C_Mexico_-_panoramio_%288%29.jpg/960px-Xplor%2C_Mexico_-_panoramio_%288%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Xplor%2C_Mexico_-_panoramio_%288%29.jpg/1280px-Xplor%2C_Mexico_-_panoramio_%288%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor,_Mexico_-_panoramio_(8).jpg",
        "alt": "Long pale stalactites hanging from a cave roof.",
        "caption": "Stone icicles",
        "credit": "Николай Максимович · CC BY 3.0 · Wikimedia Commons"
      },
      "bigstal": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/Xplor%2C_Mexico_-_panoramio_%287%29.jpg/960px-Xplor%2C_Mexico_-_panoramio_%287%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/Xplor%2C_Mexico_-_panoramio_%287%29.jpg/1280px-Xplor%2C_Mexico_-_panoramio_%287%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor,_Mexico_-_panoramio_(7).jpg",
        "alt": "One huge glowing stalactite hanging in a dark cave.",
        "caption": "A giant stalactite",
        "credit": "Николай Максимович · CC BY 3.0 · Wikimedia Commons"
      },
      "caveroom": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a4/Xplor%2C_Mexico_-_panoramio_%286%29.jpg/960px-Xplor%2C_Mexico_-_panoramio_%286%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a4/Xplor%2C_Mexico_-_panoramio_%286%29.jpg/1280px-Xplor%2C_Mexico_-_panoramio_%286%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor,_Mexico_-_panoramio_(6).jpg",
        "alt": "A wide cave with rows of stalactites and a lit floor.",
        "caption": "The cave room",
        "credit": "Николай Максимович · CC BY 3.0 · Wikimedia Commons"
      },
      "caveriver": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Xplor%2C_Mexico_-_panoramio.jpg/960px-Xplor%2C_Mexico_-_panoramio.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Xplor%2C_Mexico_-_panoramio.jpg/1280px-Xplor%2C_Mexico_-_panoramio.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor,_Mexico_-_panoramio.jpg",
        "alt": "A glowing cave with a still underground river.",
        "caption": "The cave river",
        "credit": "Николай Максимович · CC BY 3.0 · Wikimedia Commons"
      },
      "sinkhole": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/Xplor%2C_Mexico_-_panoramio_%285%29.jpg/960px-Xplor%2C_Mexico_-_panoramio_%285%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/Xplor%2C_Mexico_-_panoramio_%285%29.jpg/1280px-Xplor%2C_Mexico_-_panoramio_%285%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor,_Mexico_-_panoramio_(5).jpg",
        "alt": "Sunlight pouring through a round hole in a cave ceiling.",
        "caption": "A hole in the cave roof",
        "credit": "Николай Максимович · CC BY 3.0 · Wikimedia Commons"
      },
      "cavestone": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Xplor%2C_Mexico_-_panoramio_%282%29.jpg/960px-Xplor%2C_Mexico_-_panoramio_%282%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Xplor%2C_Mexico_-_panoramio_%282%29.jpg/1280px-Xplor%2C_Mexico_-_panoramio_%282%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor,_Mexico_-_panoramio_(2).jpg",
        "alt": "Stalactites over a carved stone in a cave.",
        "caption": "Inside the Xplor caves",
        "credit": "Николай Максимович · CC BY 3.0 · Wikimedia Commons"
      },
      "xplorpool": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/71/Xplor%2C_Mexico_-_panoramio_%2810%29.jpg/960px-Xplor%2C_Mexico_-_panoramio_%2810%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/71/Xplor%2C_Mexico_-_panoramio_%2810%29.jpg/1280px-Xplor%2C_Mexico_-_panoramio_%2810%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor,_Mexico_-_panoramio_(10).jpg",
        "alt": "A shallow turquoise pool under palm trees.",
        "caption": "A splash pool",
        "credit": "Николай Максимович · CC BY 3.0 · Wikimedia Commons"
      },
      "xplorsign": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f0/Route_307_%28Xplor_adventure_park%29%2C_Quintana_Roo%2C_Mexico_2.jpg/960px-Route_307_%28Xplor_adventure_park%29%2C_Quintana_Roo%2C_Mexico_2.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f0/Route_307_%28Xplor_adventure_park%29%2C_Quintana_Roo%2C_Mexico_2.jpg/1280px-Route_307_%28Xplor_adventure_park%29%2C_Quintana_Roo%2C_Mexico_2.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Route_307_(Xplor_adventure_park),_Quintana_Roo,_Mexico_2.jpg",
        "alt": "Big XPLOR letters at the park entrance with tall towers behind.",
        "caption": "Welcome to Xplor",
        "credit": "Sharon Hahn Darlin · CC BY 2.0 · Wikimedia Commons"
      },
      "xplorview": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Vista_Parque_Xplor_desde_torre_esc%C3%A9nica.JPG/960px-Vista_Parque_Xplor_desde_torre_esc%C3%A9nica.JPG",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Vista_Parque_Xplor_desde_torre_esc%C3%A9nica.JPG/1280px-Vista_Parque_Xplor_desde_torre_esc%C3%A9nica.JPG",
        "page": "https://commons.wikimedia.org/wiki/File:Vista_Parque_Xplor_desde_torre_esc%C3%A9nica.JPG",
        "alt": "Green jungle seen from high up, with zipline towers poking out.",
        "caption": "Xplor from the top of a tower",
        "credit": "Jose David Martinez Ramirez · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "zipline": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/07/Tirolesasxplor.jpg/960px-Tirolesasxplor.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/07/Tirolesasxplor.jpg/1280px-Tirolesasxplor.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Tirolesasxplor.jpg",
        "alt": "A person flying high on a zipline across a blue sky.",
        "caption": "Flying on the zipline",
        "credit": "Angelique800326 · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "xplorflowers": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/Xplor.jpg/960px-Xplor.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/Xplor.jpg/1280px-Xplor.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xplor.jpg",
        "alt": "XPLOR spelled in yellow flowers on a grassy hill.",
        "caption": "The flower sign",
        "credit": "Alexander J · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "xelhacoast": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bf/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2841917%29.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2841917%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bf/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2841917%29.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2841917%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez_(41917).jpg",
        "alt": "A rocky inlet of calm water with jungle all around.",
        "caption": "The Xel-Há lagoon",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelhapool": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/38/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/38/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez.jpg",
        "alt": "A narrow channel of clear green water between rocks.",
        "caption": "Clear jungle water",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelhapool2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2853649%29.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2853649%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2853649%29.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2853649%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez_(53649).jpg",
        "alt": "A clear pool with stepping stones and rocks.",
        "caption": "See-through water",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelhaturtles": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8f/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2856109%29.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2856109%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8f/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2856109%29.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2856109%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez_(56109).jpg",
        "alt": "Sea turtles swimming in a clear rocky pool.",
        "caption": "Turtles in the pool",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelharay": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2872872%29.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2872872%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2872872%29.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2872872%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez_(72872).jpg",
        "alt": "A stingray gliding over a pool floor.",
        "caption": "A stingray",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelhacroc": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2860854%29.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2860854%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2860854%29.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2860854%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez_(60854).jpg",
        "alt": "A crocodile lying on pale sand among plants.",
        "caption": "A crocodile resting",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelhamacaws": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2864397%29.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2864397%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2864397%29.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2864397%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez_(64397).jpg",
        "alt": "Red, yellow and blue macaws perched on branches.",
        "caption": "Macaws",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelhamacaws2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2830614%29.jpg/960px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2830614%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2830614%29.jpg/1280px-Xel-H%C3%A1_Park%2C_Carretera_Chetumal_Puerto_Ju%C3%A1rez_%2830614%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xel-H%C3%A1_Park,_Carretera_Chetumal_Puerto_Ju%C3%A1rez_(30614).jpg",
        "alt": "Bright scarlet macaws sitting on wooden perches in a garden.",
        "caption": "More macaws",
        "credit": "Lee Vilenski · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "xelhabeach": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Beach_Xelha_-_panoramio.jpg/960px-Beach_Xelha_-_panoramio.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Beach_Xelha_-_panoramio.jpg/1280px-Beach_Xelha_-_panoramio.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Beach_Xelha_-_panoramio.jpg",
        "alt": "A white sand beach with palm trees.",
        "caption": "Xel-Há beach",
        "credit": "René Bongard · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "aquarium": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/11/Acuario_en_Xcaret2.jpg/960px-Acuario_en_Xcaret2.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/11/Acuario_en_Xcaret2.jpg/1280px-Acuario_en_Xcaret2.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Acuario_en_Xcaret2.jpg",
        "alt": "Purple and pink corals and sponges in an aquarium tank.",
        "caption": "The coral reef aquarium",
        "credit": "Karla Quiñonez · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "aquarium2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/Acuario_en_Xcaret.jpg/960px-Acuario_en_Xcaret.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/Acuario_en_Xcaret.jpg/1280px-Acuario_en_Xcaret.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Acuario_en_Xcaret.jpg",
        "alt": "Colourful coral and a round yellow sponge in a dark tank.",
        "caption": "Reef tank",
        "credit": "Karla Quiñonez · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "jelly": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/Acuario_en_Xcaret3.jpg/960px-Acuario_en_Xcaret3.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/Acuario_en_Xcaret3.jpg/1280px-Acuario_en_Xcaret3.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Acuario_en_Xcaret3.jpg",
        "alt": "A see-through jellyfish with long tentacles in blue water.",
        "caption": "A jellyfish",
        "credit": "Karla Quiñonez · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "flatfish": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ac/Flat_fish_at_Xcaret_2.jpg/960px-Flat_fish_at_Xcaret_2.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ac/Flat_fish_at_Xcaret_2.jpg/1280px-Flat_fish_at_Xcaret_2.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Flat_fish_at_Xcaret_2.jpg",
        "alt": "A pale ray resting on a sandy tank floor.",
        "caption": "A ray on the sand",
        "credit": "César Rincón · CC BY 2.0 · Wikimedia Commons"
      },
      "turtle": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Tortuga_del_Acuario_Xcaret_-_panoramio.jpg/960px-Tortuga_del_Acuario_Xcaret_-_panoramio.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Tortuga_del_Acuario_Xcaret_-_panoramio.jpg/1280px-Tortuga_del_Acuario_Xcaret_-_panoramio.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Tortuga_del_Acuario_Xcaret_-_panoramio.jpg",
        "alt": "A sea turtle swimming in clear blue water.",
        "caption": "A sea turtle",
        "credit": "jc_castaneda · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "turtle2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/02/Xcaret_04.JPG/960px-Xcaret_04.JPG",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/02/Xcaret_04.JPG/1280px-Xcaret_04.JPG",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_04.JPG",
        "alt": "A small turtle swimming in pale blue water.",
        "caption": "A little turtle",
        "credit": "Juan Carlos Garcia · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "dolphins": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/2009_Xcaret_-_Mexico_-_panoramio.jpg/960px-2009_Xcaret_-_Mexico_-_panoramio.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/2009_Xcaret_-_Mexico_-_panoramio.jpg/1280px-2009_Xcaret_-_Mexico_-_panoramio.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:2009_Xcaret_-_Mexico_-_panoramio.jpg",
        "alt": "Two dolphins leaping out of the water by a wooden dock.",
        "caption": "Jumping dolphins",
        "credit": "Silvio Chiozini · CC BY 3.0 · Wikimedia Commons"
      },
      "jaguar": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Pic_World_Fotografie_%28219875097%29.jpeg/960px-Pic_World_Fotografie_%28219875097%29.jpeg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Pic_World_Fotografie_%28219875097%29.jpeg/1280px-Pic_World_Fotografie_%28219875097%29.jpeg",
        "page": "https://commons.wikimedia.org/wiki/File:Pic_World_Fotografie_(219875097).jpeg",
        "alt": "A jaguar with golden spotted fur looking to the side.",
        "caption": "A jaguar",
        "credit": "Bernd Martin · CC BY 3.0 · Wikimedia Commons"
      },
      "jaguar2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2f/Pic_World_Fotografie_%28219875081%29.jpeg/960px-Pic_World_Fotografie_%28219875081%29.jpeg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2f/Pic_World_Fotografie_%28219875081%29.jpeg/1280px-Pic_World_Fotografie_%28219875081%29.jpeg",
        "page": "https://commons.wikimedia.org/wiki/File:Pic_World_Fotografie_(219875081).jpeg",
        "alt": "A jaguar staring straight ahead in the shade.",
        "caption": "Jaguar face",
        "credit": "Bernd Martin · CC BY 3.0 · Wikimedia Commons"
      },
      "jaguar3": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Bigcats_%2817892303602%29.jpg/960px-Bigcats_%2817892303602%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Bigcats_%2817892303602%29.jpg/1280px-Bigcats_%2817892303602%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Bigcats_(17892303602).jpg",
        "alt": "A jaguar lying on green grass beside a rock.",
        "caption": "A jaguar resting",
        "credit": "john581 · CC BY 2.0 · Wikimedia Commons"
      },
      "flamingos": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Xcaret_06.JPG/960px-Xcaret_06.JPG",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Xcaret_06.JPG/1280px-Xcaret_06.JPG",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_06.JPG",
        "alt": "Pink flamingos standing in a green pond under a rock wall.",
        "caption": "Flamingo pond",
        "credit": "Juan Carlos Garcia · CC BY-SA 3.0 · Wikimedia Commons"
      },
      "flamingo": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/55/Flamingos_At_Xcaret_Park_%2820510395%29.jpeg/960px-Flamingos_At_Xcaret_Park_%2820510395%29.jpeg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/55/Flamingos_At_Xcaret_Park_%2820510395%29.jpeg/1280px-Flamingos_At_Xcaret_Park_%2820510395%29.jpeg",
        "page": "https://commons.wikimedia.org/wiki/File:Flamingos_At_Xcaret_Park_(20510395).jpeg",
        "alt": "A flamingo tucking its head into its pink feathers.",
        "caption": "Flamingo nap",
        "credit": "Jorge Medrano · CC BY 3.0 · Wikimedia Commons"
      },
      "butterflies": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/Butterfly_Enclosure_Net_Xcaret.jpg/960px-Butterfly_Enclosure_Net_Xcaret.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/Butterfly_Enclosure_Net_Xcaret.jpg/1280px-Butterfly_Enclosure_Net_Xcaret.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Butterfly_Enclosure_Net_Xcaret.jpg",
        "alt": "A huge net roof over a garden of big green leaves.",
        "caption": "The butterfly house",
        "credit": "Henrysz · CC BY 4.0 · Wikimedia Commons"
      },
      "macaw": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Great_Green_Macaw_head.jpg/960px-Great_Green_Macaw_head.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Great_Green_Macaw_head.jpg/1280px-Great_Green_Macaw_head.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Great_Green_Macaw_head.jpg",
        "alt": "Close-up of a green macaw with a red forehead.",
        "caption": "A great green macaw",
        "credit": "Henrysz · CC BY 4.0 · Wikimedia Commons"
      },
      "parrot": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/Yellow-headed_Amazon_parrot_Amazona_oratrix_XCaret_1472.jpg/960px-Yellow-headed_Amazon_parrot_Amazona_oratrix_XCaret_1472.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/Yellow-headed_Amazon_parrot_Amazona_oratrix_XCaret_1472.jpg/1280px-Yellow-headed_Amazon_parrot_Amazona_oratrix_XCaret_1472.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Yellow-headed_Amazon_parrot_Amazona_oratrix_XCaret_1472.jpg",
        "alt": "A green parrot with a yellow head climbing a branch.",
        "caption": "A yellow-headed parrot",
        "credit": "ImagePerson · CC BY 4.0 · Wikimedia Commons"
      },
      "scarlet": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Guacamayo_-_Parque_XCARET.jpg/960px-Guacamayo_-_Parque_XCARET.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Guacamayo_-_Parque_XCARET.jpg/1280px-Guacamayo_-_Parque_XCARET.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Guacamayo_-_Parque_XCARET.jpg",
        "alt": "A red, yellow and blue macaw on a perch.",
        "caption": "A scarlet macaw",
        "credit": "Rjcastillo · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "iguana": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c5/Iguana_a-plenty_at_Xcaret.jpg/960px-Iguana_a-plenty_at_Xcaret.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c5/Iguana_a-plenty_at_Xcaret.jpg/1280px-Iguana_a-plenty_at_Xcaret.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Iguana_a-plenty_at_Xcaret.jpg",
        "alt": "A spiky grey iguana lying on a rock.",
        "caption": "An iguana",
        "credit": "Derek Kaczmarczyk from Naperville, US · CC BY 2.0 · Wikimedia Commons"
      },
      "raccoon": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Procyon_lotor_raccoon_Yucatan_0924.jpg/960px-Procyon_lotor_raccoon_Yucatan_0924.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Procyon_lotor_raccoon_Yucatan_0924.jpg/1280px-Procyon_lotor_raccoon_Yucatan_0924.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Procyon_lotor_raccoon_Yucatan_0924.jpg",
        "alt": "A small raccoon peeking out from between rocks.",
        "caption": "A raccoon",
        "credit": "ImagePerson · CC0 · Wikimedia Commons"
      },
      "croc": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Xcaret-Cocodrilo.jpg/960px-Xcaret-Cocodrilo.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Xcaret-Cocodrilo.jpg/1280px-Xcaret-Cocodrilo.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret-Cocodrilo.jpg",
        "alt": "A crocodile lying in the shade.",
        "caption": "A crocodile",
        "credit": "Ezarate · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "fireball": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d4/Mayan_Flaming_Hockey_%284390877812%29.jpg/960px-Mayan_Flaming_Hockey_%284390877812%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d4/Mayan_Flaming_Hockey_%284390877812%29.jpg/1280px-Mayan_Flaming_Hockey_%284390877812%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Mayan_Flaming_Hockey_(4390877812).jpg",
        "alt": "Players with sticks hitting a flaming ball across a dark stage.",
        "caption": "The fire-ball game",
        "credit": "Tony Hisgett from Birmingham, UK · CC BY 2.0 · Wikimedia Commons"
      },
      "fireball2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Mayan_Flaming_Hockey_3_%284390887810%29.jpg/960px-Mayan_Flaming_Hockey_3_%284390887810%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Mayan_Flaming_Hockey_3_%284390887810%29.jpg/1280px-Mayan_Flaming_Hockey_3_%284390887810%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Mayan_Flaming_Hockey_3_(4390887810).jpg",
        "alt": "A player chasing a flaming ball on a blue-lit stage.",
        "caption": "Fire hockey",
        "credit": "Tony Hisgett from Birmingham, UK · CC BY 2.0 · Wikimedia Commons"
      },
      "warriors": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/74/Mayan_evening_4_%284390829270%29.jpg/960px-Mayan_evening_4_%284390829270%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/74/Mayan_evening_4_%284390829270%29.jpg/1280px-Mayan_evening_4_%284390829270%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Mayan_evening_4_(4390829270).jpg",
        "alt": "Performers with tall green feather headdresses and torches.",
        "caption": "Feathered warriors",
        "credit": "Tony Hisgett from Birmingham, UK · CC BY 2.0 · Wikimedia Commons"
      },
      "dancers": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bd/Mexican_Dancers_1_%284390324697%29.jpg/960px-Mexican_Dancers_1_%284390324697%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bd/Mexican_Dancers_1_%284390324697%29.jpg/1280px-Mexican_Dancers_1_%284390324697%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Mexican_Dancers_1_(4390324697).jpg",
        "alt": "A dancer swirling a huge red and gold skirt beside a man in a sombrero.",
        "caption": "Twirling dresses",
        "credit": "Tony Hisgett from Birmingham, UK · CC BY 2.0 · Wikimedia Commons"
      },
      "cowboy": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Mexican_Cowboy_%284390321723%29.jpg/960px-Mexican_Cowboy_%284390321723%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Mexican_Cowboy_%284390321723%29.jpg/1280px-Mexican_Cowboy_%284390321723%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Mexican_Cowboy_(4390321723).jpg",
        "alt": "A charro on a white horse spinning a rope.",
        "caption": "A trick rider",
        "credit": "Tony Hisgett from Birmingham, UK · CC BY 2.0 · Wikimedia Commons"
      },
      "finale": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/Xcaret_Mexico_evening_Finale_%284391102766%29.jpg/960px-Xcaret_Mexico_evening_Finale_%284391102766%29.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/Xcaret_Mexico_evening_Finale_%284391102766%29.jpg/1280px-Xcaret_Mexico_evening_Finale_%284391102766%29.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xcaret_Mexico_evening_Finale_(4391102766).jpg",
        "alt": "A huge stage full of performers waving flags.",
        "caption": "The big finale",
        "credit": "Tony Hisgett from Birmingham, UK · CC BY 2.0 · Wikimedia Commons"
      },
      "voladores": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Voladores_At_Xcaret_1.jpg/960px-Voladores_At_Xcaret_1.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Voladores_At_Xcaret_1.jpg/1280px-Voladores_At_Xcaret_1.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Voladores_At_Xcaret_1.jpg",
        "alt": "Performers hanging from ropes spinning around a tall pole.",
        "caption": "The flying dancers",
        "credit": "Henrysz · CC BY 4.0 · Wikimedia Commons"
      },
      "voladores2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b1/Voladores_At_Xcaret_2.jpg/960px-Voladores_At_Xcaret_2.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b1/Voladores_At_Xcaret_2.jpg/1280px-Voladores_At_Xcaret_2.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Voladores_At_Xcaret_2.jpg",
        "alt": "Two dancers flying upside down on ropes.",
        "caption": "Spinning upside down",
        "credit": "Henrysz · CC BY 4.0 · Wikimedia Commons"
      },
      "mayadance": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/Spirit_ritual_of_Maya_Indians_in_Mexico.jpg/960px-Spirit_ritual_of_Maya_Indians_in_Mexico.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/Spirit_ritual_of_Maya_Indians_in_Mexico.jpg/1280px-Spirit_ritual_of_Maya_Indians_in_Mexico.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Spirit_ritual_of_Maya_Indians_in_Mexico.jpg",
        "alt": "Dancers in jaguar costumes around a small fire.",
        "caption": "A Maya dance",
        "credit": "Демяненко Юлиана Александровна · CC BY-SA 4.0 · Wikimedia Commons"
      },
      "riders": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/Reiter.jpg/960px-Reiter.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/Reiter.jpg/1280px-Reiter.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Reiter.jpg",
        "alt": "Riders in red and white on horses in front of an old building.",
        "caption": "Horse riders",
        "credit": "Jugiii · Copyrighted free use · Wikimedia Commons"
      },
      "xoximilco": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/db/Xoximilco%2C_Riviera_Maya%2C_Quintana_Roo%2C_Mexico_2021.jpg/960px-Xoximilco%2C_Riviera_Maya%2C_Quintana_Roo%2C_Mexico_2021.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/db/Xoximilco%2C_Riviera_Maya%2C_Quintana_Roo%2C_Mexico_2021.jpg/1280px-Xoximilco%2C_Riviera_Maya%2C_Quintana_Roo%2C_Mexico_2021.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Xoximilco,_Riviera_Maya,_Quintana_Roo,_Mexico_2021.jpg",
        "alt": "A colourful XOXIMILCO sign by the road.",
        "caption": "Xoximilco",
        "credit": "Sharon Hahn Darlin · CC BY 2.0 · Wikimedia Commons"
      },
      "h_view": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D46-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D46-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "The hotel buildings among green jungle beside the Caribbean Sea.",
        "caption": "Our hotel by the sea",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_room": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D112-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D112-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A hotel room with a sofa, and a balcony looking out to turquoise sea.",
        "caption": "A room with a sea view",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_balcony": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D114-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D114-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A balcony with a hammock looking over palm trees to the sea.",
        "caption": "Hammock on the balcony",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_tower": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D248-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D248-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A white tower on a rocky hill covered in plants.",
        "caption": "The tower on the hill",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_canal": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D263-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D263-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A long canal of blue water running between hotel buildings toward the sea.",
        "caption": "Water canals everywhere",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_canal2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D270-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D270-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "Palm trees and a canal leading through the hotel gardens.",
        "caption": "The garden canal",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_cove": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D486-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D486-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A sandy cove with paddleboards and calm green water, and a guide in Maya costume.",
        "caption": "Paddleboards at the hotel cove",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_monkey": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1076-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1076-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A small black monkey sitting on a wooden bridge.",
        "caption": "A monkey on the bridge!",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_seaview": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1191-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1191-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "The hotel and the jungle stretching along the sea.",
        "caption": "View from the top",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_pool2": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1774-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1774-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "Sun loungers standing in shallow blue water at the hotel pool.",
        "caption": "Loungers in the pool",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "h_pool": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1765-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1765-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "Big umbrellas and palm trees beside a blue pool.",
        "caption": "A hotel pool",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "x_cave": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1390-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1390-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A glowing cave entrance with a big stone carved XPLOR.",
        "caption": "The Xplor cave door",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "x_truck": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1393-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1393-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A green open-top truck parked on a jungle trail.",
        "caption": "An Xplor jungle truck",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "x_bridge": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1408-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1408-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "The view from a jungle truck crossing a wooden rope bridge.",
        "caption": "Over the rope bridge",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "x_gate": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1802-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1802-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "Big carved stones at the Xcaret park entrance hall.",
        "caption": "The Xcaret entrance",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      },
      "x_path": {
        "file": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/960px-seek%3D1803-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "big": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm/1280px-seek%3D1803-Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm.jpg",
        "page": "https://commons.wikimedia.org/wiki/File:Our_Stay_At_Hotel_Xcaret_Mexico_Luxury_All-Inclusive_Resort.webm",
        "alt": "A path between tall tropical plants and old gateposts.",
        "caption": "Into the park",
        "credit": "Video still: Violet Adazé · CC BY 3.0 · Wikimedia Commons",
        "video": true
      }
    },
    chapters: [
      { id: 'hotel', icon: '🏨', title: 'Our hotel', short: 'Hotel',
        kid: 'Hotel Xcaret México has pools, a beach, rivers to swim in, a kids club and a game room. All the food and fun are included.',
        photos: ["h_view", "h_canal", "h_pool2", "h_pool", "h_room", "h_balcony", "h_cove", "h_canal2", "h_tower", "h_seaview", "h_monkey"],
        more: { label: 'See the hotel’s own photos', href: S.hotelGallery },
        things: [
          { icon: '🐙', look: S.hotelFun, name: 'The octopus pool', where: 'Hotel · Casa Viento', src: S.hotelFun,
            text: 'A pool shaped like a giant octopus, with slides, a climbing area and a shallow splash pool.',
            rule: { unconfirmed: 'The hotel does not publish a height limit for the octopus slides. Ask a lifeguard.' } },
          { icon: '🧸', look: S.hotelKids, name: 'Xiquillos Kids Club', where: 'Hotel · Casa Luna', src: S.hotelKids,
            text: 'A kids club with games, crafts, dress-up and pretend play, with grown-ups who look after the children.',
            rule: { minAgeYears: 5, maxAgeYears: 9 } },
          { icon: '👨‍👩‍👦', name: 'Xiipal family club', where: 'Hotel', src: S.familyReview,
            text: 'A club where kids and parents play and make things together.',
            rule: { withAdult: true } },
          { icon: '🕹️', look: S.hotelGallery, name: 'Game room', where: 'Hotel', src: S.familyReview,
            text: 'Video games and arcade fun. Families say younger kids can visit with a grown-up.',
            rule: { withAdult: true } },
          { icon: '🏖️', photo: 'h_cove', name: 'Beach, rivers and kayaks', where: 'Hotel', src: S.hotelIncl,
            text: 'Swim in the sea and the hotel’s rivers, paddle a kayak, and look for fish with a snorkel.',
            rule: { withAdult: true } },
          { icon: '🏊', photo: 'h_pool2', name: 'Pools everywhere', where: 'Hotel', src: S.hotelFun,
            text: 'Long blue pools with palm trees, some with loungers right in the shallow water, and canals running between the buildings.',
            rule: { withAdult: true } },
          { icon: '🧩', name: 'Lunateca toy library', where: 'Hotel · Casa Luna', src: S.hotelKids,
            text: 'A play room for babies and toddlers up to age 4.',
            rule: { maxAgeYears: 4 } }
        ] },
      { id: 'slides', icon: '🌊', title: 'Water slides', short: 'Slides',
        kid: 'Whoosh! There are slides at the hotel pools and in the parks. Some need you to be tall, so check DJ’s badge.',
        photos: ["slidepool", "h_pool", "xplorpool", "h_pool2"],
        things: [
          { icon: '🐙', look: S.hotelFun, name: 'Hotel pool slides', where: 'Hotel · Casa Vida and Casa Viento', src: S.hotelFun,
            text: 'Family pools with slides made for kids, next to shallow water.',
            rule: { unconfirmed: 'No height rule is published for the hotel slides. Ask a lifeguard.' } },
          { icon: '🗼', look: S.xelhaLighthouse, name: 'Lighthouse slide', where: 'Xel-Há', src: S.xelhaLighthouse,
            text: 'Climb the tall lighthouse, look out over the jungle, then slide down into the water.',
            rule: { minHeightCm: 105 } },
          { icon: '🐊', look: S.xelhaChildren, name: 'Children’s World slide', where: 'Xel-Há', src: S.xelhaChildren,
            text: 'A water slide in the kids area, next to climbing ropes and a crocodile tunnel.',
            rule: { minHeightCm: 105, unconfirmed: 'Xel-Há lists 1.05 m, but one Xcaret blog says this slide is for kids over 6. Ask at the slide.' } },
          { icon: '🌀', look: S.xplorTix, name: 'Toboganxote', where: 'Xplor', src: S.xplorTix,
            text: 'A giant, fast slide that ends in a splash pool. You need a helmet and must know how to swim.',
            rule: { minAgeYears: 5, minHeightCm: 130 } }
        ] },
      { id: 'caves', icon: '🦇', title: 'Caves and underground rivers', short: 'Caves',
        kid: 'Under the jungle are caves full of stalactites, the stone icicles that hang from the roof. You can swim, float and paddle through them.',
        photos: ["x_cave", "stalactites", "bigstal", "caveriver", "sinkhole", "caveroom", "cavestone", "rivercave", "cavewater", "cenote", "river", "riverstart", "waterfall"],
        things: [
          { icon: '🏊', photo: 'rivercave', name: 'Underground rivers', where: 'Xcaret', src: S.xcaretKids,
            text: 'Float through cool, clear rivers that run through caves and tunnels, wearing a life jacket.',
            rule: { unconfirmed: 'Xcaret does not publish a height rule for the rivers. Life jackets are needed. Ask at the river entrance.' } },
          { icon: '🛶', photo: 'caveriver', name: 'Cave rafts', where: 'Xplor', src: S.xplorFaq,
            text: 'Paddle a little raft with your hands through a cave lit by lanterns.',
            rule: { minAgeYears: 5, minHeightCm: 100 } },
          { icon: '💧', photo: 'stalactites', name: 'Stalactite river swim', where: 'Xplor', src: S.xplorFaq,
            text: 'Swim through an underground river under hanging stalactites.',
            rule: { minAgeYears: 5, minHeightCm: 100 } },
          { icon: '🔦', photo: 'x_cave', name: 'Underground expedition', where: 'Xplor', src: S.xplorTix,
            text: 'Walk through hidden caverns and look for strange rock shapes.',
            rule: { minAgeYears: 5, minHeightCm: 110 } },
          { icon: '🌌', photo: 'cenote', name: 'Cenote tour', where: 'Xenotes', src: S.hotelIncl,
            text: 'Visit cenotes, which are deep jungle swimming holes made when a cave roof falls in.',
            rule: { unconfirmed: 'Activities at each cenote have their own rules. Ask the guide.' } }
        ] },
      { id: 'play', icon: '🛝', title: 'Playgrounds, trucks and splash zones', short: 'Play',
        kid: 'Places made for kids, plus jungle trucks to ride, rope bridges and a zipline for when DJ is bigger.',
        photos: ["x_truck", "x_bridge", "zipline", "xplorpool", "xelhapool", "xelhapool2", "h_cove", "x_path"],
        things: [
          { icon: '🐢', look: S.xcaretChildren, name: 'Children’s World', where: 'Xcaret', src: S.xcaretChildren,
            text: 'A water play area just for kids up to 12. Everyone wears a life jacket.',
            rule: { maxAgeYears: 12 } },
          { icon: '🐊', look: S.xelhaChildren, name: 'Children’s World', where: 'Xel-Há', src: S.xelhaChildren,
            text: 'A playground with climbing ropes, swings, a crocodile tunnel and shallow pools, for kids up to 12.',
            rule: { maxAgeYears: 12 } },
          { icon: '🚙', photo: 'x_truck', name: 'Jungle trucks', where: 'Xplor', src: S.xplorTix,
            text: 'Bump along jungle trails, through stone tunnels and over rope bridges in an open-top truck. A grown-up drives.',
            rule: { minAgeYears: 5, minHeightCm: 110 } },
          { icon: '🪢', photo: 'zipline', name: 'Ziplines', where: 'Xplor', src: S.xplorTix,
            text: 'Fly over the jungle hanging from a wire, from tower to tower. For bigger kids.',
            rule: { minAgeYears: 5, minHeightCm: 140 } },
          { icon: '🙈', name: 'Xenses', where: 'Xenses park', src: S.hotelIncl,
            text: 'A park of tricks and surprises, where your eyes and feet can’t believe what they feel.',
            rule: { unconfirmed: 'Some Xenses areas have their own rules. Ask at the entrance.' } }
        ] },
      { id: 'sea', icon: '🐠', title: 'Aquarium and sea animals', short: 'Sea life',
        kid: 'Find coral reef fish, sea turtles, rays and maybe even a manatee.',
        photos: ["aquarium", "jelly", "aquarium2", "turtle", "flatfish", "turtle2", "dolphins", "xelhaturtles", "xelharay", "xelhacoast"],
        things: [
          { icon: '🐠', photo: 'aquarium', name: 'Coral Reef Aquarium', where: 'Xcaret', src: S.xcaretKids,
            text: 'Walk past big tanks full of colourful reef fish and other sea creatures.',
            rule: {} },
          { icon: '🐢', photo: 'turtle', name: 'Sea turtles', where: 'Xcaret', src: S.xcaretKids,
            text: 'See sea turtles up close and learn how the park helps protect them.',
            rule: {} },
          { icon: '🤿', photo: 'xelhacoast', name: 'Snorkelling with fish', where: 'Xel-Há', src: S.xelhaKids,
            text: 'Float with a mask and look down at the colourful fish in the clear water.',
            rule: { withAdult: true } },
          { icon: '🦭', look: S.xelhaKids, name: 'Meet the manatees', where: 'Xel-Há', src: S.xelhaKids, extra: true,
            text: 'Gentle giant sea cows. Meeting them is an extra activity that costs more.',
            rule: { unconfirmed: 'Extra activities have their own age and height rules. Check when booking.' } }
        ] },
      { id: 'animals', icon: '🐆', title: 'Jungle animals', short: 'Animals',
        kid: 'Xcaret is like a jungle zoo: spotted jaguars, pink flamingos, giant butterflies and loud, bright parrots.',
        photos: ["jaguar", "jaguar2", "jaguar3", "flamingos", "letters", "flamingo", "scarlet", "xelhamacaws", "macaw", "parrot", "butterflies", "h_monkey", "iguana", "raccoon", "croc", "xelhacroc", "xelhamacaws2"],
        things: [
          { icon: '🐆', photo: 'jaguar', name: 'Jaguar island', where: 'Xcaret', src: S.xcaretKids,
            text: 'The biggest cat in the Americas. Watch the jaguars on their own island in the park.', rule: {} },
          { icon: '🦋', photo: 'butterflies', name: 'Butterfly pavilion', where: 'Xcaret', src: S.xcaretKids,
            text: 'Walk inside a huge net where hundreds of butterflies fly all around you.', rule: {} },
          { icon: '🦜', photo: 'scarlet', name: 'Aviary and macaws', where: 'Xcaret', src: S.xcaretKids,
            text: 'Red, blue and green macaws and parrots, the loudest birds you will ever hear.', rule: {} },
          { icon: '🦩', photo: 'letters', name: 'Flamingos', where: 'Xcaret', src: S.xcaretKids,
            text: 'A pink flock that stands on one leg. Sometimes they parade through the park.', rule: {} }
        ] },
      { id: 'shows', icon: '🎭', title: 'Shows', short: 'Shows',
        kid: 'At night Xcaret puts on a giant show with music, dancers and a ball game played with hips!',
        photos: ["fireball", "warriors", "voladores", "voladores2", "dancers", "cowboy", "finale", "fireball2", "mayadance", "riders"],
        things: [
          { icon: '🎆', photo: 'fireball', name: 'Xcaret México Espectacular', where: 'Xcaret · evening', src: S.xcaretKids,
            text: 'A huge evening show that tells the story of Mexico with music, dancing, costumes and an ancient ball game.', rule: {} },
          { icon: '🪢', photo: 'voladores', name: 'The flying dancers', where: 'Xcaret', src: S.xcaretKids,
            text: 'Men climb a tall pole and spin down upside down on ropes while a flute plays.', rule: {} }
        ] },
      { id: 'parks', icon: '🗺️', title: 'All the parks', short: 'Parks',
        kid: 'Staying at the hotel gets us into lots of parks. A bus goes to Xcaret, Xplor and Xenses every half hour.',
        photos: ["entrance", "x_gate", "map", "buses", "cove", "beach", "lagoon", "hero", "xelhacoast", "xelhabeach", "xplorsign", "xplorview", "xplorflowers", "xoximilco"],
        things: [
          { icon: '🌴', photo: 'entrance', name: 'Xcaret', where: 'Next to the hotel', src: S.hotelIncl,
            text: 'Animals, the aquarium, underground rivers, beaches, Children’s World and the big night show.', rule: {} },
          { icon: '🐠', photo: 'xelhapool', name: 'Xel-Há', where: 'Included', src: S.hotelIncl,
            text: 'A giant natural lagoon for snorkelling, floating down a river, slides and a kids playground.', rule: {} },
          { icon: '🚙', photo: 'xplorsign', name: 'Xplor', where: 'Included', src: S.xplorTix,
            text: 'Drive jungle trucks, paddle cave rafts and swim underground rivers. Some rides need you to be tall.',
            rule: { minAgeYears: 5 } },
          { icon: '🔥', name: 'Xplor Fuego', where: 'Included · at night', src: S.hotelIncl,
            text: 'Xplor after dark, lit by torches and fire.',
            rule: { minAgeYears: 5, unconfirmed: 'Night rides follow the Xplor height rules. Check each one.' } },
          { icon: '🙈', name: 'Xenses', where: 'Included', src: S.hotelIncl,
            text: 'The park of tricks for your eyes and feet.', rule: { unconfirmed: 'Ask at the entrance.' } },
          { icon: '🌌', name: 'Xenotes', where: 'Included', src: S.hotelIncl,
            text: 'A tour of cenotes, the jungle swimming holes.', rule: { unconfirmed: 'Ask the guide.' } },
          { icon: '🛶', photo: 'xoximilco', name: 'Xoximilco', where: 'Included · at night', src: S.hotelIncl,
            text: 'A boat ride with music and Mexican food along a canal at night.', rule: { unconfirmed: 'Ask the hotel if it suits a 5-year-old.' } },
          { icon: '🧗', name: 'Xavage', where: 'Ask if included', src: S.xavageFaq,
            text: 'An adventure park with rope bridges and rafting. Most rides need 47 inches.',
            rule: { minAgeYears: 5, minHeightCm: 120 } }
        ] }
    ],
    notes: [
      'DJ is set to age 5 and 45 inches (114.3 cm). Park staff measure at the gate, so check the gate number rather than the one from home.',
      'Included with the stay, according to the hotel: Xcaret, Xel-Há, Xplor, Xplor Fuego, Xoximilco, Xenses and Xenotes. Xavage is on some lists and not others, so ask the hotel.',
      'A shuttle runs every 30 minutes to Xcaret, Xplor, Xplor Fuego and Xenses. Book transport to the other parks with the concierge.',
      'The hotel lists Xiquillos for ages 5 to 9; one travel listing says 4 to 12. DJ fits both. Evening sessions may cost extra.',
      '“Ask” badges mean no rule was published or sources disagree. Extra activities, such as meeting manatees, cost more and have their own rules.',
      'Photos come from Wikimedia Commons. Hotel pictures are stills from a guest’s tour video there. No free photos exist of the octopus pool, kids club, game room or slides, so those cards link to the hotel’s and parks’ own pages.'
    ],
    sources: [
      { label: 'Hotel Xcaret México: what’s included', href: S.hotelIncl },
      { label: 'Hotel Xcaret México: kids clubs', href: S.hotelKids },
      { label: 'Hotel Xcaret México: entertainment', href: S.hotelFun },
      { label: 'The Family Voyage: Hotel Xcaret with kids', href: S.familyReview },
      { label: 'Xcaret: 10 things that amaze kids', href: S.xcaretKids },
      { label: 'Xcaret: Children’s World', href: S.xcaretChildren },
      { label: 'Xel-Há: Children’s World', href: S.xelhaChildren },
      { label: 'Xel-Há: Scenic Lighthouse', href: S.xelhaLighthouse },
      { label: 'Xel-Há: activities for kids', href: S.xelhaKids },
      { label: 'Xplor FAQ', href: S.xplorFaq },
      { label: 'Xplor admission', href: S.xplorTix },
      { label: 'Xavage FAQ', href: S.xavageFaq }
    ]
  };
  global.VoyageTrip = trip;
  if (typeof module !== 'undefined' && module.exports) module.exports = trip;
})(typeof window !== 'undefined' ? window : globalThis);
