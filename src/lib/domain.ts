import { HEX, deriveColors, type DomainColor } from './colors';
import type { Domain, Level, MarkLevel, Profile, RoomKind, Role, SystemState } from './types';

export const LEVELS: Level[] = ['Seconde', 'Première', 'Terminale'];
export const LCODE: Record<Level, string> = { Seconde: '2P', Première: '1P', Terminale: 'TP' };
export const SUBS = ['B1.1', 'B1.2', 'B2'] as const;

export const GROUP_CODES: string[] = LEVELS.flatMap((l) => SUBS.map((s) => LCODE[l] + s));

export const levelOfGroup = (code: string | null | undefined): Level | null => {
  const g = code ? parseGroup(code) : null;
  return g ? g.level : null;
};

/**
 * Reconnaît un groupe écrit de façon approximative : 2PB1.2, 2pb b1.2, 1P B2, TPB1,1, 2 pro B1.2...
 * Retourne null si le texte n'est pas un groupe valide.
 */
export function parseGroup(raw: unknown): { code: string; level: Level; sub: string } | null {
  const t = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\s_-]+/g, '')
    .replace(/,/g, '.');
  const m = t.match(/^(SECONDE|PREMIERE|TERMINALE|TLE|2NDE|2DE|2ND|1ERE|1RE|2|1|T)(?:PRO)?P?B?(1\.1|1\.2|2)$/);
  if (!m) return null;
  const key = m[1];
  const lv = key.startsWith('S') || key.startsWith('2') ? '2' : key.startsWith('P') || key.startsWith('1') ? '1' : 'T';
  const level: Level = ({ '2': 'Seconde', '1': 'Première', T: 'Terminale' } as const)[lv as '2' | '1' | 'T'];
  const sub = 'B' + m[2];
  return { code: LCODE[level] + sub, level, sub };
}

export const BUILTIN_DOMAINS: Record<string, string> = {
  ind: 'Industriel',
  ter: 'Tertiaire',
  bat: 'Bâtiment',
  tra: 'Transversal',
  ate: 'Atelier',
  ann: 'Annexe',
  pen: 'Production d’énergie',
  ten: 'Transport d’énergie',
  hab: 'Sécurité, habilitation',
  rem: 'Ressources essentielles au métier (REM)',
};

/** Liste courante : domaines prédéfinis + domaines ajoutés par un gestionnaire (voir registerDomains) */
export const DOMAINS: Record<Domain, string> = { ...BUILTIN_DOMAINS };

/** Couleurs proposées pour un domaine ajouté : clair (fond, texte) et sombre (fond, texte), contraste AA vérifié par les tests */
export const DOMAIN_PALETTE: Record<string, { name: string; bg: string; fg: string; dbg: string; dfg: string }> = {
  p1: { name: 'Cyan', bg: '#d3eef6', fg: '#0b3f52', dbg: '#17414f', dfg: '#cdeaf3' },
  p2: { name: 'Rose', bg: '#fadbea', fg: '#6e1342', dbg: '#582140', dfg: '#f8d5e6' },
  p3: { name: 'Citron', bg: '#e9f2c2', fg: '#3f4d0b', dbg: '#3e4a17', dfg: '#e6efbd' },
  p4: { name: 'Indigo', bg: '#dcdcf8', fg: '#25256b', dbg: '#2b2c5e', dfg: '#d9d9f6' },
  p5: { name: 'Brun', bg: '#eadccd', fg: '#503118', dbg: '#483322', dfg: '#e9dac9' },
  p6: { name: 'Menthe', bg: '#d0f0dd', fg: '#0f4a28', dbg: '#1b4630', dfg: '#cbeed9' },
  p7: { name: 'Orange vif', bg: '#fcd9b8', fg: '#6a2f00', dbg: '#5e3412', dfg: '#fbd5b0' },
  p8: { name: 'Ardoise', bg: '#d9dee8', fg: '#232c40', dbg: '#2c3548', dfg: '#d5dbe8' },
};

export interface CustomDomain { id: string; label: string; color: string }
export const MAX_CUSTOM_DOMAINS = 20;

export function parseCustomDomains(raw: string | undefined): CustomDomain[] {
  try {
    const v: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(v)) return [];
    return v
      .filter((d): d is CustomDomain => !!d && typeof d.id === 'string' && /^c-[a-z0-9-]{1,17}$/.test(d.id) && typeof d.label === 'string' && d.label.trim().length > 0)
      .map((d) => ({ id: d.id, label: d.label.trim().slice(0, 40), color: d.color in DOMAIN_PALETTE ? d.color : 'p8' }))
      .slice(0, MAX_CUSTOM_DOMAINS);
  } catch {
    return [];
  }
}

const customColor = new Map<string, string>();
/** Met à jour la liste courante des domaines (appelée par la base de données chargée) */
export function registerDomains(list: CustomDomain[]) {
  for (const k of Object.keys(DOMAINS)) if (!(k in BUILTIN_DOMAINS)) delete DOMAINS[k];
  customColor.clear();
  for (const d of list) { DOMAINS[d.id] = d.label; customColor.set(d.id, d.color); }
}

/** Couleurs choisies librement par un gestionnaire (réglage `domain_colors`, { identifiant: '#rrggbb' }) */
export function parseDomainColors(raw: string | undefined): Record<string, string> {
  try {
    const v: unknown = JSON.parse(raw || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([k, c]) => /^[a-z0-9-]{1,20}$/.test(k) && typeof c === 'string' && HEX.test(c)).map(([k, c]) => [k, (c as string).toLowerCase()]));
  } catch {
    return {};
  }
}

let overrides: Record<string, string> = {};
export function registerDomainColors(map: Record<string, string>) { overrides = map; }

/** Couleurs effectives d'un domaine : choix du gestionnaire, sinon couleur prédéfinie ou palette du domaine ajouté */
export function colorsOf(id: Domain): DomainColor {
  if (overrides[id]) return deriveColors(overrides[id]);
  const c = customColor.get(id);
  return DOMAIN_PALETTE[c ?? '']
    ?? DOMAIN_COLORS[id]
    ?? DOMAIN_PALETTE.p8;
}

/** Règles CSS des couleurs choisies, calquées sur celles de la feuille de style (thème clair, sombre automatique, sombre forcé) */
export function domainColorsCss(map: Record<string, string>): string {
  const rules = Object.entries(map).map(([id, hex]) => ({ id, c: deriveColors(hex) }));
  const one = (sel: string, bg: string, fg: string) => `${sel}{--cbg:${bg};--cfg:${fg};}`;
  return [
    ...rules.map(({ id, c }) => one(`.dom-${id}`, c.bg, c.fg)),
    '@media (prefers-color-scheme: dark){',
    ...rules.map(({ id, c }) => one(`:root:not([data-theme='light']) .dom-${id}`, c.dbg, c.dfg)),
    '}',
    ...rules.map(({ id, c }) => one(`:root[data-theme='dark'] .dom-${id}`, c.dbg, c.dfg)),
    '@media print{',
    ...rules.map(({ id, c }) => one(`:root:root:root .dom-${id}`, c.bg, c.fg)),
    '}',
  ].join('\n');
}

/** Classe CSS de couleur d'un domaine dans le semainier */
export const domainClass = (id: Domain) => (overrides[id] ? `dom-${id}` : `dom-${customColor.get(id) ?? id}`);
/** Nom d'un domaine, même si on ne le connaît plus */
export const domainLabel = (id: Domain) => DOMAINS[id] ?? id;

/** Couleurs des domaines prédéfinis dans le semainier : fond, texte (contraste AA vérifié en clair et en sombre) */
export const DOMAIN_COLORS: Record<string, { bg: string; fg: string; dbg: string; dfg: string }> = {
  ind: { bg: '#dbe7f7', fg: '#14305c', dbg: '#243a5e', dfg: '#d6e4fa' },
  ter: { bg: '#e6e0f3', fg: '#33225e', dbg: '#35294f', dfg: '#e0d8f5' },
  bat: { bg: '#fbe3cf', fg: '#6b3410', dbg: '#5a3820', dfg: '#fbe0cb' },
  tra: { bg: '#e6e8ec', fg: '#2c3440', dbg: '#343a45', dfg: '#e2e5ea' },
  ate: { bg: '#dcefd9', fg: '#1d4a1a', dbg: '#27442a', dfg: '#d8efd5' },
  ann: { bg: '#f6e9b8', fg: '#5a4500', dbg: '#524512', dfg: '#f6e8b4' },
  pen: { bg: '#cfeee9', fg: '#0d4a42', dbg: '#1f4a45', dfg: '#cdeee9' },
  ten: { bg: '#f6d9e0', fg: '#6a1630', dbg: '#552334', dfg: '#f6d6de' },
  hab: { bg: '#f8d4d0', fg: '#7a1a12', dbg: '#5a2622', dfg: '#f8d2cd' },
  rem: { bg: '#e8e1d2', fg: '#4a3d1f', dbg: '#40392a', dfg: '#e8e0d0' },
};


export const ROOM_KINDS: Record<RoomKind, string> = {
  atelier: 'Atelier',
  salle: 'Salle de cours',
  labo: 'Laboratoire',
  info: 'Salle informatique',
  autre: 'Autre',
};

export const SYSTEM_STATES: Record<SystemState, { label: string; tone: Tone }> = {
  service: { label: 'En service', tone: 'ok' },
  cablage: { label: 'En cours de câblage', tone: 'info' },
  depannage: { label: 'En dépannage pédagogique', tone: 'warn' },
  hs: { label: 'En panne système', tone: 'bad' },
};

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'idle' | 'pa';

export const PRIORITIES = {
  n: { label: 'Normale', tone: 'idle' as Tone, rank: 1 },
  h: { label: 'Haute', tone: 'warn' as Tone, rank: 2 },
  u: { label: 'Urgente', tone: 'bad' as Tone, rank: 3 },
};

export const MAINT_STATUS = {
  open: { label: 'Ouverte', tone: 'info' as Tone },
  wip: { label: 'En cours', tone: 'warn' as Tone },
  done: { label: 'Terminée', tone: 'ok' as Tone },
};

export const TOOL_STATES = {
  ok: { label: 'Disponible', tone: 'ok' as Tone },
  usage: { label: 'À contrôler', tone: 'warn' as Tone },
  hs: { label: 'Hors service', tone: 'bad' as Tone },
};

export const PERIOD_KINDS = { vacances: 'Vacances', ferie: 'Jour férié', autre: 'Autre période' };

export const MAINT_KIND = { prev: 'Préventive', corr: 'Corrective' };

export const PURCHASE_STATUS = {
  req: { label: 'Demandée', tone: 'info' as Tone },
  ok: { label: 'Validée', tone: 'ok' as Tone },
  ord: { label: 'Commandée', tone: 'warn' as Tone },
  recv: { label: 'Reçue', tone: 'ok' as Tone },
  no: { label: 'Refusée', tone: 'bad' as Tone },
};

export const ROLES: Record<Role, string> = { admin: 'Gestionnaire', prof: 'Enseignant', lecture: 'Lecture seule' };

export const COMPETENCES: Record<string, string> = {
  C1: 'Analyser les conditions de l’opération et son contexte',
  C2: 'Organiser l’opération dans son contexte',
  C3: 'Définir une installation à l’aide de solutions préétablies',
  C4: 'Réaliser une installation de manière éco-responsable',
  C5: 'Contrôler les grandeurs caractéristiques de l’installation',
  C6: 'Régler, paramétrer les matériels de l’installation',
  C7: 'Valider le fonctionnement de l’installation',
  C8: 'Diagnostiquer un dysfonctionnement',
  C9: 'Remplacer un matériel électrique',
  C10: 'Exploiter les outils numériques dans le contexte professionnel',
  C11: 'Compléter les documents liés aux opérations',
  C12: 'Communiquer entre professionnels sur l’opération',
  C13: 'Communiquer avec le client/usager sur l’opération',
};

/** Critères d’évaluation de chaque compétence du référentiel MELEC (annexe Ib), numérotés dans l’ordre : C1-1, C1-2… */
export const CRITERIA: Record<string, string[]> = {
  C1: [
    "Les informations nécessaires sont recueillies",
    "Les contraintes techniques et d’exécution sont repérées",
    "Les contraintes liées à l’efficacité énergétique sont repérées",
    "Les risques professionnels sont évalués",
    "Les mesures de prévention de santé et sécurité au travail sont proposées",
    "Les contraintes environnementales sont recensées",
    "Les interactions avec les autres intervenants sont repérées",
    "Les habilitations et certifications nécessaires à l’opération sont identifiées",
  ],
  C2: [
    "Après inventaire, les matériels, équipements et outillages manquants sont listés",
    "Le bon d’approvisionnement ou bon de commande est complété",
    "Les tâches sont réparties en fonction des habilitations et des certifications des électriciens affectés",
    "La répartition des tâches prend en compte l’avancement des autres intervenants",
    "Les activités sont organisées de manière chronologique",
    "Les contraintes propres au poste de travail y compris environnementales sont prises en compte",
    "Les activités sont (ré)organisées en fonction des aléas (techniques, organisationnels, …)",
    "Les règles de santé et de sécurité au travail sont respectées",
    "Le poste de travail est organisé avec ergonomie",
    "Le poste de travail est approvisionné en matériels, équipements et outillages",
    "Le lieu d’activité est restitué quotidiennement propre et en ordre",
  ],
  C3: [
    "Le dossier technique des opérations est constitué et complet",
    "La solution technique proposée répond au besoin du client et elle est pertinente",
    "La solution technique proposée intègre les enjeux d’efficacité énergétique",
  ],
  C4: [
    "Les matériels sont posés conformément aux prescriptions et règles de l’art",
    "Le façonnage est réalisé conformément aux prescriptions et règles de l’art",
    "Les câblages et les raccordements sont réalisés conformément aux prescriptions et règles de l’art",
    "Les adaptations techniques nécessaires sont réalisées",
    "Les réalisations respectent les contraintes liées à l’efficacité énergétique",
    "Les autocontrôles sont réalisés et les fiches d’autocontrôles sont complétées",
    "Les déchets sont triés et évacués de manière sélective",
    "Le consommable est utilisé sans gaspillage",
    "Les règles de santé et de sécurité au travail sont respectées",
    "Les procédures de respect de l’environnement des lieux et des biens sont appliquées",
  ],
  C5: [
    "Les contrôles (visuels, caractéristiques …) sont réalisés",
    "Les mesures (électriques, dimensionnelles, …) sont réalisées",
    "Les mesures liées à l’efficacité énergétique sont réalisées",
    "Les essais adaptés sont réalisés",
    "Les grandeurs contrôlées sont correctement interprétées au regard des prescriptions",
    "Les règles de santé et de sécurité au travail sont respectées",
  ],
  C6: [
    "Les réglages sont réalisés conformément aux prescriptions",
    "Les réglages prennent en compte l’efficacité énergétique",
    "Les paramétrages guidés sont réalisés conformément aux prescriptions",
    "Les règles de santé et de sécurité au travail sont respectées",
  ],
  C7: [
    "L’installation est mise en fonctionnement conformément aux prescriptions",
    "Le fonctionnement est conforme aux spécifications du cahier des charges (y compris celles liées à l’efficacité énergétique)",
    "Les opérations nécessaires à la levée de réserves sont faites",
    "Les règles de santé et de sécurité au travail sont respectées",
  ],
  C8: [
    "Les informations relatives au dysfonctionnement sont analysées",
    "Le fonctionnement de l’installation est analysé",
    "Le diagnostic est posé",
    "Le diagnostic est pertinent et complet",
    "Les règles de santé et de sécurité au travail sont respectées",
  ],
  C9: [
    "Le matériel électrique à remplacer est identifié",
    "Le matériel électrique à remplacer est correctement déposé",
    "Le matériel électrique de remplacement est correctement choisi",
    "Le matériel électrique de remplacement est correctement installé",
    "Le fonctionnement est vérifié après rétablissement des énergies",
    "Les règles de santé et de sécurité au travail sont respectées",
  ],
  C10: [
    "Les applications numériques (logiciels de représentation graphique, de dimensionnement, de chiffrage, …) sont exploitées avec pertinence",
    "La recherche d’information est faite avec pertinence",
    "Les moyens et outils de communication numériques sont exploités avec pertinence",
    "Les moyens et outils de communication sont exploités de manière éthique et responsable",
  ],
  C11: [
    "Les documents à compléter sont identifiés",
    "Les informations nécessaires sont identifiées",
    "Les documents sont complétés ou modifiés correctement",
  ],
  C12: [
    "Les informations nécessaires à la communication (les contraintes des autres intervenants, les aléas rencontrés, les consignes de la hiérarchie, la préparation de la réunion de chantier …) sont identifiées",
    "Les contraintes techniques sont expliquées",
    "Les choix technologiques sont argumentés",
    "Les choix économiques sont expliqués",
    "Les contraintes techniques liées à la performance énergétique de l’installation sont expliquées",
    "L’état d’avancement de l’opération est justifié",
    "Les difficultés sont remontées à la hiérarchie",
  ],
  C13: [
    "Les besoins du client sont collectés",
    "Les contraintes techniques d’utilisation et de performances énergétiques de l’installation sont expliquées",
    "Les usages et le fonctionnement de l’installation sont maîtrisés par le client/l’usager",
    "Les choix technologiques et économiques sont expliqués",
    "L’état d’avancement de l’opération et ses contraintes sont expliqués",
    "Les prestations complémentaires sont expliquées",
    "La satisfaction client est collectée",
  ],
};

/** Code d'un critère : compétence C1, rang 1 → « C1-1 » */
export const criterionCode = (comp: string, index: number) => `${comp}-${index + 1}`;
/** Tous les critères, dans l'ordre du référentiel */
export const ALL_CRITERIA: Array<{ code: string; comp: string; label: string }> = Object.entries(CRITERIA).flatMap(([comp, l]) => l.map((label, i) => ({ code: criterionCode(comp, i), comp, label })));
const CRITERION_LABEL = new Map(ALL_CRITERIA.map((c) => [c.code, c.label]));
/** Libellé d'un critère (« Les informations nécessaires sont recueillies »), ou chaîne vide s'il n'existe pas */
export const criterionLabel = (code: string) => CRITERION_LABEL.get(code) ?? '';
/** Compétence d'un critère : « C12-3 » → « C12 » */
export const criterionComp = (code: string) => /^(C\d+)-\d+$/.exec(code)?.[1] ?? null;
/** Trie des codes de critères dans l'ordre du référentiel, sans doublon ni code inconnu */
export const sortCriteria = (codes: string[]) => ALL_CRITERIA.filter((c) => codes.includes(c.code)).map((c) => c.code);

/** Compétences communes du vademecum de Seconde (famille des métiers de la transition numérique et énergétique) */
export const CC_LABELS: Record<string, string> = {
  CC11: 'Collecter les données nécessaires à l’intervention ou à la réalisation en utilisant les outils numériques',
  CC12: 'Ordonner les données nécessaires à l’intervention ou à la réalisation en tenant compte des interactions avec les autres intervenants',
  CC13: 'Repérer les contraintes liées à l’efficacité énergétique',
  CC21: 'Organiser son poste de travail en assurant la sécurité de tous les intervenants',
  CC22: 'Identifier les EPC et les EPI adaptés à l’intervention',
  CC23: 'Déterminer les matériels, les produits et les outillages nécessaires à la réalisation de son intervention',
  CC31: 'Identifier les éléments d’un système énergétique, de son installation électrique et de son environnement numérique',
  CC32: 'Identifier les grandeurs physiques nominales associées à l’installation (températures, pression, puissances, intensités, tensions, …)',
  CC33: 'Représenter tout ou partie d’une installation, manuellement ou avec un outil numérique',
  CC41: 'Implanter les matériels et les supports',
  CC42: 'Réaliser l’installation et/ou les modifications des réseaux fluidiques et/ou les câblages électriques',
  CC43: 'Opérer avec une attitude écoresponsable',
  CC51: 'Contrôler la conformité des réalisations sur les réseaux fluidiques et les installations électriques',
  CC52: 'Déterminer les réglages nécessaires pour obtenir le fonctionnement attendu du système',
  CC53: 'Identifier les modes opératoires des essais normatifs nécessaires à la mise en service des installations',
  CC61: 'Appliquer les mesures de prévention des risques professionnels',
  CC62: 'Réaliser les opérations de mise en service et/ou d’arrêt de l’installation',
  CC63: 'Réaliser les mesures nécessaires pour valider le fonctionnement de l’installation',
  CC71: 'Contrôler les données d’exploitation (indicateurs, voyants…) par rapport aux attendus',
  CC72: 'Constater la défaillance',
  CC73: 'Lister des hypothèses de panne et/ou de dysfonctionnement',
  CC81: 'Compléter les documents techniques et administratifs',
  CC82: 'Expliquer l’état d’avancement des opérations, leurs contraintes et leurs difficultés',
  CC83: 'Formuler un compte-rendu, un rapport d’activité',
  CC91: 'Interpréter les informations du client et/ou l’exploitant sur ses besoins',
  CC92: 'Expliquer le fonctionnement et l’utilisation de l’installation au client et/ou à l’exploitant',
};

/** Famille de compétences communes TNE associée à une compétence MELEC : C1 → CC1, C6 → CC5 (C5, C9, C10, C12 n'en ont pas) */
export const C_TO_CCFAMILY: Record<string, string> = { C1: 'CC1', C2: 'CC2', C3: 'CC3', C4: 'CC4', C6: 'CC5', C7: 'CC6', C8: 'CC7', C11: 'CC8', C13: 'CC9' };
/** Compétences communes (CC11…) rattachées à une compétence MELEC */
export const ccItemsOfC = (c: string): string[] => Object.keys(CC_LABELS).filter((cc) => cc.slice(0, 3) === C_TO_CCFAMILY[c]);
/** Famille d'une compétence commune : CC12 → CC1 */
export const ccFamily = (cc: string) => cc.slice(0, 3);
/** Intitulé court des familles CC1…CC9, d'après la correspondance avec le référentiel */
export const ccFamilyLabel = (fam: string): string => { const c = Object.entries(C_TO_CCFAMILY).find(([, f]) => f === fam)?.[0]; return c ? COMPETENCES[c] : fam; };

/** Correspondance du vademecum : CC1 ↔ C1, CC2 ↔ C2, CC3 ↔ C3, CC4 ↔ C4, CC5 ↔ C6, CC6 ↔ C7, CC7 ↔ C8, CC8 ↔ C11, CC9 ↔ C13 */
const CC_TO_C: Record<string, string> = { '1': 'C1', '2': 'C2', '3': 'C3', '4': 'C4', '5': 'C6', '6': 'C7', '7': 'C8', '8': 'C11', '9': 'C13' };
/** Compétence MELEC du référentiel qui correspond à une compétence commune (CC11 → C1), ou null */
export const ccToC = (cc: string): string | null => CC_TO_C[/^CC(\d)\d$/.exec(cc)?.[1] ?? ''] ?? null;

export const MARKS: MarkLevel[] = ['NA', 'ECA', 'PA', 'A'];
export const MARK_LABEL: Record<MarkLevel, string> = {
  NA: 'Non acquis',
  ECA: 'En cours d’acquisition',
  PA: 'Partiellement acquis',
  A: 'Acquis',
};
export const MARK_TONE: Record<MarkLevel, Tone> = { NA: 'bad', ECA: 'warn', PA: 'pa', A: 'ok' };

/** Plage horaire affichée par défaut et horaires d'ouverture pour le taux d'occupation */
export const DAY_START = 8 * 60;
export const DAY_END = 18 * 60;

/** Nom affiché d'un utilisateur : nom saisi, sinon prenom.nom de l'adresse mail */
export function displayName(p: Pick<Profile, 'full_name' | 'email'> | undefined | null): string {
  if (!p) return 'Inconnu';
  if (p.full_name && p.full_name.trim()) return p.full_name.trim();
  const local = p.email.split('@')[0] ?? p.email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export const eur = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

export const normalize = (x: unknown) =>
  String(x ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export const byText = <T,>(f: (x: T) => string) => (a: T, b: T) => f(a).localeCompare(f(b), 'fr', { numeric: true });
