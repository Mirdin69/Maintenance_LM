import { ALL_CRITERIA, COMPETENCES, DOMAINS, LEVELS } from '@/lib/domain';
import { TP_COLUMNS } from '@/lib/importTp';
import { readGrids } from '@/components/PlanningImport';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EXAMPLE = '(exemple – à supprimer)';

/** Fichier type Excel pour lister des TP : feuille « TP » à remplir (listes déroulantes niveau et domaine) et feuille « Aide » (valeurs reconnues) */
export async function tpTemplate(): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('TP');
  const wide: Record<string, number> = { Titre: 38, Objectif: 44, Compétences: 22, Critères: 30, Systèmes: 26, Enseignant: 22, Séquence: 22, Domaine: 28 };
  ws.columns = TP_COLUMNS.map((h) => ({ header: h, width: wide[h] ?? 14 }));
  ws.addRows([
    ['TP-001', `${EXAMPLE} Câblage d’un va-et-vient`, 'Seconde', Object.values(DOMAINS)[0], 4, 'A. Verwaerde', 'Séquence 1', 'Câbler et tester un circuit', 'C1 C4', 'C1-1 C4-1', ''],
    ['TP-002', `${EXAMPLE} Mise en service d’une installation`, 'Première', Object.values(DOMAINS)[0], 7, '', '', '', 'C6 C7', 'C6-1 C7-1 C7-2', ''],
  ]);
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const col = (name: string) => TP_COLUMNS.indexOf(name) + 1;
  for (let r = 2; r <= 300; r++) {
    ws.getCell(r, col('Niveau')).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${LEVELS.join(',')}"`] };
    ws.getCell(r, col('Domaine')).dataValidation = { type: 'list', allowBlank: true, formulae: ['Aide!$B$2:$B$40'] };
  }
  const aide = wb.addWorksheet('Aide');
  aide.columns = [{ width: 14 }, { width: 44 }, { width: 14 }, { width: 70 }, { width: 14 }, { width: 70 }];
  aide.addRow(['Niveaux', 'Domaines', 'Compétences', '', 'Critères', '']);
  aide.getRow(1).font = { bold: true };
  const domains = Object.values(DOMAINS);
  const comps = Object.entries(COMPETENCES);
  const n = Math.max(LEVELS.length, domains.length, comps.length, ALL_CRITERIA.length);
  for (let i = 0; i < n; i++) {
    aide.addRow([LEVELS[i] ?? '', domains[i] ?? '', comps[i]?.[0] ?? '', comps[i]?.[1] ?? '', ALL_CRITERIA[i]?.code ?? '', ALL_CRITERIA[i]?.label ?? '']);
  }
  const r0 = n + 3;
  [
    'Mode d’emploi',
    '1. Remplissez la feuille « TP » : une ligne par TP. Seul le Titre est obligatoire. Supprimez les deux lignes d’exemple.',
    '2. Niveau : Seconde, Première ou Terminale (Seconde par défaut). Durée en heures (4, 7, 3,5…).',
    '3. Enseignant : nom ou e-mail d’un compte ; un nom inconnu est gardé comme texte.',
    '4. Compétences : C1 C2 C3… séparées par des espaces ou des virgules.',
    '5. Critères : C1-1 C2-1 C12-1… (voir la liste ci-dessus). Chaque critère ajoute sa compétence.',
    '6. Systèmes : noms exacts des systèmes, séparés par « ; ».',
    '7. Dans le site : Pédagogie > Catalogue des TP > Coller une liste de TP > Charger un fichier Excel.',
  ].forEach((t, i) => { aide.getCell(r0 + i, 1).value = t; if (i === 0) aide.getCell(r0, 1).font = { bold: true }; });
  return new Blob([(await wb.xlsx.writeBuffer()) as ArrayBuffer], { type: XLSX });
}

/** Lit un fichier Excel (feuille « TP » ou première feuille) ou CSV et le rend en texte tabulé, prêt pour l'import ; les lignes d'exemple sont ignorées */
export async function tpFileToText(file: File): Promise<string> {
  const sheets = await readGrids(file);
  const sheet = sheets.find((s) => s.name.trim().toLowerCase() === 'tp') ?? sheets[0];
  if (!sheet) throw new Error('Le fichier ne contient aucune feuille.');
  const titleCol = (sheet.grid[0] ?? []).findIndex((c) => /^(titre|nom|nom du tp|intitule|intitulé)$/i.test(c.trim()));
  return sheet.grid
    .filter((r) => r.some((c) => c.trim()))
    .filter((r, i) => i === 0 || !(r[titleCol >= 0 ? titleCol : 1] ?? '').trim().startsWith('(exemple'))
    .map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, ' ').trim()).join('\t'))
    .join('\n');
}
