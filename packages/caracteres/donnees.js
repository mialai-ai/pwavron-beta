// Catalogue local Caractères Pwavron : emojis et symboles courants,
// noms français et anglais, mots-clés de recherche dans les deux langues.
// Données originales composées pour Pwavron, aucune dépendance, aucun réseau.
// Format compact : caractère|nom français|nom anglais|mots-clés

const BRUT = {
  "Visages": `
😀|visage souriant|grinning face|heureux sourire happy smile
😁|visage rayonnant|beaming face|heureux dents happy teeth
😂|visage qui pleure de rire|face with tears of joy|rire drôle laugh funny
🤣|se rouler par terre de rire|rolling on the floor laughing|rire drôle rofl
😊|visage souriant yeux souriants|smiling face with smiling eyes|content heureux happy
😍|visage souriant yeux en cœur|smiling face with heart-eyes|amour love adoré
😘|visage envoyant un baiser|face blowing a kiss|bisou amour kiss love
😎|visage avec lunettes de soleil|smiling face with sunglasses|cool soleil
🤩|visage étoilé|star-struck|émerveillé star wow
🥳|visage de fête|partying face|fête anniversaire party birthday
😏|visage avec sourire narquois|smirking face|sourire malin smirk
😌|visage soulagé|relieved face|soulagement calme relieved
😴|visage endormi|sleepy face|sommeil dormir sleep
🤔|visage en réflexion|thinking face|penser question think hmm
🤨|visage sourcil levé|face with raised eyebrow|sceptique doute skeptical
😐|visage neutre|neutral face|neutre rien neutral
🙄|visage levant les yeux au ciel|face with rolling eyes|exaspéré eye roll
😬|visage grimaçant|grimacing face|grimace gêné awkward
🤫|visage chut|shushing face|silence secret quiet
🤐|visage bouche cousue|zipper-mouth face|secret silence
🥱|visage bâillant|yawning face|fatigué ennui tired bored
😷|visage avec masque médical|face with medical mask|malade masque sick mask
🤒|visage avec thermomètre|face with thermometer|malade fièvre sick fever
🤕|visage avec bandage|face with head-bandage|blessé hurt injured
🤢|visage nauséeux|nauseated face|dégoût malade sick disgust
🤮|visage qui vomit|face vomiting|vomir malade vomit sick
🥵|visage surchauffé|hot face|chaud chaleur hot heat
🥶|visage gelé|cold face|froid gel cold freeze
😵|visage étourdi|crossed-out face|étourdi dizzy
🤯|tête qui explose|exploding head|surpris choc mind blown
🥺|visage suppliant|pleading face|s'il te plaît please puppy
😢|visage qui pleure|crying face|triste larme sad tear
😭|visage qui pleure à chaudes larmes|loudly crying face|triste pleurer sad cry
😱|visage hurlant de peur|face screaming in fear|peur cri scared scream
😳|visage rougissant|flushed face|gêné honte embarrassed blush
🥴|visage éméché|woozy face|ivre fatigué drunk dizzy
😡|visage boudeur rouge|pouting face|colère fâché angry mad
😠|visage en colère|angry face|colère fâché angry
🤬|visage avec symboles sur la bouche|face with symbols on mouth|juron colère swearing angry
😈|visage souriant avec cornes|smiling face with horns|diable malin devil
💀|crâne|skull|mort tête death
👻|fantôme|ghost|halloween esprit
👽|extraterrestre|alien|ovni espace ufo space
🤖|robot|robot|machine ia ai
💩|tas de crottes|pile of poo|caca poop
🤡|visage de clown|clown face|clown cirque
`,
  "Gestes": `
👋|main qui salue|waving hand|bonjour salut hello wave
🤚|dos de main levée|raised back of hand|main stop hand
🖐️|main levée doigts écartés|hand with fingers splayed|main cinq hand five
✋|main levée|raised hand|stop main hand
🖖|salut vulcain|vulcan salute|spock star trek
👌|main ok|OK hand|parfait accord perfect
🤌|doigts pincés|pinched fingers|italien quoi italian
🤏|main qui pince|pinching hand|petit peu small little
✌️|main en V|victory hand|victoire paix victory peace
🤞|doigts croisés|crossed fingers|chance espoir luck hope
🫰|main index et pouce croisés|hand with index finger and thumb crossed|argent cœur money heart
🤟|geste je t'aime|love-you gesture|amour love
🤘|signe des cornes|sign of the horns|rock métal metal
🤙|main appelle-moi|call me hand|téléphone phone shaka
👈|index pointant à gauche|backhand index pointing left|gauche left
👉|index pointant à droite|backhand index pointing right|droite right
👆|index pointant en haut|backhand index pointing up|haut up
👇|index pointant en bas|backhand index pointing down|bas down
☝️|index pointant vers le haut|index pointing up|un haut one up
👍|pouce en l'air|thumbs up|bien oui like good yes
👎|pouce en bas|thumbs down|mal non dislike bad no
✊|poing levé|raised fist|poing fist
👊|poing de face|oncoming fist|coup poing punch fist
👏|mains qui applaudissent|clapping hands|bravo applaudir clap
🙌|mains levées|raising hands|célébration celebration
👐|mains ouvertes|open hands|mains hands
🤲|paumes jointes vers le haut|palms up together|prière donner pray give
🤝|poignée de main|handshake|accord deal agreement
🙏|mains jointes|folded hands|merci prière please thanks pray
✍️|main qui écrit|writing hand|écrire write
💅|vernis à ongles|nail polish|ongles manucure nails
🤳|selfie|selfie|photo téléphone phone
💪|bras fléchi|flexed biceps|muscle fort strong muscle
🦾|bras mécanique|mechanical arm|prothèse robot
🧠|cerveau|brain|intelligence réfléchir mind
👀|yeux|eyes|regarder voir look see
👁️|œil|eye|regarder voir look
👂|oreille|ear|écouter hear listen
👃|nez|nose|sentir smell
👄|bouche|mouth|lèvres lips
`,
  "Cœurs": `
❤️|cœur rouge|red heart|amour love
🧡|cœur orange|orange heart|amour love
💛|cœur jaune|yellow heart|amour amitié love friendship
💚|cœur vert|green heart|amour nature love
💙|cœur bleu|blue heart|amour love
💜|cœur violet|purple heart|amour love
🖤|cœur noir|black heart|amour sombre love dark
🤍|cœur blanc|white heart|amour pur love
🤎|cœur marron|brown heart|amour love
💔|cœur brisé|broken heart|triste rupture sad breakup
❣️|cœur point d'exclamation|heart exclamation|amour love
💕|deux cœurs|two hearts|amour love
💞|cœurs tournants|revolving hearts|amour love
💓|cœur battant|beating heart|amour love heartbeat
💗|cœur grandissant|growing heart|amour love
💖|cœur étincelant|sparkling heart|amour love sparkle
💘|cœur fléché|heart with arrow|cupidon amour cupid love
💝|cœur ruban|heart with ribbon|cadeau amour gift love
💟|décoration cœur|heart decoration|amour love
♥️|enseigne cœur|heart suit|cartes cards
✨|étincelles|sparkles|brillant magie sparkle magic
⭐|étoile|star|favori star
🌟|étoile brillante|glowing star|brillant star glow
💫|étoile filante|dizzy symbol|étoile star
🔥|feu|fire|flamme chaud fire flame hot
💥|collision|collision|explosion boom
💦|gouttes de sueur|sweat droplets|eau sueur water sweat
💨|souffle|dashing away|vent vite wind fast
💤|zzz|zzz|sommeil dormir sleep
💯|cent points|hundred points|parfait score perfect
💢|symbole de colère|anger symbol|colère angry
💬|bulle de dialogue|speech balloon|parler message talk discussion
💭|bulle de pensée|thought balloon|penser think
🗨️|bulle de dialogue gauche|left speech bubble|parler message talk
`,
  "Animaux": `
🐶|tête de chien|dog face|chien dog puppy
🐱|tête de chat|cat face|chat cat kitten
🐭|tête de souris|mouse face|souris mouse
🐹|hamster|hamster|animal
🐰|tête de lapin|rabbit face|lapin rabbit bunny
🦊|renard|fox|animal
🐻|ours|bear|animal
🐼|panda|panda|animal
🐨|koala|koala|animal
🐯|tête de tigre|tiger face|tigre tiger
🦁|lion|lion|animal
🐮|tête de vache|cow face|vache cow
🐷|tête de cochon|pig face|cochon pig
🐸|grenouille|frog|animal
🐵|tête de singe|monkey face|singe monkey
🙈|singe ne rien voir|see-no-evil monkey|singe yeux monkey eyes
🙉|singe ne rien entendre|hear-no-evil monkey|singe oreilles monkey ears
🙊|singe ne rien dire|speak-no-evil monkey|singe bouche monkey mouth
🐔|poule|chicken|oiseau bird
🐧|pingouin|penguin|oiseau bird
🐦|oiseau|bird|animal
🦆|canard|duck|oiseau bird
🦉|chouette|owl|hibou oiseau bird
🦇|chauve-souris|bat|animal nuit night
🐺|loup|wolf|animal
🐗|sanglier|boar|cochon pig
🐴|tête de cheval|horse face|cheval horse
🦄|licorne|unicorn|magie magic
🐝|abeille|honeybee|insecte miel bee honey
🐛|chenille|bug|insecte
🦋|papillon|butterfly|insecte
🐌|escargot|snail|animal
🐞|coccinelle|lady beetle|insecte ladybug
🐜|fourmi|ant|insecte
🕷️|araignée|spider|insecte
🐢|tortue|turtle|animal
🐍|serpent|snake|animal
🦎|lézard|lizard|animal
🐙|pieuvre|octopus|mer sea
🦀|crabe|crab|mer sea
🐠|poisson tropical|tropical fish|poisson fish
🐟|poisson|fish|mer sea
🐬|dauphin|dolphin|mer sea
🐳|baleine soufflant|spouting whale|baleine whale
🦈|requin|shark|mer sea
🐘|éléphant|elephant|animal
🦒|girafe|giraffe|animal
🦓|zèbre|zebra|animal
🐾|empreintes de pattes|paw prints|patte animal paw
🌸|fleur de cerisier|cherry blossom|fleur printemps flower spring
🌹|rose|rose|fleur flower
🌻|tournesol|sunflower|fleur flower
🌷|tulipe|tulip|fleur flower
🌱|jeune pousse|seedling|plante plant
🌲|conifère|evergreen tree|arbre sapin tree pine
🌳|arbre feuillu|deciduous tree|arbre tree
🍀|trèfle à quatre feuilles|four leaf clover|chance luck
🍁|feuille d'érable|maple leaf|automne autumn
🍂|feuilles mortes|fallen leaf|automne autumn
`,
  "Nourriture": `
🍎|pomme rouge|red apple|fruit pomme apple
🍐|poire|pear|fruit
🍊|mandarine|tangerine|orange fruit
🍋|citron|lemon|fruit
🍌|banane|banana|fruit
🍉|pastèque|watermelon|fruit melon
🍇|raisin|grapes|fruit
🍓|fraise|strawberry|fruit
🫐|myrtilles|blueberries|fruit
🍒|cerises|cherries|fruit
🍑|pêche|peach|fruit
🥭|mangue|mango|fruit
🍍|ananas|pineapple|fruit
🥥|noix de coco|coconut|fruit
🥝|kiwi|kiwi fruit|fruit
🍅|tomate|tomato|légume vegetable
🥑|avocat|avocado|fruit
🍆|aubergine|eggplant|légume vegetable
🥔|pomme de terre|potato|légume vegetable
🥕|carotte|carrot|légume vegetable
🌽|épi de maïs|ear of corn|maïs corn
🌶️|piment|hot pepper|piment fort spicy pepper
🫑|poivron|bell pepper|légume pepper
🥒|concombre|cucumber|légume vegetable
🥬|légume feuille|leafy green|salade lettuce
🧄|ail|garlic|légume
🧅|oignon|onion|légume
🍄|champignon|mushroom|légume
🥜|cacahuètes|peanuts|arachide
🍞|pain|bread|boulangerie bakery
🥐|croissant|croissant|boulangerie bakery
🥖|baguette|baguette bread|pain bread
🧀|fromage|cheese|aliment food
🍕|pizza|pizza|aliment food
🍔|hamburger|hamburger|burger aliment food
🍟|frites|french fries|aliment food
🌭|hot-dog|hot dog|aliment food
🍿|pop-corn|popcorn|cinéma cinema
🧂|sel|salt|assaisonnement
🥓|bacon|bacon|aliment food
🍳|œuf au plat|cooking|œuf egg
🧇|gaufre|waffle|dessert
🥞|pancakes|pancakes|petit déjeuner breakfast
🍰|part de gâteau|shortcake|gâteau dessert cake
🎂|gâteau d'anniversaire|birthday cake|anniversaire birthday
🍪|cookie|cookie|biscuit dessert
🍫|chocolat|chocolate bar|dessert
🍬|bonbon|candy|dessert sucré sweet
🍭|sucette|lollipop|bonbon candy
🍩|donut|doughnut|dessert
☕|boisson chaude|hot beverage|café thé coffee tea
🍵|tasse de thé|teacup without handle|thé tea
🧋|thé aux perles|bubble tea|boisson drink
🥤|gobelet avec paille|cup with straw|boisson soda drink
🍺|chope de bière|beer mug|bière beer
🍻|chopes de bière qui trinquent|clinking beer mugs|bière fête beer party
🍷|verre de vin|wine glass|vin wine
🥂|verres qui trinquent|clinking glasses|champagne fête champagne party
🍾|bouteille qui saute|bottle with popping cork|champagne fête champagne
`,
  "Activités": `
⚽|ballon de football|soccer ball|foot sport soccer
🏀|ballon de basket|basketball|basket sport
🏈|ballon de football américain|american football|sport
⚾|balle de baseball|baseball|sport
🎾|balle de tennis|tennis|sport
🏐|ballon de volley|volleyball|sport
🏉|ballon de rugby|rugby football|sport
🎱|bille de billard|pool 8 ball|billard pool
🏓|ping-pong|ping pong|tennis de table sport
🏸|badminton|badminton|sport
🥅|cage de but|goal net|but sport goal
🏒|hockey sur glace|ice hockey|sport
🏆|trophée|trophy|victoire coupe victory cup
🥇|médaille d'or|1st place medal|or premier gold first
🥈|médaille d'argent|2nd place medal|argent silver
🥉|médaille de bronze|3rd place medal|bronze
🎮|manette de jeu|video game|jeu vidéo game controller
🕹️|joystick|joystick|jeu game arcade
🎲|dé|game die|jeu hasard dice game
♟️|pion d'échecs|chess pawn|échecs chess
🎯|cible|bullseye|cible fléchettes target darts
🎳|bowling|bowling|sport
🎸|guitare|guitar|musique music
🎹|clavier de piano|musical keyboard|piano musique music
🎺|trompette|trumpet|musique music
🎻|violon|violin|musique music
🥁|tambour|drum|batterie musique music
🎤|micro|microphone|chanter karaoké sing karaoke
🎧|casque audio|headphone|musique écouter music listen
🎵|note de musique|musical note|musique music
🎶|notes de musique|musical notes|musique music
🎬|clap de cinéma|clapper board|film cinéma movie
🎥|caméra de cinéma|movie camera|film vidéo movie video
📺|télévision|television|tv télé
📷|appareil photo|camera|photo
📸|appareil photo avec flash|camera with flash|photo
🎨|palette d'artiste|artist palette|peinture art painting
🎭|masques de théâtre|performing arts|théâtre theatre
🎪|chapiteau de cirque|circus tent|cirque circus
🎟️|billet d'entrée|admission tickets|billet ticket
🎫|billet|ticket|entrée entry
`,
  "Voyages": `
🚗|voiture|automobile|auto car
🚕|taxi|taxi|voiture car
🚌|bus|bus|transport
🚎|trolleybus|trolleybus|transport
🏎️|voiture de course|racing car|course race car
🚓|voiture de police|police car|police
🚑|ambulance|ambulance|secours emergency
🚒|camion de pompiers|fire engine|pompiers fire
🚲|vélo|bicycle|bicyclette bike
🛴|trottinette|kick scooter|transport scooter
🏍️|moto|motorcycle|transport
✈️|avion|airplane|voyage vol travel flight
🛫|décollage|airplane departure|avion départ departure
🛬|atterrissage|airplane arrival|avion arrivée arrival
🚀|fusée|rocket|espace space
🛸|soucoupe volante|flying saucer|ovni ufo alien
🚁|hélicoptère|helicopter|transport
⛵|voilier|sailboat|bateau boat
🚢|navire|ship|bateau boat
⚓|ancre|anchor|bateau mer boat sea
🚆|train|train|transport
🚇|métro|metro|transport subway
🚊|tramway|tram|transport
🗺️|carte du monde|world map|carte voyage map travel
🧭|boussole|compass|direction navigation
🏠|maison|house|domicile home
🏡|maison avec jardin|house with garden|domicile home
🏢|immeuble de bureaux|office building|bureau office
🏥|hôpital|hospital|santé health
🏫|école|school|éducation education
🏰|château|castle|monument
🗼|tour de Tokyo|Tokyo tower|tour tower japon japan
🗽|statue de la Liberté|Statue of Liberty|new york
⛲|fontaine|fountain|eau water
⛺|tente|tent|camping
🏖️|plage avec parasol|beach with umbrella|plage vacances beach holiday
🏝️|île déserte|desert island|île vacances island holiday
🏔️|montagne enneigée|snow-capped mountain|montagne mountain
🌋|volcan|volcano|montagne mountain
🌍|globe Europe Afrique|globe showing Europe-Africa|terre monde earth world
🌎|globe Amériques|globe showing Americas|terre monde earth world
🌏|globe Asie Australie|globe showing Asia-Australia|terre monde earth world
🌐|globe avec méridiens|globe with meridians|internet monde web world
☀️|soleil|sun|météo beau temps weather sunny
🌤️|soleil derrière petit nuage|sun behind small cloud|météo weather
⛅|soleil derrière nuage|sun behind cloud|météo weather
☁️|nuage|cloud|météo weather
🌧️|nuage avec pluie|cloud with rain|pluie météo rain weather
⛈️|nuage avec éclair et pluie|cloud with lightning and rain|orage météo storm weather
🌩️|nuage avec éclair|cloud with lightning|orage météo storm weather
❄️|flocon de neige|snowflake|neige froid snow cold
☃️|bonhomme de neige|snowman|neige hiver snow winter
🌈|arc-en-ciel|rainbow|couleurs colors
🌙|croissant de lune|crescent moon|lune nuit moon night
🌕|pleine lune|full moon|lune nuit moon night
`,
  "Objets": `
⌚|montre|watch|heure time
📱|téléphone portable|mobile phone|smartphone téléphone phone
💻|ordinateur portable|laptop|ordinateur computer pc
⌨️|clavier|keyboard|ordinateur computer
🖥️|ordinateur de bureau|desktop computer|ordinateur computer pc
🖨️|imprimante|printer|imprimer print
🖱️|souris d'ordinateur|computer mouse|souris mouse
💾|disquette|floppy disk|sauvegarder save
💿|disque optique|optical disk|cd dvd
📀|dvd|dvd|disque disk
🔋|pile|battery|batterie énergie energy
🔌|prise électrique|electric plug|électricité electricity
💡|ampoule|light bulb|idée lumière idea light
🔦|lampe torche|flashlight|lampe light torch
🕯️|bougie|candle|lumière light
📚|livres|books|lecture lire reading read
📖|livre ouvert|open book|lecture lire reading read
📝|mémo|memo|note écrire write note
✏️|crayon|pencil|écrire write
🖊️|stylo|pen|écrire write
🖌️|pinceau|paintbrush|peinture painting
🖍️|crayon de couleur|crayon|dessin drawing
✂️|ciseaux|scissors|couper cut
📌|punaise|pushpin|épingler pin
📎|trombone|paperclip|attache clip
🔒|cadenas fermé|locked|verrouillé sécurité security lock
🔓|cadenas ouvert|unlocked|déverrouillé unlock
🔑|clé|key|ouvrir open
🗝️|clé ancienne|old key|clé key
🔨|marteau|hammer|outil tool
🛠️|marteau et clé|hammer and wrench|outils tools
⚙️|engrenage|gear|réglages paramètres settings
🧲|aimant|magnet|magnétique magnetic
🔍|loupe gauche|magnifying glass tilted left|chercher search zoom
🔎|loupe droite|magnifying glass tilted right|chercher search zoom
💰|sac d'argent|money bag|argent money
💵|billet en dollars|dollar banknote|argent money dollar
💶|billet en euros|euro banknote|argent money euro
💳|carte bancaire|credit card|paiement payment card
💎|pierre précieuse|gem stone|diamant diamond gem
⚖️|balance|balance scale|justice poids weight
🧰|boîte à outils|toolbox|outils tools
🧪|tube à essai|test tube|science chimie chemistry
🧬|adn|dna|science biologie biology
🔬|microscope|microscope|science
🔭|télescope|telescope|astronomie astronomy
💊|pilule|pill|médicament medicine
💉|seringue|syringe|vaccin injection vaccine
🩺|stéthoscope|stethoscope|médecin doctor
🚪|porte|door|entrée entry
🪑|chaise|chair|meuble furniture
🛏️|lit|bed|sommeil sleep
🧸|ours en peluche|teddy bear|peluche jouet toy
🎁|cadeau|wrapped gift|cadeau anniversaire gift birthday
🎈|ballon|balloon|fête party
🎉|confettis|party popper|fête célébration party celebration
🎊|boule de confettis|confetti ball|fête party
🏮|lanterne rouge|red paper lantern|lanterne lantern
✉️|enveloppe|envelope|courrier mail lettre letter
📧|e-mail|e-mail|courrier mail
📦|colis|package|paquet livraison delivery box
📅|calendrier|calendar|date agenda
📆|calendrier détachable|tear-off calendar|date agenda
🗓️|calendrier à spirale|spiral calendar|date agenda
⏰|réveil|alarm clock|heure alarme time alarm
⏳|sablier|sandglass|temps attendre time wait
⌛|sablier écoulé|hourglass done|temps time
`,
  "Symboles": `
©️|copyright|copyright|droit auteur
®️|marque déposée|registered|marque trademark
™️|marque commerciale|trade mark|marque trademark
ℹ️|information|information|info
♿|symbole accessibilité|wheelchair symbol|handicap accessible
⚠️|avertissement|warning|danger attention alert
🚫|interdit|prohibited|non interdit no forbidden
⛔|sens interdit|no entry|interdit forbidden
✅|coche dans carré vert|check mark button|oui validé yes done ok
☑️|case cochée|check box with check|oui coché yes checked
✔️|coche épaisse|check mark|oui validé yes done
❌|croix rouge|cross mark|non erreur no error
❎|bouton croix|cross mark button|non no
➕|plus|plus|addition ajouter add
➖|moins|minus|soustraction retirer subtract
➗|division|divide|diviser
✖️|multiplication|multiply|fois times
🟰|signe égal épais|heavy equals sign|égal equal
♾️|infini|infinity|sans fin endless
‼️|double point d'exclamation|double exclamation mark|attention
⁉️|point d'exclamation et interrogation|exclamation question mark|question surprise
❓|point d'interrogation rouge|red question mark|question
❔|point d'interrogation blanc|white question mark|question
❕|point d'exclamation blanc|white exclamation mark|attention
❗|point d'exclamation rouge|red exclamation mark|attention important
〰️|ligne ondulée|wavy dash|vague wave
➰|boucle|curly loop|boucle loop
➿|double boucle|double curly loop|boucle loop
🔴|cercle rouge|red circle|rond circle
🟠|cercle orange|orange circle|rond circle
🟡|cercle jaune|yellow circle|rond circle
🟢|cercle vert|green circle|rond circle
🔵|cercle bleu|blue circle|rond circle
🟣|cercle violet|purple circle|rond circle
⚫|cercle noir|black circle|rond circle
⚪|cercle blanc|white circle|rond circle
🟥|carré rouge|red square|carré square
🟧|carré orange|orange square|carré square
🟨|carré jaune|yellow square|carré square
🟩|carré vert|green square|carré square
🟦|carré bleu|blue square|carré square
🟪|carré violet|purple square|carré square
⬛|grand carré noir|black large square|carré square
⬜|grand carré blanc|white large square|carré square
🔺|triangle rouge pointe en haut|red triangle pointed up|triangle
🔻|triangle rouge pointe en bas|red triangle pointed down|triangle
🔶|grand losange orange|large orange diamond|losange diamond
🔷|grand losange bleu|large blue diamond|losange diamond
🔸|petit losange orange|small orange diamond|losange diamond
🔹|petit losange bleu|small blue diamond|losange diamond
♠️|enseigne pique|spade suit|cartes cards
♣️|enseigne trèfle|club suit|cartes cards
♦️|enseigne carreau|diamond suit|cartes cards
🃏|joker|joker|cartes cards
🀄|dragon rouge mahjong|mahjong red dragon|mahjong
🎴|cartes à fleurs|flower playing cards|cartes cards
🔇|haut-parleur barré|muted speaker|silence muet mute silent
🔈|haut-parleur volume bas|speaker low volume|son sound volume
🔉|haut-parleur volume moyen|speaker medium volume|son sound volume
🔊|haut-parleur volume haut|speaker high volume|son sound volume loud
🔔|cloche|bell|notification sonner ring
🔕|cloche barrée|bell with slash|silence notification mute
📣|mégaphone|megaphone|annoncer announce
📢|haut-parleur d'annonce|loudspeaker|annoncer announce
♻️|recyclage|recycling symbol|écologie ecology recycle
🔱|trident|trident emblem|fourche
⚜️|fleur de lys|fleur-de-lis|symbole symbol
🔰|symbole japonais débutant|Japanese symbol for beginner|débutant beginner
⭕|cercle rouge creux|hollow red circle|rond circle
`,
  "Flèches et maths": `
←|flèche gauche|leftwards arrow|gauche left
→|flèche droite|rightwards arrow|droite right
↑|flèche haut|upwards arrow|haut up
↓|flèche bas|downwards arrow|bas down
↔|flèche gauche droite|left right arrow|horizontal
↕|flèche haut bas|up down arrow|vertical
↖|flèche haut gauche|north west arrow|diagonale diagonal
↗|flèche haut droite|north east arrow|diagonale diagonal
↘|flèche bas droite|south east arrow|diagonale diagonal
↙|flèche bas gauche|south west arrow|diagonale diagonal
↩|flèche retour gauche|rightwards arrow with hook|retour back undo
↪|flèche retour droite|leftwards arrow with hook|retour forward redo
⤴|flèche courbe haut|arrow pointing rightwards then curving upwards|monter up
⤵|flèche courbe bas|arrow pointing rightwards then curving downwards|descendre down
⇄|flèches échange|rightwards arrow over leftwards arrow|échanger swap exchange
⇅|flèches haut bas échange|upwards arrow leftwards of downwards arrow|échanger swap
⬅️|flèche gauche épaisse|left arrow|gauche left
➡️|flèche droite épaisse|right arrow|droite right
⬆️|flèche haut épaisse|up arrow|haut up
⬇️|flèche bas épaisse|down arrow|bas down
↔️|flèche gauche droite épaisse|left-right arrow|horizontal
↕️|flèche haut bas épaisse|up-down arrow|vertical
🔙|flèche retour|back arrow|retour back
🔚|flèche fin|end arrow|fin end
🔛|flèche activé|on arrow|activé on
🔜|flèche bientôt|soon arrow|bientôt soon
🔝|flèche haut sommet|top arrow|sommet top
±|plus ou moins|plus-minus sign|maths math
×|signe multiplication|multiplication sign|fois times maths math
÷|signe division|division sign|diviser maths math
≠|différent de|not equal to|inégal maths math
≈|environ égal|almost equal to|approximation maths math
≤|inférieur ou égal|less-than or equal to|maths math
≥|supérieur ou égal|greater-than or equal to|maths math
∞|infini|infinity|maths math endless
√|racine carrée|square root|maths math
∑|somme|summation|sigma maths math sum
∏|produit|n-ary product|pi maths math product
∫|intégrale|integral|maths math
∂|dérivée partielle|partial differential|maths math
∆|delta majuscule|increment|triangle différence maths math
∇|nabla|nabla|maths math
∈|appartient à|element of|ensemble maths math set
∉|n'appartient pas à|not an element of|ensemble maths math set
⊂|inclus dans|subset of|ensemble maths math set
∪|union|union|ensemble maths math set
∩|intersection|intersection|ensemble maths math set
∅|ensemble vide|empty set|maths math set
∀|pour tout|for all|logique maths math logic
∃|il existe|there exists|logique maths math logic
∴|donc|therefore|logique maths math logic
∵|parce que|because|logique maths math logic
°|degré|degree sign|angle température degree
′|prime|prime|minute angle
″|double prime|double prime|seconde angle
‰|pour mille|per mille sign|mille thousand
µ|mu micro|micro sign|micro grec greek
π|pi|greek small letter pi|maths cercle math circle
α|alpha|greek small letter alpha|grec greek
β|bêta|greek small letter beta|grec greek
γ|gamma|greek small letter gamma|grec greek
δ|delta|greek small letter delta|grec greek
ε|epsilon|greek small letter epsilon|grec greek
θ|thêta|greek small letter theta|grec angle greek
λ|lambda|greek small letter lambda|grec greek
σ|sigma|greek small letter sigma|grec greek
φ|phi|greek small letter phi|grec greek
ω|oméga minuscule|greek small letter omega|grec greek
Ω|oméga majuscule|greek capital letter omega|grec ohm greek
`,
  "Ponctuation et monnaies": `
€|euro|euro sign|monnaie argent currency money
$|dollar|dollar sign|monnaie argent currency money
£|livre sterling|pound sign|monnaie argent currency money pound
¥|yen yuan|yen sign|monnaie argent currency money
₹|roupie indienne|indian rupee sign|monnaie argent currency money rupee
₽|rouble|rouble sign|monnaie argent currency money ruble
₩|won|won sign|monnaie argent currency money
₿|bitcoin|bitcoin sign|crypto monnaie currency
¢|centime|cent sign|monnaie argent currency money cent
¤|symbole monétaire générique|currency sign|monnaie currency
«|guillemet français ouvrant|left-pointing double angle quotation mark|citation quote
»|guillemet français fermant|right-pointing double angle quotation mark|citation quote
“|guillemet ouvrant|left double quotation mark|citation quote
”|guillemet fermant|right double quotation mark|citation quote
‘|apostrophe ouvrante|left single quotation mark|citation quote
’|apostrophe typographique|right single quotation mark|apostrophe quote
‚|virgule basse|single low-9 quotation mark|citation quote
„|double virgule basse|double low-9 quotation mark|citation quote
…|points de suspension|horizontal ellipsis|etc points dots
–|tiret demi-cadratin|en dash|tiret dash
—|tiret cadratin|em dash|tiret dash
•|puce|bullet|liste list point
·|point médian|middle dot|point dot
§|paragraphe|section sign|section paragraphe
¶|pied-de-mouche|pilcrow sign|paragraphe paragraph
†|croix obèle|dagger|croix dagger
‡|double croix|double dagger|croix dagger
★|étoile pleine|black star|étoile favori star favorite
☆|étoile vide|white star|étoile favori star favorite
✦|étoile quatre branches pleine|black four pointed star|étoile star
✧|étoile quatre branches vide|white four pointed star|étoile star
✚|croix grecque|heavy greek cross|croix plus cross
✝|croix latine|latin cross|croix cross
☦|croix orthodoxe|orthodox cross|croix cross
☪|croissant et étoile|star and crescent|lune étoile moon star
☮|signe de la paix|peace symbol|paix peace
☯|yin yang|yin yang|équilibre balance
⚧|symbole transgenre|transgender symbol|symbole symbol
♀|symbole féminin|female sign|femme woman female
♂|symbole masculin|male sign|homme man male
⚥|symbole masculin féminin|male and female sign|symbole symbol
♥|cœur plein|black heart suit|cœur amour heart love
♡|cœur vide|white heart suit|cœur amour heart love
♠|pique plein|black spade suit|cartes cards
♤|pique vide|white spade suit|cartes cards
♣|trèfle plein|black club suit|cartes cards
♧|trèfle vide|white club suit|cartes cards
♦|carreau plein|black diamond suit|cartes cards
♢|carreau vide|white diamond suit|cartes cards
⌘|touche commande|place of interest sign|mac commande command
⌥|touche option|option key|mac option alt
⇧|touche majuscule|upwards white arrow|shift majuscule
⇪|verrouillage majuscules|caps lock|majuscules caps
⌫|effacer arrière|erase to the left|supprimer delete backspace
⌦|effacer avant|erase to the right|supprimer delete
⏎|retour chariot|return symbol|entrée enter return
⎋|échappement|broken circle with northwest arrow|échap escape esc
␣|espace visible|open box|espace space
`,
};

export const CATEGORIES = Object.keys(BRUT);

export const CARACTERES = Object.entries(BRUT).flatMap(([categorie, lignes]) =>
  lignes.trim().split("\n").map((ligne) => {
    const [caractere, nom, nomEn, motsCles = ""] = ligne.split("|");
    return { caractere, nom, nomEn, categorie, motsCles };
  }));

const normaliser = (texte) => String(texte ?? "")
  .replaceAll("œ", "oe").replaceAll("Œ", "OE").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().trim();

export function rechercherCaracteres(requete, categorie = "Tous") {
  const mots = normaliser(requete).split(/\s+/).filter(Boolean);
  const trouves = CARACTERES.filter((entree) => {
    if (categorie !== "Tous" && entree.categorie !== categorie) return false;
    if (!mots.length) return true;
    const foin = normaliser(
      `${entree.caractere} ${entree.nom} ${entree.nomEn} ${entree.categorie} ${entree.motsCles} ${codesUnicode(entree.caractere)}`);
    return mots.every((mot) => foin.includes(mot));
  });
  if (!mots.length) return trouves;
  // Mot entier d'abord : « chat » montre le chat avant « château ».
  const score = (entree) => {
    const champs = normaliser(`${entree.nom} ${entree.nomEn} ${entree.motsCles}`)
      .split(/[^a-z0-9+]+/).filter(Boolean);
    const noms = normaliser(`${entree.nom} ${entree.nomEn}`);
    return mots.reduce((total, mot) => total
      + (noms.split(/[^a-z0-9+]+/).includes(mot) ? 2 : 0)
      + (champs.includes(mot) ? 3 : champs.some((c) => c.startsWith(mot)) ? 2 : 1), 0)
      + (normaliser(entree.nom) === mots.join(" ") ? 5 : 0)
      + (normaliser(entree.nom).startsWith(`${mots.join(" ")} `) ? 4 : 0);
  };
  return trouves.sort((a, b) => score(b) - score(a));
}

export function codesUnicode(caractere) {
  return [...String(caractere ?? "")]
    .map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`)
    .join(" ");
}

export function parCaractere(caractere) {
  return CARACTERES.find((entree) => entree.caractere === caractere) ?? null;
}
