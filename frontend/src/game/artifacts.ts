/**
 * Collectible lore entries for the "Musée des Réussites de l'Humanité" —
 * short exhibits spanning 2006 to 2046, unlocked at random while playing.
 * Pure data; no gameplay/score/timer coupling.
 */
export interface Artifact {
  id: string;
  year: number;
  title: string;
  lore: string;
}

export const ARTIFACTS: Artifact[] = [
  { id: 'art-2006', year: 2006, title: 'Premier Réseau Satellite Citoyen', lore: 'Le lancement du premier réseau satellite open-source a connecté les zones rurales du globe en moins d’une décennie.' },
  { id: 'art-2009', year: 2009, title: 'Carnet de Code Partagé', lore: 'Le premier dépôt de code mondial a prouvé qu’un million d’inconnus pouvaient bâtir un même logiciel sans jamais se rencontrer.' },
  { id: 'art-2012', year: 2012, title: 'Vaccin Universel de la Grippe', lore: 'Une équipe internationale a mis fin aux pandémies grippales saisonnières avec une seule formule adaptable.' },
  { id: 'art-2015', year: 2015, title: 'Accord Climatique de Troisième Génération', lore: 'Le premier traité climatique réellement contraignant a inversé la courbe des émissions mondiales.' },
  { id: 'art-2018', year: 2018, title: 'Visière Holo-Explorateur', lore: 'L’ancêtre des visières de navigation portées aujourd’hui par les Explorateurs 2046.' },
  { id: 'art-2020', year: 2020, title: 'Ondes Plasma Stabilisées', lore: 'La première propulsion plasma stable a ouvert la voie aux premiers surfeurs spatiaux civils.' },
  { id: 'art-2023', year: 2023, title: 'Nuit de l’Info, Édition Fondatrice', lore: 'Le hackathon qui a donné naissance à la première génération de "Dev-404", codant jusqu’à l’aube.' },
  { id: 'art-2026', year: 2026, title: 'Protocole Zéro-Faim', lore: 'La distribution algorithmique des surplus alimentaires a éradiqué la famine chronique dans 40 pays.' },
  { id: 'art-2029', year: 2029, title: 'Bibliothèque Universelle Hors-Ligne', lore: 'Toute connaissance humaine compressée pour tenir sur un module consultable sans électricité.' },
  { id: 'art-2032', year: 2032, title: 'Armure Or du Conservateur', lore: 'Le premier exosquelette conçu non pour combattre, mais pour protéger les archives du musée.' },
  { id: 'art-2034', year: 2034, title: 'Thérapie Génique à Dose Unique', lore: 'Une seule injection a suffi à corriger les maladies héréditaires les plus répandues.' },
  { id: 'art-2037', year: 2037, title: 'Réseau de Fusion Partagée', lore: 'La première centrale à fusion connectée à un réseau civil a rendu l’énergie quasi gratuite.' },
  { id: 'art-2040', year: 2040, title: 'Traducteur Universel Temps Réel', lore: 'La dernière barrière de langue humaine est tombée lors du Sommet des Nations Unies de 2040.' },
  { id: 'art-2043', year: 2043, title: 'Dôme de Régénération Corallienne', lore: 'Les récifs mondiaux, déclarés perdus, ont été intégralement régénérés par biotechnologie open-source.' },
  { id: 'art-2046', year: 2046, title: 'Portail du Musée 2046', lore: 'Le portail que vous traversez à chaque victoire — symbole de vingt ans de réussites partagées.' },
];
