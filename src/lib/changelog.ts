/** Historique des mises à jour du site, de la plus récente à la plus ancienne (à compléter à chaque évolution) */
export interface Release { date: string; title: string; items: string[] }

export const CHANGELOG: Release[] = [
  { date: '2026-12-23', title: 'Google Drive pour les images', items: [
    'Champs d’image : Parcourir le Drive et Déposer dans le Drive partagé du lycée (réglage dans Administration > Google Drive).',
  ] },
  { date: '2026-12-22', title: 'PFMP en parcours Y', items: [
    'Administration > PFMP : option Parcours Y en Terminale, des cours restent possibles sur la plage.',
    'Notes de mise à jour : éditeur de texte complet et images en 3 tailles (petit, moyen, grand) avec réduction automatique.',
  ] },
  { date: '2026-12-21', title: 'Titre et icône de l’onglet', items: [
    'Administration > Apparence : le titre du site et une icône s’affichent dans l’onglet du navigateur.',
  ] },
  { date: '2026-12-18', title: 'Accueil personnalisable', items: [
    'Menu du compte > ⚙ Personnaliser l’accueil : afficher, masquer et réordonner les blocs.',
    'Administration > Fonctions et pictogrammes : masquer des fonctions pour tous et choisir un pictogramme par fonction.',
    'Ma semaine : bouton Noter pour ajouter une note sur le TP en fenêtre.',
  ] },
  { date: '2026-12-17', title: 'Notes sur les TP', items: [
    'Catalogue des TP > Notes : ce qui s’est bien passé, ce qui est à améliorer, points de vigilance, avec groupe et séance facultatifs.',
    'Fichier type Excel pour lister et ajouter des TP.',
  ] },
  { date: '2026-12-14', title: 'Historique des mises à jour et notes en pop-up', items: [
    'Administration > Mises à jour : historique du site et notes de mise à jour affichées en pop-up pendant une durée limitée (modifiables par un gestionnaire).',
  ] },
  { date: '2026-12-13', title: 'Semainier par niveau, filtres personnels, import de critères', items: [
    'Jour dédié : Lundi (Seconde), Mardi (Première, avec heure de technologie commune et bloc de 3 h avec 1 enseignant), Mercredi (Terminale, 2 plages de 2 h).',
    'Cases « Mes TP uniquement » (semainier décochée, catalogue cochée) et « Mes niveaux uniquement ».',
    'Un gestionnaire peut voir le site comme un autre utilisateur (lecture seule).',
    'Import de TP depuis Excel : critères d’évaluation (C1-1 C2-1…).',
    'Compétences et critères du référentiel sur la fiche du TP, synthèse des compétences, objectifs d’évaluation et bulles d’état sur l’accueil.',
    'PFMP par niveau ou groupe, Seconde TNE (compétences communes), séances bilan.',
    'Ergonomie : Ma semaine, récents du menu des TP, bouton Annuler, affichage mobile.',
  ] },
  { date: '2026-11-30', title: 'Pannes pédagogiques et états des systèmes', items: [
    'Pédagogie > Pannes pédagogiques : suivi horodaté lié au système, au cours, au TP et à l’enseignant.',
    'États des systèmes : En service, En cours de câblage, En dépannage pédagogique, En panne système.',
  ] },
  { date: '2026-11-22', title: 'Fiches séquence et séance, export Word et PDF', items: [
    'Fiches au plan des documents de l’équipe, exportables en Word (.docx) et en PDF.',
  ] },
  { date: '2026-11-11', title: 'Comptes, invitations, salle conseillée', items: [
    'Comptes : envoi d’un lien de connexion, invitation d’un enseignant avec rôle et groupes.',
    'Salle conseillée sur le TP, reprise dans le semainier, avec proposition d’affecter la salle choisie.',
    'Administration regroupée en listes par catégorie ; export agenda .ics, étiquettes QR, effectifs par groupe.',
    'Import de planning Excel à double en-tête avec aperçu avant import.',
  ] },
  { date: '2026-11-10', title: 'Planning du lundi, horaires, sous-TP', items: [
    'Vue Lundi heure par heure (carrousel, mode à construire, proposition d’après le semainier, impression).',
    'Horaires de TP réglables, plusieurs cours par demi-journée, plusieurs salles par cours.',
    'Sous-TP (principal dans le semainier, sous-TP dans les rotations) ; catalogue des TP avec recherche et tri.',
    'Import de planning Excel, occupation des salles, couleurs des domaines, impression avec logo.',
  ] },
  { date: '2026-11-08', title: 'Confidentialité et idées', items: [
    'Pseudonymisation des élèves, page de confidentialité ; fonctions élèves désactivables.',
    'Boîte à idées d’amélioration. Nouvelle année scolaire : vacances zone A et préremplissage du semainier.',
  ] },
  { date: '2026-11-07', title: 'Premières versions', items: [
    'Navigation par rubriques, fil d’Ariane, aide, impression, connexion par e-mail et mot de passe.',
    'Catalogue des TP avec import depuis Excel, domaines personnalisés, copie de semaine en carrousel.',
  ] },
];
