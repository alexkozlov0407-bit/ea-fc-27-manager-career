import type { Attr, Attrs, Club, Competition, Kit, KitPattern, League, Personality, Player, Pos, Save, SquadRole, Staff, StaffDept, Tactic, TrainingPlan } from './types';
import { ATTRS } from './types';
import { TRAITS, WEIGHTS, calcValue, fairWage, ratingAt, refreshOvr, touchSquads } from './ratings';
import { FORMATIONS, STYLES, autoPick, newTactic } from './tactics';
import { chance, clamp, dayOf, gauss, int, nice, pick, rnd, shuffle, weighted, type HasRng } from './util';

export interface Nation { code: string; name: string; adj: string; flag: [string, string, string]; first: string[]; last: string[] }
const w = (s: string) => s.split(' ');
export const NATIONS: Nation[] = [
  { code: 'ENG', name: 'England', adj: 'English', flag: ['#ffffff', '#cf142b', '#ffffff'], first: w('Alfie Archie Ben Callum Charlie Connor Danny Dexter Ellis Finley Freddie George Harvey Isaac Jake Jamie Joe Jude Kieran Lewis Liam Luke Mason Nathan Ollie Owen Reece Ryan Sam Toby Tom Tyler'), last: w('Ashdown Barrow Birchall Blakely Brook Calloway Carver Coyle Dunmore Eastwick Farrant Garside Hadley Harwood Holt Ingram Kershaw Langley Lockwood Marlowe Mercer Nightingale Orme Pickford-Hale Pryce Radley Rowntree Sedgwick Stanhope Tillery Thorne Wexford Whitlock Wyatt Yardley') },
  { code: 'ESP', name: 'Spain', adj: 'Spanish', flag: ['#aa151b', '#f1bf00', '#aa151b'], first: w('Adrián Aitor Álex Álvaro Andrés Bruno Carlos Dani Diego Eneko Gonzalo Hugo Iker Iván Javi Joaquín Jorge Lucas Manu Marc Mario Mateo Nico Óscar Pablo Raúl Rubén Sergio Unai Víctor'), last: w('Aldana Arrieta Barrena Beltrán Bustos Calderón Cárcamo Duarte Echeverri Fuentes Galarza Garrido Herrero Izquierdo Jurado Larrea Luján Madrigal Montero Navas Olmedo Palacín Quintana Robledo Salcedo Santacruz Tejera Urrutia Valdés Vergara Zabaleta-Ruiz Zamorano') },
  { code: 'GER', name: 'Germany', adj: 'German', flag: ['#222222', '#dd0000', '#ffce00'], first: w('Anton Ben Bastian Dominik Elias Emil Erik Fabian Felix Finn Florian Hannes Jan Jonas Julian Karl Kilian Lars Lennart Leon Lukas Marius Maximilian Moritz Nils Noah Paul Philipp Robin Sebastian Till Tobias'), last: w('Achterberg Bauernfeind Brandt Burghardt Dahlmann Drexler Eberling Falkner Friedrichs Gerlach Grothe Hagedorn Hartwig Holzer Jansen Kaltenbach Kessler Krämer Lindner Lohmann Mertens Neubauer Osterloh Pfeiffer Reuter Rosenthal Sander Stahlberg Tiedemann Vogt Wendlandt Ziegler') },
  { code: 'ITA', name: 'Italy', adj: 'Italian', flag: ['#009246', '#ffffff', '#ce2b37'], first: w('Alberto Alessandro Andrea Antonio Cristian Daniele Davide Edoardo Elia Emanuele Enrico Fabio Federico Filippo Francesco Gabriele Giacomo Giovanni Leonardo Lorenzo Luca Marco Matteo Mattia Michele Nicola Pietro Riccardo Simone Stefano Tommaso Valerio'), last: w('Albanesi Bellandi Benassi Bertolini Caruso Castellani Cavalcanti Ceccarelli Colonna Corsini Damiani Fabbri Ferrante Galassi Giordani Lombardini Mancuso Marchetti Montanari Moretti Orlandi Pagani Pellegrino Ravenna Rinaldi Salvatori Santoro Serafini Tarantino Valentini Venturi Zanetti-Rossi') },
  { code: 'FRA', name: 'France', adj: 'French', flag: ['#0055a4', '#ffffff', '#ef4135'], first: w('Adrien Alexis Antoine Aurélien Baptiste Bastien Benjamin Clément Corentin Damien Enzo Étienne Florent Gabin Gaël Hugo Jules Julien Kévin Léo Loïc Louis Lucas Mathis Maxime Nolan Quentin Rayan Rémi Théo Tristan Yanis'), last: w('Allard Aubertin Barbier Beaumont Bellerose Blanchet Boissier Carpentier Chastain Clairmont Delacourt Desjardins Dubreuil Fontenay Garnier Guérin Jourdain Lacombe Lambert Langlois Marchand Moreau-Diop Morvan Pelletier Perrault Renard Rousselle Sauvage Tessier Thibault Vasseur Villeneuve') },
  { code: 'POR', name: 'Portugal', adj: 'Portuguese', flag: ['#046a38', '#da291c', '#da291c'], first: w('Afonso André Bernardo Diogo Duarte Fábio Francisco Gonçalo João Martim Miguel Nuno Pedro Rafael Rodrigo Rui Tiago Tomás'), last: w('Abrantes Barroso Cardoso Coutinho Esteves Figueira Guerreiro Lacerda Magalhães Marques Meireles Nogueira Pimentel Queirós Sardinha Tavares Teles Vidigal') },
  { code: 'NED', name: 'Netherlands', adj: 'Dutch', flag: ['#ae1c28', '#ffffff', '#21468b'], first: w('Bram Daan Dirk Floris Jasper Jelle Jeroen Joost Koen Lars Luuk Maarten Niels Rick Ruben Sem Stijn Thijs'), last: w('Bakkeren Brouwer Dijkhuis Groenveld Hendriks Hoekstra Kuipers Molenaar Postma Schaap Smits Terpstra Timmerman Veenstra Verhoeven Visser Wagenaar Zwart') },
  { code: 'BRA', name: 'Brazil', adj: 'Brazilian', flag: ['#009c3b', '#ffdf00', '#002776'], first: w('Anderson Breno Caio Danilo Everton Felipe Gustavo Igor Jean Juninho Kauã Leandro Luan Matheus Murilo Renan Thiago Vitor Wesley Yago'), last: w('Almeida Azevedo Barbosa Batista Cavalcante Conceição Fagundes Freitas Lacerda Macedo Monteiro Moura Nascimento Pacheco Peixoto Rezende Sampaio Siqueira Teixeira Vasconcelos') },
  { code: 'ARG', name: 'Argentina', adj: 'Argentine', flag: ['#74acdf', '#ffffff', '#74acdf'], first: w('Agustín Bautista Ezequiel Facundo Franco Gonzalo Ignacio Joaquín Juan Lautaro Leandro Luciano Matías Maximiliano Nahuel Rodrigo Santiago Thiago Tomás Valentín'), last: w('Acuña-Paz Aguirre Benítez Cabrera Carrizo Domínguez Ferreyra Godoy Ibáñez Ledesma Maidana Medina Ojeda Peralta Quiroga Roldán Sosa Toledo Vega Villalba') },
  { code: 'BEL', name: 'Belgium', adj: 'Belgian', flag: ['#222222', '#fdda24', '#ef3340'], first: w('Arne Arthur Dries Jens Jonas Lander Lowie Matthias Maxim Milan Nathan Robbe Senne Simon Wout'), last: w('Claes Declercq Deprez Goossens Jacobs Lemmens Maes Nijs Peeters Segers Stevens Thys Vandamme Verlinden Wouters') },
  { code: 'NGA', name: 'Nigeria', adj: 'Nigerian', flag: ['#008751', '#ffffff', '#008751'], first: w('Abdul Chidi Chinedu Daniel David Emeka Ifeanyi Ikenna Kelechi Musa Obinna Samuel Segun Tunde Uche Victor'), last: w('Abiodun Adebayo Adeyemi Balogun Chukwu Ekong Eze-Obi Ibrahim Lawal Nwosu Obi Ogunleye Okafor Okonkwo Onyeka Yusuf') },
  { code: 'SEN', name: 'Senegal', adj: 'Senegalese', flag: ['#00853f', '#fdef42', '#e31b23'], first: w('Abdou Aliou Cheikh El-Hadji Ibrahima Ismaïla Lamine Malick Mamadou Moussa Ousmane Pape Seydou Youssou'), last: w('Ba Badji Camara Cissé Diallo Diatta Diouf Fall Faye Gueye Mbaye Ndiaye Niang Sarr Seck Sow') },
  { code: 'CRO', name: 'Croatia', adj: 'Croatian', flag: ['#d52b1e', '#ffffff', '#171796'], first: w('Ante Borna Dario Domagoj Filip Ivan Josip Karlo Lovro Luka Marko Mateo Nikola Petar Tin'), last: w('Babić Barišić Grgić Horvat Jurić Knežević Kovačić-Rak Marić Matić Novak Pavlović Perković Šarić Tomić Vuković') },
  { code: 'DEN', name: 'Denmark', adj: 'Danish', flag: ['#c8102e', '#ffffff', '#c8102e'], first: w('Anders Christian Emil Frederik Gustav Jakob Jeppe Kasper Magnus Mads Mikkel Oliver Rasmus Søren Victor'), last: w('Andersen Bech Dalsgaard Frandsen Holm Iversen Jespersen Kjær-Lund Krogh Lauridsen Madsen Nygaard Østergaard Ravn Thomsen Winther') },
  { code: 'JPN', name: 'Japan', adj: 'Japanese', flag: ['#ffffff', '#bc002d', '#ffffff'], first: w('Daiki Haruto Hiroki Kaito Kenta Koji Ren Riku Ryo Shota Sota Takumi Yuki Yuto'), last: w('Aoki Fujita Hayashi Inoue Kimura Kobayashi Matsuda Mori Nakajima Okada Saito Sakamoto Shimizu Takeda Watanabe Yamada') },
  { code: 'USA', name: 'United States', adj: 'American', flag: ['#b22234', '#ffffff', '#3c3b6e'], first: w('Aidan Austin Blake Caden Carter Cole Dylan Ethan Hunter Jackson Landon Logan Miles Tanner Wyatt'), last: w('Abbott Bridger Caldwell Dawson Ellison Fairbanks Granger Hollis Kendrick Lawson Maddox Novak Prescott Redding Sawyer Whitaker') },
];
export const nationByCode = (c: string) => NATIONS.find((n) => n.code === c) ?? NATIONS[0];
export const LEAGUE_NATIONS = ['ENG', 'ESP', 'GER', 'ITA', 'FRA'];

// Every club, town and competition here is invented.
interface CD { n: string; s: string; c: string; t: string; g: string; a: string; b: string; p?: KitPattern }
const C = (l: string): CD[] => l.trim().split('\n').map((r) => { const [n, s, c, t, g, a, b, p] = r.trim().split('|'); return { n, s, c, t, g, a, b, p: p as KitPattern }; });
const CLUBS: Record<string, [CD[], CD[]]> = {
  ENG: [C(`Harbour Athletic|Harbour|HAR|Saltmere|Quayside|#c8102e|#f5efe0|plain
Northgate United|Northgate|NGU|Northgate|The Foundry|#6cace4|#14202e|sleeves
Kingsmere City|Kingsmere|KIN|Kingsmere|Crown Lane|#4b2a7b|#f3d35b|plain
Ravensbourne|Ravensbourne|RAV|Ravensbourne|Rookery Park|#17181c|#e9e9e4|stripes
Fenwick Rovers|Fenwick|FEN|Fenwick|Marsh Road|#0c7a4d|#ffffff|hoops
Ashcombe Town|Ashcombe|ASH|Ashcombe|Vale Park End|#7a1f3d|#8fc3e8|sleeves
Brackwater Albion|Brackwater|BRA|Brackwater|The Lock|#123a7a|#ffffff|stripes
Millhaven|Millhaven|MIL|Millhaven|Weavers Ground|#f08a24|#1b1b1b|plain
Stonebridge County|Stonebridge|STO|Stonebridge|Arch Street|#ffffff|#1a2c57|band
Westerby Wanderers|Westerby|WES|Westerby|Gale End|#d7a514|#101010|halves
Oakhurst Orient|Oakhurst|OAK|Oakhurst|Timber Yard|#a4192b|#ffffff|hoops
Pellworth|Pellworth|PEL|Pellworth|Beacon Hill|#0f6fb8|#f4c430|sash
Greyfriars FC|Greyfriars|GRE|Greyfriars|Abbey Stand|#8d99a3|#7b1113|plain
Tidewell United|Tidewell|TID|Tidewell|Pier Ground|#00a19b|#0d2430|pinstripe
Longmoor Villa|Longmoor|LON|Longmoor|Heath Lane|#5b1a2b|#e3c9a8|plain
Castlebeck|Castlebeck|CAS|Castlebeck|Keep Road|#e2231a|#1d1d1b|halves`), C(`Veylo FC|Veylo|VEY|Veylo|Signal Park|#3277ff|#080e1d|sash
Dunmarsh Town|Dunmarsh|DUN|Dunmarsh|Reedbank|#2f7d32|#f5d90a|stripes
Copperfield Athletic|Copperfield|COP|Copperfield|Smelter Lane|#b5562b|#ffffff|plain
Eastleigh Bay|Eastleigh Bay|EBY|Eastleigh Bay|Shingle End|#1fa3d6|#ffffff|hoops
Hollowby|Hollowby|HOL|Hollowby|Lantern Road|#432371|#ffffff|pinstripe
Redmire Rangers|Redmire|RED|Redmire|Peat Lane|#b01020|#0f1b3d|halves
Thornaby Vale|Thornaby Vale|THV|Thornaby Vale|Briar Park|#e84f8a|#1a1a1a|plain
Wickstead|Wickstead|WIC|Wickstead|Chandlers Way|#f2f2ee|#0b6b3a|sleeves
Larkfield City|Larkfield|LAR|Larkfield|Aviary Road|#f4b400|#223a8f|plain
Skerrow Harriers|Skerrow|SKE|Skerrow|Cliff Top|#1c1c1c|#d9b36c|sash
Penhallow Argyle|Penhallow|PEN|Penhallow|Tinners Ground|#0a5c4a|#f2ead3|stripes
Burnside Alliance|Burnside|BUR|Burnside|Mill Race|#73243c|#f2b5c4|hoops
Crowhurst|Crowhurst|CRO|Crowhurst|Yew Tree Lane|#24305e|#d1d5db|band
Ottermouth|Ottermouth|OTT|Ottermouth|Weir Side|#1b7f8c|#f7f7f2|halves
Marlpit Town|Marlpit|MAR|Marlpit|Claypits|#d65a31|#27313d|stripes
Hexworth|Hexworth|HEX|Hexworth|Six Acres|#3a3a3a|#a3d65c|plain`)],
  ESP: [C(`Real Valdoria|Valdoria|VAL|Valdoria|Estadio del Rey|#f6f4ef|#6a1b9a|plain
Atlético Miraluz|Miraluz|MIR|Miraluz|La Caldera|#d71920|#ffffff|stripes
CD Santa Brisa|Santa Brisa|SBR|Santa Brisa|Playa Mayor|#0067b1|#f7d117|halves
Unión Monteverde|Monteverde|MON|Monteverde|El Pinar|#0b7d3e|#ffffff|plain
Deportivo Almenara|Almenara|ALM|Almenara|Las Torres|#8a1538|#1c2f6b|stripes
Costa Dorada CF|Costa Dorada|COS|Costa Dorada|Puerto Viejo|#ffcb05|#1c3fa8|plain
Sierra Alta|Sierra Alta|SIE|Sierra Alta|Cumbre Nueva|#5da9dd|#ffffff|stripes
Racing Olivares|Olivares|OLI|Olivares|El Molino|#6b7a1e|#f3eed9|band
CF Puente Viejo|Puente Viejo|PUE|Puente Viejo|El Arco|#1a1a1a|#ffffff|halves
Real Campoalto|Campoalto|CAM|Campoalto|Los Trigales|#f26522|#ffffff|plain
SD Aranzuela|Aranzuela|ARA|Aranzuela|Zubi Zahar|#e4002b|#151515|hoops
Villafranca Mar|Villafranca Mar|VIF|Villafranca Mar|El Faro|#00a3ad|#ffffff|plain
Isla Perdida|Isla Perdida|ISL|Isla Perdida|Cala Honda|#a50034|#f8c300|pinstripe
Recreativo Las Dunas|Las Dunas|LDU|Las Dunas|El Médano|#cfa15a|#26324a|plain
Balompié Torrenta|Torrenta|TOR|Torrenta|La Rambla|#3c1361|#f0f0f0|sash
UD Encinar|Encinar|ENC|Encinar|La Dehesa|#184d3b|#e6b325|sleeves`), C(`CD Riomanso|Riomanso|RIO|Riomanso|La Ribera|#2a7de1|#ffffff|hoops
Atlético Cantera|Cantera|CAN|Cantera|La Piedra|#9b2335|#ffffff|halves
CF Alborada|Alborada|ALB|Alborada|Amanecer|#ff9e1b|#5a1846|plain
Real Peñarroja|Peñarroja|PNR|Peñarroja|Roca Roja|#c4161c|#f1e3c8|sash
Olímpica Vega Baja|Vega Baja|VEB|Vega Baja|El Azud|#198754|#111111|stripes
Marina Blanca|Marina Blanca|MBL|Marina Blanca|El Muelle|#ffffff|#0077b6|band
Unión Castroviejo|Castroviejo|CTV|Castroviejo|La Muralla|#7d5a3c|#ffffff|plain
CD Salinas del Sur|Salinas|SAL|Salinas del Sur|Las Eras|#e56b9f|#20304f|stripes
Lagunilla FC|Lagunilla|LAG|Lagunilla|El Juncal|#0d9488|#fef3c7|halves
Gimnástica Ormaza|Ormaza|ORM|Ormaza|Zelai Berri|#13294b|#8bb8e8|sleeves
Cerro Pardo|Cerro Pardo|CPA|Cerro Pardo|El Mirador|#4a4a4a|#ffbf00|plain
AD Fontanares|Fontanares|FON|Fontanares|Cuatro Caños|#5c2d91|#c9e265|pinstripe
Bahía Sonora|Bahía Sonora|BAH|Bahía Sonora|La Concha|#00539c|#ee7624|plain
Real Trujana|Trujana|TRU|Trujana|San Telmo|#f4f1e8|#a61c1c|stripes
SD Navaluenga|Navaluenga|NAV|Navaluenga|El Prado|#6aa84f|#1f3864|hoops
Hércules Alcazaba|Alcazaba|ALC|Alcazaba|Columnas|#121212|#5bc0eb|sash`)],
  GER: [C(`FC Eisenbrück|Eisenbrück|EIS|Eisenbrück|Hüttenpark|#d8001d|#1a1a1a|plain
SV Rheinfelden Nord|Rheinfelden|RHE|Rheinfelden|Nordkurve|#c8a2c8|#2d1b36|halves
TSV Falkenau|Falkenau|FAL|Falkenau|Horststadion|#0057a8|#ffffff|plain
VfR Lindenthal|Lindenthal|LIN|Lindenthal|Lindenhof|#0a7a3b|#ffffff|stripes
SC Morgenstern|Morgenstern|MOR|Morgenstern|Sternwarte|#ffffff|#c8102e|band
Union Kohlenhafen|Kohlenhafen|KOH|Kohlenhafen|Zeche Süd|#222222|#e8e8e8|hoops
FC Silberwald|Silberwald|SIL|Silberwald|Tannenring|#9aa5ab|#1e4d2b|halves
SpVgg Hohenried|Hohenried|HOH|Hohenried|Burgblick|#7c1c2e|#f0d9a7|plain
Borussia Altmark|Altmark|ALT|Altmark|Altmarkarena|#35a56b|#101010|sash
Kickers Weidental|Weidental|WEI|Weidental|Am Mühlbach|#27408b|#f4f4f4|hoops
VfL Sturmfeld|Sturmfeld|STU|Sturmfeld|Windpark|#ea5b0c|#ffffff|plain
SG Drachenstein|Drachenstein|DRA|Drachenstein|Drachenfels|#8b0000|#ffb81c|halves
1. FC Kronach-Wehr|Kronach-Wehr|KRO|Kronach-Wehr|Wehrstadion|#5e2a84|#ffffff|stripes
Fortuna Seehagen|Seehagen|SEE|Seehagen|Seeblick|#1291a9|#ffffff|plain
TSG Birkenfurt|Birkenfurt|BIR|Birkenfurt|Birkenallee|#f7f7f7|#2b2b2b|pinstripe
Arminia Grauburg|Grauburg|GRA|Grauburg|Grauer Wall|#4b5d67|#d9f154|plain`), C(`SV Moorbach|Moorbach|MOO|Moorbach|Torfplatz|#5b3a29|#ffffff|plain
FC Ostertal|Ostertal|OST|Ostertal|Talstadion|#ee2e24|#ffffff|sleeves
Germania Wolfshain|Wolfshain|WOL|Wolfshain|Hainpark|#3d5a45|#d8d8d8|stripes
VfB Steinach|Steinach|STE|Steinach|Steinbruch|#0f4c81|#ffd100|plain
SC Blumenrath|Blumenrath|BLU|Blumenrath|Gärtnerweg|#d6336c|#ffffff|hoops
Preußen Nordheim|Nordheim|NOR|Nordheim|Nordheimer Platz|#141414|#ffffff|sash
TuS Hafenried|Hafenried|HAF|Hafenried|Speicherstadt|#006494|#e63946|halves
Eintracht Lauterbrunn|Lauterbrunn|LAU|Lauterbrunn|Brunnenhof|#ffffff|#0081a7|stripes
FSV Goldau|Goldau|GOL|Goldau|Goldauer Feld|#e0a100|#3b1f0b|plain
Viktoria Reinswerder|Reinswerder|REI|Reinswerder|Inselstadion|#7a003c|#5ac8fa|plain
SSV Eichenau|Eichenau|EIC|Eichenau|Eichenpark|#2e6b34|#ffffff|halves
FC Donnersberg|Donnersberg|DON|Donnersberg|Donnerkuppe|#312e81|#fde047|sash
Rot-Weiß Kastell|Kastell|KAS|Kastell|Kastellring|#cc0000|#ffffff|halves
Wacker Tiefensee|Tiefensee|TIE|Tiefensee|Am Steg|#1d3557|#a8dadc|hoops
BSV Rabenstein|Rabenstein|RAB|Rabenstein|Rabennest|#2a2a35|#f97316|plain
SpVgg Auenland|Auenland|AUE|Auenland|Auwiesen|#7cb518|#1c1c1c|pinstripe`)],
  ITA: [C(`AC Montesanto|Montesanto|MTS|Montesanto|Stadio delle Querce|#1f6b45|#f3ead0|hoops
Virtus Portolago|Portolago|PLG|Portolago|Stadio del Porto|#e8622c|#12355b|sash
US Castellara|Castellara|CSL|Castellara|La Rocca|#0f766e|#f1f5f2|halves
SS Aurelia|Aurelia|AUR|Aurelia|Stadio Aureliano|#7d1128|#f6ae2d|plain
Calcio Belvento|Belvento|BEL|Belvento|Stadio dei Venti|#7cc4ee|#ffffff|plain
Fiorana|Fiorana|FIO|Fiorana|Giardini|#6a2c91|#ffffff|plain
Partenia 1908|Partenia|PAR|Partenia|Stadio del Golfo|#1c9bd7|#0b2545|sleeves
Sampietro|Sampietro|SAM|Sampietro|San Pietro|#e8e4d9|#1d3f94|band
Atletico Rovigna|Rovigna|ROV|Rovigna|Arsenale Vecchio|#006d5b|#e0592a|halves
Vallescura|Vallescura|VSC|Vallescura|La Conca|#303030|#c9a227|plain
Torremaggio|Torremaggio|TMG|Torremaggio|Torre Nuova|#8c2f1b|#ffffff|plain
Cremisi Lucana|Lucana|LUC|Lucana|Vigna Alta|#b8002e|#c0c0c0|sash
AS Pontevero|Pontevero|PVR|Pontevero|Ponte Lungo|#f9d423|#0b3c9c|stripes
Isolabella|Isolabella|ISO|Isolabella|Scoglio|#ff7f50|#083d56|hoops
Real Tufello|Tufello|TUF|Tufello|Cava Grande|#87754f|#ffffff|plain
Unione Marzana|Marzana|MRZ|Marzana|Prato Marzo|#1e8449|#f4d03f|hoops`), C(`Pro Vescara|Vescara|VES|Vescara|Pineta|#ffffff|#009fe3|stripes
AC Rosignano Alto|Rosignano|ROS|Rosignano Alto|Le Rose|#d63484|#0a0a0a|stripes
Ligurnia|Ligurnia|LIG|Ligurnia|La Lanterna|#005f73|#ee9b00|halves
US Grottammara|Grottammara|GRO|Grottammara|Le Grotte|#ef7b10|#1e2a5a|plain
Olimpia Sannita|Sannita|SAN|Sannita|Foro Sannita|#264653|#e9c46a|plain
FC Bressana|Bressana|BRS|Bressana|Officine|#0033a0|#ffffff|sash
Sporting Altavilla|Altavilla|ATV|Altavilla|Villa Alta|#3f7d20|#ffffff|sleeves
Cosmo Trieva|Trieva|TRI|Trieva|Bora Park|#990000|#ffffff|halves
Audace Pescanera|Pescanera|PES|Pescanera|Darsena|#1a1a2e|#4dd0e1|plain
Novamento|Novamento|NOV|Novamento|Risaie|#6fb1fc|#8b1e3f|halves
Sangiorgese|Sangiorgese|SGI|San Giorgio|Drago|#ffffff|#c1121f|sash
Ferrovia Bologhese|Bologhese|BOL|Bologhese|Dopolavoro|#4e342e|#ff8f00|stripes
Montebruno|Montebruno|MTB|Montebruno|Bosco|#5d4037|#aed581|plain
Etnea Calcio|Etnea|ETN|Etnea|La Colata|#d32f2f|#29b6f6|stripes
Colle Sereno|Colle Sereno|COL|Colle Sereno|Oliveto|#808000|#fffde7|plain
Vecchia Dogana|Dogana|DOG|Dogana|Frontiera|#37474f|#ffffff|pinstripe`)],
  FRA: [C(`Olympique Belcourt|Belcourt|BLC|Belcourt|Stade du Midi|#ff8c42|#1f2a44|hoops
Paris-Vaugirard|Vaugirard|VAU|Vaugirard|Parc des Lilas|#8e6bbf|#f4f0fa|sleeves
AS Montclair|Montclair|MCL|Montclair|Le Rocher|#e30613|#ffffff|halves
FC Rochebrune|Rochebrune|RCB|Rochebrune|La Forge|#167a3e|#ffffff|plain
Stade Armorin|Armorin|ARM|Armorin|Les Remparts|#c8102e|#111111|plain
Racing Hauteville|Hauteville|HAU|Hauteville|Citadelle|#1e88d2|#ffffff|sleeves
OGC Azurval|Azurval|AZU|Azurval|La Corniche|#111111|#e2001a|stripes
Lisieux-les-Bains|Les Bains|LBN|Les Bains|Le Casino|#f9b000|#a1122b|stripes
US Quimarec|Quimarec|QUI|Quimarec|Bout du Monde|#f58220|#1b1b1b|plain
Girondine|Girondine|GIR|Girondine|Les Chais|#1a2456|#ffffff|sash
AC Verdancy|Verdancy|VDC|Verdancy|Bois Joli|#7a1231|#ffffff|plain
Étoile Lorraine|Lorraine|LOR|Lorraine|Haut-Fourneau|#6e1f2d|#f0f0f0|sleeves
Entente Picarde|Picarde|PIC|Picarde|La Briqueterie|#a3401f|#fff3e0|plain
FC Valbelle|Valbelle|VLB|Valbelle|Stade du Val|#ffd100|#0c5b34|plain
Toulgrave|Toulgrave|TGR|Toulgrave|Pont Rose|#5c2a86|#ffffff|pinstripe
SC Marinière|Marinière|MAN|Marinière|Vieux Bassin|#ffffff|#1f3a93|hoops`), C(`Union Cévenole|Cévenole|CEV|Cévenole|La Garrigue|#7d8f29|#ffffff|plain
AS Pont-Royal|Pont-Royal|PRO|Pont-Royal|Le Donjon|#3949ab|#ffc107|halves
Red Canal 93|Red Canal|RCA|Red Canal|Les Écluses|#d50000|#1b5e20|plain
Chamboran|Chamboran|CHA|Chamboran|La Verrerie|#0097a7|#ffffff|stripes
Sporting Baslieu|Baslieu|BAS|Baslieu|Le Vélodrome Est|#212121|#00c853|plain
FC Lancenay|Lancenay|LAN|Lancenay|Faïencerie|#ff6f61|#263238|sash
Stade Mercœur|Mercœur|MER|Mercœur|Le Basalte|#424242|#ff5252|hoops
Aigle Dauphinois|Dauphinois|DAU|Dauphinois|Les Cimes|#0d47a1|#eeeeee|band
US Tourmaline|Tourmaline|TMN|Tourmaline|Bel Air|#00897b|#ffd54f|plain
Béarnaise FC|Béarnaise|BEA|Béarnaise|Gave|#c62828|#fff176|stripes
ES Clairvoix|Clairvoix|CLA|Clairvoix|La Cloche|#90caf9|#1a237e|plain
AC Sablonnais|Sablonnais|SAB|Sablonnais|Grande Plage|#ffe082|#37474f|hoops
Jura Bisontin|Bisontin|BIS|Bisontin|L'Horloge|#4e6e58|#ffffff|sash
Limon-sur-Loire|Limon|LIM|Limon-sur-Loire|Les Quais|#cddc39|#212121|plain
FC Mortagnac|Mortagnac|MRT|Mortagnac|Les Halles|#4a148c|#ff8a65|sleeves
Vésuline|Vésuline|VSL|Vésuline|La Motte|#bf360c|#ffffff|halves`)],
};
const LEAGUES: Record<string, [[string, string], [string, string]]> = {
  ENG: [['Crown Division', 'CRN'], ['Second Crown', 'CR2']], ESP: [['Liga Sol', 'SOL'], ['Liga Sol B', 'SOB']], GER: [['Bundesring', 'BRG'], ['Bundesring Zwei', 'BR2']],
  ITA: [['Lega Corallo', 'COR'], ['Lega Corallo Due', 'CO2']], FRA: [['Division Royale', 'DRO'], ['Division Royale 2', 'DR2']],
};
export const CUP_NAMES: Record<string, string> = { ENG: 'Lantern Cup', ESP: 'Copa Meridiana', GER: 'Eichen-Pokal', ITA: 'Coppa Tirrena', FRA: 'Coupe des Clochers' };
export const CONTINENTAL_NAME = 'Continental Shield';
const LEAGUE_REP: Record<string, number> = { ENG: 4, ESP: 2, GER: 1, ITA: 1, FRA: 0 };

// ---- players ----
export interface GenOpts { pos: Pos; ovr: number; age: number; nat: string; potGap?: number; academy?: boolean }
const PERS: Personality[] = ['professional', 'ambitious', 'loyal', 'temperamental', 'relaxed', 'leader'];
export const emptyStats = () => ({ apps: 0, goals: 0, assists: 0, cleanSheets: 0, yellows: 0, reds: 0, ratingSum: 0, motm: 0 });
export const defaultPlan = (p: Pos): TrainingPlan => ({ focus: p === 'GK' ? 'goalkeeping' : 'balanced', intensity: 2, newPos: null, role: null, progress: 0 });
const ALT: Record<Pos, Pos[]> = { GK: [], RB: ['CB', 'RW'], CB: ['DM', 'RB', 'LB'], LB: ['CB', 'LW'], DM: ['CM', 'CB'], CM: ['DM', 'AM'], AM: ['CM', 'LW', 'RW', 'ST'], RW: ['LW', 'AM', 'ST'], LW: ['RW', 'AM', 'ST'], ST: ['AM', 'RW', 'LW'] };
/** Make a player. Works with any object that has an rng and a nextId counter. */
export function genPlayer(s: HasRng & { nextId: number }, day: number, o: GenOpts): Player {
  const nat = nationByCode(o.nat), a = {} as Attrs, wts = WEIGHTS[o.pos];
  for (const k of ATTRS) {
    const key = (wts[k] ?? 0) > 0, gkAttr = ['reflexes', 'handling', 'command', 'kicking'].includes(k);
    if (o.pos === 'GK') a[k] = key ? o.ovr + gauss(s, 0, 4) : gkAttr ? o.ovr + gauss(s, -4, 5) : gauss(s, 32, 9);
    else a[k] = gkAttr ? gauss(s, 10, 3) : key ? o.ovr + gauss(s, 0, 5.5) : o.ovr - 13 + gauss(s, 0, 8);
  }
  if (o.pos !== 'GK') { const d = o.age > 31 ? (o.age - 31) * 2.2 : o.age < 20 ? -2 : 0; a.pace -= d; a.stamina -= Math.max(0, d) * 0.7; a.composure += clamp((o.age - 24) * 0.7, -6, 6); }
  for (const k of ATTRS) a[k] = clamp(a[k], 5, 97);
  for (let i = 0; i < 4; i++) { const diff = o.ovr - ratingAt(a, o.pos); for (const k in wts) a[k as Attr] = clamp(a[k as Attr] + diff, 5, 98); }
  const id = s.nextId++, gap = o.potGap ?? (o.age >= 29 ? 0 : Math.max(0, gauss(s, (28 - o.age) * 1.15, 3.4)));
  const strong = TRAITS.filter((t) => t.pos.includes(o.pos) && a[t.key] >= Math.max(66, o.ovr + 1)).sort((x, y) => a[y.key] - a[x.key]);
  const nT = o.ovr >= 84 ? 4 : o.ovr >= 78 ? 3 : o.ovr >= 71 ? 2 : o.ovr >= 64 ? 1 : 0;
  const p: Player = {
    id, first: pick(s, nat.first), last: pick(s, nat.last), nat: o.nat, born: day - Math.round(o.age * 365.25) - int(s, 5, 350),
    foot: o.pos === 'LB' || o.pos === 'LW' ? (chance(s, 0.75) ? 'L' : 'R') : chance(s, 0.05) ? 'B' : chance(s, 0.2) ? 'L' : 'R',
    height: Math.round(gauss(s, o.pos === 'GK' ? 190 : o.pos === 'CB' ? 188 : o.pos === 'ST' ? 183 : 178, 5)),
    pos: o.pos, alt: [], attrs: a, ovr: o.ovr, pot: 0, basePot: 0, traits: strong.slice(0, nT).map((t) => t.id), personality: pick(s, PERS),
    clubId: null, squadNo: 0, contract: null, loan: null, sellOn: null, value: 0, morale: int(s, 60, 80), fitness: 100, sharpness: int(s, 45, 65), form: [], injury: null, suspended: 0, yellowsRun: 0,
    stats: emptyStats(), history: [], training: defaultPlan(o.pos), roleFam: {}, listed: 'none', askingPrice: null, promise: null, unrest: 0, academy: !!o.academy, face: Math.floor(rnd(s) * 1e9), seasonStartOvr: o.ovr,
  };
  const n = chance(s, 0.35) ? 1 : chance(s, 0.12) ? 2 : 0; p.alt = shuffle(s, [...ALT[o.pos]]).slice(0, n);
  refreshOvr(p); p.basePot = p.pot = Math.round(clamp(p.ovr + gap, p.ovr, 95)); p.seasonStartOvr = p.ovr;
  return p;
}
const FOREIGN = NATIONS.map((n) => n.code);
export const randomNat = (s: HasRng, home: string, homeShare = 0.55) => (chance(s, homeShare) ? home : pick(s, FOREIGN));
const SHAPE: Pos[] = ['GK', 'GK', 'GK', 'RB', 'RB', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'DM', 'DM', 'CM', 'CM', 'CM', 'AM', 'AM', 'RW', 'RW', 'LW', 'LW', 'ST', 'ST', 'ST'];
export function roleFor(rank: number, age: number): SquadRole { return rank < 3 ? 'star' : rank < 11 ? 'starter' : age <= 20 && rank > 14 ? 'prospect' : rank < 18 ? 'rotation' : 'backup'; }

const kit = (shirt: string, trim: string, shorts: string, socks: string, pattern: KitPattern = 'plain'): Kit => ({ shirt, trim, shorts, socks, pattern });
export const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
export function kitsFrom(a: string, b: string, pattern: KitPattern, seed = 0): [Kit, Kit, Kit] {
  const light = lum(a) > 0.6, away = light ? kit(lum(b) < 0.45 ? b : '#1d2330', a, lum(b) < 0.45 ? b : '#1d2330', a) : kit('#f3f1ea', a, '#f3f1ea', a, 'band');
  const third = ['#f2a7b5', '#b7e36a', '#8fd0d6', '#e9c46a', '#b9a3e3', '#3d4148'][seed % 6];
  return [kit(a, b, lum(a) > 0.6 ? (lum(b) < 0.5 ? b : a) : seed % 2 ? '#f3f1ea' : a, a, pattern), away, kit(third, '#1c1f24', third, '#1c1f24')];
}
const DEPTS: StaffDept[] = ['attack', 'midfield', 'defence', 'goalkeeping', 'fitness', 'medical'];
export function genStaff(s: HasRng & { nextId: number }, season: number, dept: StaffDept, skill: number, nat: string): Staff { const n = nationByCode(nat); const k = clamp(Math.round(skill), 1, 10); return { id: s.nextId++, name: `${pick(s, n.first)} ${pick(s, n.last)}`, nat, dept, skill: k, wage: nice(600 + k * k * 260), until: season + int(s, 1, 3) }; }

/** Build the static world. Fixtures and season start are handled by season.ts. */
export function buildWorld(s: Save) {
  let cid = 1, lid = 1;
  for (const nat of LEAGUE_NATIONS) for (const tier of [1, 2] as const) {
    const defs = CLUBS[nat][tier - 1], [name, short] = LEAGUES[nat][tier - 1], top = tier === 1 ? 1 : 0.22;
    const league: League = { id: lid++, name, short, nation: nat, tier, clubIds: [], prize: defs.map((_, i) => nice((62e6 - i * 2.6e6) * top * (1 + LEAGUE_REP[nat] * 0.06))), promoted: tier === 2 ? 3 : 0, relegated: tier === 1 ? 3 : 0 };
    s.leagues[league.id] = league;
    defs.forEach((d, i) => {
      const veylo = d.n === 'Veylo FC', rank = veylo ? 5 : i;
      const rep = clamp(Math.round((tier === 1 ? 86 - rank * 2.1 : 55 - rank * 1.05) + LEAGUE_REP[nat] + gauss(s, 0, 1.2)), 22, 96), id = cid++;
      const c: Club = {
        id, name: d.n, short: d.s, code: d.c, town: d.t, nation: nat, leagueId: league.id, colors: [d.a, d.b], crest: id * 7919 + nat.charCodeAt(0), kits: kitsFrom(d.a, d.b, d.p ?? 'plain', id),
        rep, stadium: d.g, capacity: Math.round((6000 + Math.pow(rep / 100, 2.6) * 72000) / 100) * 100, ticket: Math.round(12 + rep * 0.42),
        balance: nice(Math.pow(rep / 100, 5) * 260e6 + 1.5e6), transferBudget: nice(Math.pow(rep / 100, 5.2) * 150e6 + 4e5), wageBudget: 0,
        tactic: newTactic('ai', 'Main plan', pick(s, Object.keys(FORMATIONS)), rep > 76 ? pick(s, ['carousel', 'swarm', 'touchlines', 'even-keel']) : pick(s, STYLES.map((x) => x.id))),
        facilities: { training: clamp(Math.round(rep / 10 + gauss(s, 0, 0.8)), 1, 10), youth: clamp(Math.round(rep / 11 + gauss(s, 0, 1.6)), 1, 10), medical: clamp(Math.round(rep / 11 + gauss(s, 0, 1)), 1, 10), stadium: clamp(Math.round(rep / 10), 1, 10) },
        rivals: [], form: [], staff: DEPTS.map((dp) => genStaff(s, s.season, dp, rep / 12 + gauss(s, 0, 1), randomNat(s, nat, 0.7))),
      };
      league.clubIds.push(id); s.clubs[id] = c;
      const base = 42 + rep * 0.42; // rep 90 -> ~80, rep 50 -> 63
      const squad = SHAPE.map((pos, k) => {
        const depth = SHAPE.slice(0, k).filter((x) => x === pos).length;
        const age = clamp(Math.round(depth >= 2 ? gauss(s, 21, 3) : gauss(s, 26, 3.8)), 17, 37);
        const ovr = clamp(Math.round(base + gauss(s, 1.6 - depth * 3.1, 2.4) - (age < 20 ? 4 : age < 22 ? 1.5 : 0) - (age > 33 ? 1.5 : 0) + (chance(s, 0.04) ? 5 : 0)), 40, 92);
        const p = genPlayer(s, s.day, { pos, ovr, age, nat: randomNat(s, nat, tier === 2 ? 0.7 : 0.45) }); return p;
      });
      const ranked = [...squad].sort((x, y) => y.ovr - x.ovr), nums = new Set<number>();
      squad.forEach((p, k) => {
        const age = Math.floor((s.day - p.born) / 365.25);
        p.clubId = id; const want = [1, 13, 25, 2, 12, 4, 5, 15, 26, 3, 14, 6, 16, 8, 18, 28, 10, 20, 7, 17, 11, 21, 9, 19, 29][k]; nums.add(want); p.squadNo = want;
        p.contract = { wage: nice(fairWage(p.ovr, age, rep) * (0.85 + rnd(s) * 0.3)), until: s.season + weighted(s, [1, 2, 3, 4, 5], (y) => [0.18, 0.28, 0.27, 0.18, 0.09][y - 1]), role: roleFor(ranked.indexOf(p), age), releaseClause: null, signingBonus: 0, goalBonus: 0 };
        p.value = calcValue(p, s.day, s.season); if (chance(s, nat === 'ESP' ? 0.8 : 0.2)) p.contract.releaseClause = nice(p.value * (1.7 + rnd(s)));
        s.players[p.id] = p;
      });
      c.wageBudget = nice(squad.reduce((t, p) => t + p.contract!.wage, 0) * 1.12);
    });
    league.clubIds.forEach((id, i) => { s.clubs[id].rivals = [league.clubIds[i ^ 1]]; });
  }
  for (let i = 0; i < 90; i++) { const age = int(s, 19, 35), p = genPlayer(s, s.day, { pos: pick(s, SHAPE), ovr: int(s, 48, 70), age, nat: pick(s, FOREIGN) }); p.value = calcValue(p, s.day, s.season); s.players[p.id] = p; }
  touchSquads();
  for (const k in s.clubs) { const c = s.clubs[k]; autoPick(s, c.tactic, Object.values(s.players).filter((p) => p.clubId === c.id)); }
}
export const SEASON_START = (y: number) => dayOf(y, 7, 1);
/** Transfer windows as [first day, last day]. */
export const windows = (y: number): [number, number][] => [[dayOf(y, 7, 1), dayOf(y, 8, 31)], [dayOf(y + 1, 1, 1), dayOf(y + 1, 1, 31)]];
export const windowOpen = (s: Save, day = s.day) => windows(s.season).some(([a, b]) => day >= a && day <= b);
export const windowInfo = (s: Save) => { const ws = windows(s.season); const o = ws.find(([a, b]) => s.day >= a && s.day <= b); if (o) return { open: true, days: o[1] - s.day }; const n = ws.find(([a]) => a > s.day) ?? windows(s.season + 1)[0]; return { open: false, days: n[0] - s.day }; };
