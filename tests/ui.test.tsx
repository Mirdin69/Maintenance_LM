// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '@/App';
import { configureDemo } from '@/lib/api.fake';

const open = async (as: string, tab: string, studentsOn = true) => {
  configureDemo({ as: as as never, studentsOn });
  window.location.hash = tab;
  render(<App />);
};

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('parc:sem-levels', 'non'); window.localStorage.setItem('parc:cat-levels', 'non');
  window.localStorage.setItem('parc:cat-mine', 'non'); // les tests voient tous les TP, sauf ceux qui testent la case « Mes TP uniquement »
  window.location.hash = '';
});


/** Section de l'administration : ouvre la liste déroulante qui la contient, puis la choisit */
async function adminTo(name: string) {
  await waitFor(() => expect(document.querySelector('.menubar')).not.toBeNull());
  const direct = screen.queryByRole('button', { name });
  if (direct) { await userEvent.click(direct); return; }
  for (const trigger of await screen.findAllByRole('button', { expanded: false })) {
    if (!trigger.hasAttribute('aria-haspopup')) continue;
    await userEvent.click(trigger);
    const item = screen.queryByRole('button', { name });
    if (item) { await userEvent.click(item); return; }
    await userEvent.click(trigger);
  }
  throw new Error(`Section d’administration introuvable : ${name}`);
}

describe('accès', () => {
  it('affiche la connexion hors session et refuse un autre domaine', async () => {
    await open('signedout', '');
    await userEvent.click(await screen.findByRole('button', { name: /Première connexion/i }));
    const input = await screen.findByLabelText(/Adresse e-mail/i);
    await userEvent.type(input, 'eleve@gmail.com');
    await userEvent.click(screen.getByRole('button', { name: /Recevoir le lien/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('@lamache.org');
  });
  it('affiche l’attente de validation', async () => {
    await open('pending', '');
    expect(await screen.findByText(/en attente de validation/i)).toBeInTheDocument();
  });
  it('masque l’administration à un enseignant', async () => {
    await open('prof', '');
    await screen.findByText('Tableau de bord');
    expect(screen.queryByRole('button', { name: 'Administration' })).toBeNull();
  });
  it('montre l’administration au gestionnaire', async () => {
    await open('admin', 'admin');
    expect(await screen.findByText(/Comptes à valider/)).toBeInTheDocument();
  });
});

describe('salles et occupation', () => {
  it('liste les salles et la salle partagée (Administration)', async () => {
    await open('admin', 'admin');
    await adminTo('Salles');
    expect(await screen.findByText('Grand atelier')).toBeInTheDocument();
    expect(screen.getAllByText('Partagée').length).toBeGreaterThan(0);
  });
  it('un enseignant n’a plus d’onglet Salles ni Administration', async () => {
    await open('prof', '');
    await screen.findByText('Tableau de bord');
    expect(screen.queryByRole('button', { name: 'Salles' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Administration' })).toBeNull();
  });
  it('refuse un créneau en conflit avec un message clair', async () => {
    await open('admin', 'edt');
    await userEvent.click(await screen.findByText('Ajouter un créneau'));
    await userEvent.selectOptions(screen.getByLabelText(/Salle \*/), 'A101');
    await userEvent.selectOptions(screen.getByLabelText(/Groupe \*/), '1PB1.1');
    await userEvent.click(screen.getByLabelText('mercredi'));
    await userEvent.click(screen.getByLabelText('lundi'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Conflit de salle/));
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
  });
  it('propose les salles libres', async () => {
    await open('admin', 'occupation');
    await screen.findByText('Trouver une salle libre');
    expect(screen.getAllByRole('button', { name: /Réserver/ }).length).toBeGreaterThan(0);
  });
});

describe('administration', () => {
  it('gère les élèves depuis Administration, plus depuis le suivi', async () => {
    await open('admin', 'admin');
    await adminTo('Élèves');
    expect(await screen.findByText('Mise à jour par fichier Excel')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Prénom de l’élève à ajouter dans 2PB1.1/), 'Nina');
    await userEvent.type(screen.getByLabelText(/Nom de famille/), 'Tessier{enter}');
    expect(await screen.findByText('Nina TE')).toBeInTheDocument();
    expect(screen.queryByText(/Tessier/)).toBeNull();
    const row = screen.getByText('Nina TE').closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Effacer' }));
    expect(screen.queryByText(/retrouver la plupart des suppressions/)).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(screen.queryByText('Nina TE')).toBeNull());
  });
  it('purge les élèves sortis après la durée de conservation et affiche la page de confidentialité', async () => {
    const old = new Date(); old.setMonth(old.getMonth() - 30);
    await open('admin', 'admin');
    await api.insert('students', [{ name: 'Vieux VI', group_code: '2PB1.1', left_at: old.toISOString().slice(0, 10) }, { name: 'Actif AC', group_code: '2PB1.1' }]);
    await adminTo('Confidentialité');
    expect(await screen.findByText(/À purger maintenant/)).toHaveTextContent('1 élève sorti');
    await userEvent.click(screen.getByRole('button', { name: 'Lancer la purge maintenant' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    await waitFor(async () => expect((await api.select<{ name: string }>('students')).map((s) => s.name)).not.toContain('Vieux VI'));
    expect((await api.select<{ name: string }>('students')).map((s) => s.name)).toContain('Actif AC');
    window.location.hash = 'confidentialite';
    expect(await screen.findByRole('heading', { name: 'Confidentialité et données personnelles' })).toBeInTheDocument();
    expect(screen.getByText(/2 premières lettres du nom/)).toBeInTheDocument();
  });
  it('le suivi des élèves n’a plus d’import', async () => {
    await open('admin', 'eleves');
    await screen.findByRole('heading', { name: 'Suivi des élèves' });
    expect(screen.queryByText(/Mise à jour par fichier/)).toBeNull();
    expect(screen.queryByText(/Ajouter ou mettre à jour des élèves/)).toBeNull();
  });
  it('ajoute un outil dans la liste', async () => {
    await open('admin', 'admin');
    await adminTo('Outils');
    await userEvent.click(await screen.findByText('Ajouter un outil'));
    await userEvent.type(screen.getByLabelText(/Nom \*/), 'Pince coupante');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter l’outil' }));
    expect(await screen.findByText('Pince coupante')).toBeInTheDocument();
    expect(screen.getByText('Multimètre numérique CAT III')).toBeInTheDocument();
  });
  it('enregistre le titre et les logos', async () => {
    await open('admin', 'admin');
    await adminTo('Apparence');
    const title = await screen.findByLabelText('Titre du site');
    await userEvent.clear(title);
    await userEvent.type(title, 'Atelier La Mache');
    await userEvent.type(screen.getByLabelText('Logo du lycée'), 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view?usp=sharing');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.getAllByText('Atelier La Mache').length).toBeGreaterThan(0));
    const img = document.querySelector('img[alt="Logo du lycée"]') as HTMLImageElement;
    expect(img.src).toContain('drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrSt');
  });
  it('les outils sont visibles par un enseignant, sans modification', async () => {
    await open('prof', 'systemes');
    await userEvent.click(await screen.findByRole('button', { name: 'Outils' }));
    expect(await screen.findByText('Multimètre numérique CAT III')).toBeInTheDocument();
    expect(screen.queryByText('Ajouter un outil')).toBeNull();
  });
});

describe('textes des onglets et jours par niveau', () => {
  it('modifie le commentaire d’un onglet et le retire de l’impression', async () => {
    await open('admin', 'admin');
    await adminTo('Textes');
    const area = (await screen.findAllByLabelText(/sous le titre « Tableau de bord »/))[0];
    await userEvent.clear(area);
    await userEvent.type(area, 'Bienvenue à l’atelier');
    const panel = area.closest('section') as HTMLElement;
    await userEvent.click(within(panel).getByLabelText('Imprimer ce commentaire'));
    await userEvent.click(within(panel).getByRole('button', { name: 'Enregistrer' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Accueil' }));
    const p = await screen.findByText('Bienvenue à l’atelier');
    expect(p.className).toContain('no-print');
  });
  it('règle les jours affichés séparément pour chaque niveau', async () => {
    await open('admin', 'admin');
    await adminTo('Calendrier');
    const fri = async (l: string) => within(await screen.findByRole('group', { name: `Jours affichés ${l}` })).getByLabelText('vendredi');
    await userEvent.click(await fri('Terminale'));
    await waitFor(async () => expect(await fri('Terminale')).toBeChecked());
    expect(await fri('Seconde')).not.toBeChecked();
  });
});

describe('semainier', () => {
  it('affiche les TP affectés et permet de changer une case', async () => {
    await open('prof', 'semainier');
    const cell = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ }))[0];
    expect(cell).toBeEnabled();
    const options = within(cell).getAllByRole('option').map((o) => o.textContent);
    expect(options).toContain('Prod Ener (1)');
    expect(options).toContain('Période d’observation');
  });
  it('un lecteur voit le semainier sans pouvoir le modifier', async () => {
    await open('lecture', 'semainier');
    const cell = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ }))[0];
    expect(cell).toBeDisabled();
  });
  it('« Mes cours » liste les TP de l’utilisateur', async () => {
    await open('admin', 'semainier');
    await userEvent.click(await screen.findByRole('button', { name: 'Mes cours' }));
    expect(await screen.findByText(/Répartition sur l’année/)).toBeInTheDocument();
    expect(screen.getAllByText('Industrie (1)').length).toBeGreaterThan(0);
  });
  it('la vue semaine montre domaine, enseignant, TP, objectif et compétences', async () => {
    await open('admin', 'semainier');
    await userEvent.click(await screen.findByRole('button', { name: 'Semaine' }));
    expect((await screen.findAllByText('Compétences')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Objectif').length).toBeGreaterThan(0);
  });
});

describe('fiches', () => {
  it('crée une fiche séance, la retrouve et l’ouvre', async () => {
    await open('prof', 'fiches');
    await userEvent.click(await screen.findByRole('button', { name: '+ Fiche séance' }));
    await userEvent.type(screen.getByLabelText(/Titre \*/), 'Inversion du sens de marche');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Fiche enregistrée.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Retour à la liste/ }));
    expect(await screen.findByText('Inversion du sens de marche')).toBeInTheDocument();
  });
});

describe('pannes pédagogiques', () => {
  const sysState = async (name: string) => (await api.select<{ name: string; state: string }>('systems')).find((x) => x.name === name)!.state;

  it('déclare une panne, la suit, la lève puis la supprime', async () => {
    await open('prof', 'pannes');
    await userEvent.selectOptions(await screen.findByLabelText('Système *'), 'Banc API M221');
    await userEvent.type(screen.getByLabelText('Panne constatée *'), 'Variateur en défaut');
    await userEvent.click(screen.getByRole('button', { name: 'Déclarer la panne' }));
    expect(await screen.findByText('Panne déclarée.')).toBeInTheDocument();
    // la panne est datée dès sa déclaration et le système passe en dépannage pédagogique
    const list = await screen.findByRole('list', { name: /Suivi de la panne « Variateur en défaut »/ });
    const card = within(list.closest('article') as HTMLElement);
    expect(within(list).getByText('Panne déclarée')).toBeInTheDocument();
    expect(await sysState('Banc API M221')).toBe('depannage');
    await userEvent.type(screen.getByLabelText('Remarque sur « Variateur en défaut »'), 'Câble de puissance changé');
    await userEvent.click(card.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByText('Câble de puissance changé')).toBeInTheDocument();
    // pas de suppression tant que la panne n'est pas résolue
    expect(card.queryByRole('button', { name: 'Supprimer' })).toBeNull();
    await userEvent.type(screen.getByLabelText('Résolution de « Variateur en défaut »'), 'Variateur remplacé');
    await userEvent.click(card.getByRole('button', { name: 'Lever la panne' }));
    expect(await screen.findByText('Panne levée.')).toBeInTheDocument();
    expect(await sysState('Banc API M221')).toBe('service');
    await waitFor(() => expect(screen.queryByText('Variateur en défaut')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Résolues' }));
    const done = within(await screen.findByRole('article'));
    expect(done.getByText('Panne levée')).toBeInTheDocument();
    expect(done.getByText('Variateur remplacé')).toBeInTheDocument();
    expect(done.getByText(/levée après/)).toBeInTheDocument();
    await userEvent.click(done.getByRole('button', { name: 'Supprimer' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    expect(await screen.findByText('Panne supprimée.')).toBeInTheDocument();
    expect((await api.select<{ title: string }>('faults')).map((x) => x.title)).toEqual(['Entrée I3 ne répond plus']);
    expect(await api.select('fault_events')).toHaveLength(1);
  });

  it('lie la panne à un cours, au TP et à l’enseignant du cours', async () => {
    const day = new Date(); const d = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    await openWith('prof', 'pannes', async () => {
      await api.insert('planning_cells', { day: d, group_code: '2PB1.1', part: 'M', seq: 1, label: 'Câblage coffret' });
    });
    await userEvent.selectOptions(await screen.findByLabelText('Système *'), 'Banc API M221');
    await userEvent.type(screen.getByLabelText('Panne constatée *'), 'Contacteur collé');
    const select = screen.getByLabelText('Cours concerné') as HTMLSelectElement;
    await userEvent.selectOptions(select, Array.from(select.options).find((o) => /2PB1\.1 · Matin · Câblage coffret/.test(o.textContent ?? ''))!);
    await userEvent.click(screen.getByRole('button', { name: 'Déclarer la panne' }));
    expect(await screen.findByText(/Cours : .*2PB1\.1 · Matin/)).toBeInTheDocument();
    const f = (await api.select<{ title: string; course_day: string; course_group: string; course_part: string; course_seq: number }>('faults')).find((x) => x.title === 'Contacteur collé')!;
    expect([f.course_day, f.course_group, f.course_part, f.course_seq]).toEqual([d, '2PB1.1', 'M', 1]);
  });

  it('un lecteur voit les pannes mais ne peut ni en déclarer ni les lever', async () => {
    await open('lecture', 'pannes');
    expect(await screen.findByText('Entrée I3 ne répond plus')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Déclarer la panne' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lever la panne' })).toBeNull();
  });
});

describe('fiches au modèle des documents Word', () => {
  it('saisit une fiche de séquence complète puis la relit avec le même plan', async () => {
    await open('prof', 'fiches');
    await userEvent.click(await screen.findByRole('button', { name: '+ Fiche séquence' }));
    await userEvent.type(screen.getByLabelText(/Titre \*/), 'Thème 2.1 – Ventilation');
    await userEvent.click(screen.getByLabelText('CC42'));
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter une partie' }));
    await userEvent.type(screen.getByLabelText('Partie 1'), 'A');
    await userEvent.type(screen.getByLabelText('Intitulé 1'), 'Préparation');
    await userEvent.type(screen.getByLabelText('Durée 1'), '1 h 10');
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter une partie' }));
    await userEvent.type(screen.getByLabelText('Durée 2'), '55 min');
    expect(screen.getByText('Total : 2 h 05')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Ajouter les compétences cochées \(1\)/ }));
    await userEvent.type(screen.getByLabelText('A 1'), 'Aucun écart');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Fiche enregistrée.')).toBeInTheDocument();
    expect(await screen.findByText('FICHE DE SÉQUENCE')).toBeInTheDocument();
    expect(screen.getByText('Identité de la séquence')).toBeInTheDocument();
    // CC42 coche aussi sa compétence du référentiel C4, affichée à côté
    expect(screen.getByText('Réaliser une installation de manière éco-responsable')).toBeInTheDocument();
    expect(screen.getByText('CC42 / C4')).toBeInTheDocument();
    expect(screen.getByText('Aucun écart')).toBeInTheDocument();
    expect(screen.getByText('2 h 05')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exporter en Word' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exporter en PDF' })).toBeInTheDocument();
  });

  it('saisit une fiche de séance avec un bloc par jour et son total', async () => {
    await open('prof', 'fiches');
    await userEvent.click(await screen.findByRole('button', { name: '+ Fiche séance' }));
    await userEvent.type(screen.getByLabelText(/Titre \*/), 'Câbler et vérifier hors tension');
    await userEvent.type(screen.getByLabelText('Titre du bloc 1'), 'Mercredi – 3 séances de 55 min');
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter une ligne' }));
    await userEvent.type(screen.getByLabelText('activite 1.1'), 'A – Préparation');
    await userEvent.type(screen.getByLabelText('duree 1.1'), '35 min');
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter une ligne' }));
    await userEvent.type(screen.getByLabelText('duree 1.2'), '65 min');
    expect(screen.getByText('Total du bloc : 1 h 40')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter un point' }));
    await userEvent.type(screen.getByLabelText('Point de vigilance 1'), 'Coffret hors tension');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('FICHE DE SÉANCE')).toBeInTheDocument();
    expect(screen.getByText('Mercredi – 3 séances de 55 min')).toBeInTheDocument();
    expect(screen.getByText('A – Préparation')).toBeInTheDocument();
    expect(screen.getByText(/⚠ Coffret hors tension/)).toBeInTheDocument();
  });

  it('une fiche enregistrée avec l’ancien modèle reste lisible et modifiable', async () => {
    await openWith('prof', 'fiches', async () => {
      await api.insert('fiches', { kind: 'seance', title: 'Ancienne séance', level: null, data: { objectifs: 'Mesurer', activites: [{ activite: 'Accueil', professeur: 'Appel', eleve: 'Écoutent', outils: 'Tableau' }] } });
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Ouvrir' }));
    expect(await screen.findByText('Appel')).toBeInTheDocument();
    expect(screen.getByText(/Objectif : Mesurer/)).toBeInTheDocument();
  });
});

describe('documents et séquences', () => {
  it('joint un document à un TP et affiche son aperçu Drive', async () => {
    await open('admin', 'catalogue');
    await userEvent.click(await screen.findByText('Ajouter un TP'));
    await userEvent.type(screen.getByLabelText(/Titre \*/), 'TP avec document');
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter un lien' }));
    await userEvent.type(screen.getByLabelText('Titre du document 1'), 'Sujet.docx');
    await userEvent.type(screen.getByLabelText('Lien du document 1'), 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    const btn = await screen.findByRole('button', { name: '1 document' });
    await userEvent.click(btn);
    await userEvent.click(await screen.findByRole('button', { name: 'Aperçu' }));
    const frame = document.querySelector('iframe') as HTMLIFrameElement;
    expect(frame.src).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/preview');
    expect(frame.getAttribute('sandbox')).toContain('allow-scripts');
    expect(screen.getByText('Word')).toBeInTheDocument();
  });
  it('dépose un PDF et un Excel sur un TP et les prévisualise', async () => {
    (URL as unknown as Record<string, unknown>).createObjectURL = () => 'blob:test';
    (URL as unknown as Record<string, unknown>).revokeObjectURL = () => {};
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Suivi').addRows([['Nom', 'Note'], ['Dupont', 'Valeur-12']]);
    const xlsx = new File([await wb.xlsx.writeBuffer()], 'suivi.xlsx');
    const pdf = new File(['%PDF-1.4'], 'cours.pdf', { type: 'application/pdf' });
    await open('admin', 'catalogue');
    await userEvent.click(await screen.findByText('Ajouter un TP'));
    await userEvent.type(screen.getByLabelText(/Titre \*/), 'TP fichiers');
    await userEvent.upload(screen.getByLabelText('Déposer un fichier'), [pdf, xlsx]);
    expect(await screen.findByLabelText('Titre du document 2')).toHaveValue('suivi.xlsx');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await userEvent.click(await screen.findByRole('button', { name: '2 documents' }));
    const previews = await screen.findAllByRole('button', { name: 'Aperçu' });
    await userEvent.click(previews[0]);
    await waitFor(() => expect((document.querySelector('iframe') as HTMLIFrameElement).src).toBe('blob:test'));
    await userEvent.click(screen.getByRole('button', { name: 'Masquer' }));
    await userEvent.click((await screen.findAllByRole('button', { name: 'Aperçu' }))[1]);
    expect(await screen.findByText('Valeur-12')).toBeInTheDocument();
  });
  it('refuse un fichier au mauvais format', async () => {
    await open('admin', 'catalogue');
    await userEvent.click(await screen.findByText('Ajouter un TP'));
    await userEvent.upload(screen.getByLabelText('Déposer un fichier'), new File(['x'], 'virus.exe'), { applyAccept: false });
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByLabelText('Titre du document 1')).toBeNull();
  });
  it('relie une fiche séance à une fiche séquence avec un document', async () => {
    await open('prof', 'fiches');
    await userEvent.click(await screen.findByRole('button', { name: '+ Fiche séquence' }));
    await userEvent.type(screen.getByLabelText(/Titre \*/), 'Séquence moteur');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await userEvent.click(await screen.findByRole('button', { name: /Retour à la liste/ }));
    await userEvent.click(await screen.findByRole('button', { name: '+ Fiche séance' }));
    await userEvent.type(screen.getByLabelText(/Titre \*/), 'Séance 1 moteur');
    await userEvent.selectOptions(screen.getByLabelText('Fiche séquence liée'), screen.getByRole('option', { name: 'Séquence moteur' }));
    await userEvent.click(screen.getByRole('button', { name: '+ Ajouter un lien' }));
    await userEvent.type(screen.getByLabelText('Titre du document 1'), 'Fiche séance.pdf');
    await userEvent.type(screen.getByLabelText('Lien du document 1'), 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('button', { name: 'Séquence moteur' })).toBeInTheDocument();
    expect(screen.getByText('PDF')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Séquence moteur' }));
    expect(await screen.findByText(/Fiches séance rattachées \(1\)/)).toBeInTheDocument();
    expect(screen.getAllByText('Séance 1 moteur').length).toBeGreaterThan(0);
  });
});

describe('élèves', () => {
  it('fait évoluer une validation au clic', async () => {
    await open('admin', 'eleves');
    const table = await screen.findByRole('table');
    const btn = within(table).getAllByRole('button').find((b) => b.className.includes('mk') && !b.textContent?.trim().match(/NA|ECA|PA|A/));
    expect(btn).toBeDefined();
    await userEvent.click(btn!);
    await waitFor(() => expect(btn!.textContent).toBe('NA'));
  });
});

import { api } from '@/lib/api';
import { fireEvent } from '@testing-library/react';

const openWith = async (as: string, tab: string, prepare?: () => Promise<unknown>) => {
  configureDemo({ as: as as never });
  if (prepare) await prepare();
  window.location.hash = tab;
  render(<App />);
};

describe('nouvelles fonctions', () => {
  it('la recherche trouve un système et ouvre son onglet', async () => {
    await open('admin', 'accueil');
    await userEvent.type(await screen.findByLabelText('Rechercher'), 'zelio');
    const hit = await screen.findByRole('option', { name: /Banc Zelio/ });
    await userEvent.click(hit);
    await waitFor(() => expect(window.location.hash).toBe('#admin'));
    expect(await screen.findByRole('heading', { name: 'Systèmes pédagogiques' })).toBeInTheDocument();
  });

  it('signale une panne : intervention créée, système en panne système, alerte affichée', async () => {
    await open('prof', 'accueil');
    await userEvent.click(await screen.findByRole('button', { name: 'Signaler une panne' }));
    const dlg = within(await screen.findByRole('dialog', { name: 'Signaler une panne' }));
    await userEvent.selectOptions(dlg.getByLabelText('Système *'), 'Banc API M221');
    await userEvent.type(dlg.getByLabelText('Ce qui ne marche pas *'), 'Port Ethernet cassé');
    await userEvent.click(dlg.getByRole('button', { name: 'Signaler' }));
    expect(await screen.findByText('Panne signalée.')).toBeInTheDocument();
    const sys = (await api.select<{ name: string; state: string }>('systems')).find((s) => s.name === 'Banc API M221')!;
    expect(sys.state).toBe('hs');
    expect((await api.select<{ title: string }>('maintenance')).some((m) => m.title === 'Port Ethernet cassé')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /^Alertes/ }));
    expect(await screen.findByText(/en panne/)).toBeInTheDocument();
  });

  it('un changement du semainier peut être annulé', async () => {
    await open('prof', 'semainier');
    const cell = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ }))[0] as HTMLSelectElement;
    const before = cell.value;
    await userEvent.selectOptions(cell, 'Évaluation');
    await userEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect((screen.getAllByRole('combobox', { name: /^2PB1\.1,/ })[0] as HTMLSelectElement).value).toBe(before));
  });

  it('une salle choisie dans le planning peut être proposée comme salle conseillée du TP', async () => {
    await open('prof', 'semainier');
    const cell = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ }))[0] as HTMLSelectElement;
    const tpOpt = Array.from(cell.options).find((o) => o.value.startsWith('tp:'))!;
    await userEvent.selectOptions(cell, tpOpt.value);
    const room = (await screen.findAllByRole('combobox', { name: /^Salle, 2PB1\.1,/ }))[0] as HTMLSelectElement;
    await userEvent.selectOptions(room, room.options[1].value);
    await userEvent.click(await screen.findByRole('button', { name: /comme salle conseillée du TP/ }));
    const tpId = tpOpt.value.slice(3);
    await waitFor(async () => expect((await api.select<{ id: string; room_id: string | null }>('tps')).find((t) => t.id === tpId)?.room_id).toBe(room.options[1].value));
    await waitFor(() => expect(screen.queryByRole('button', { name: /comme salle conseillée du TP/ })).toBeNull());
  });

  it('copie une semaine vers la suivante', async () => {
    await open('prof', 'semainier');
    await userEvent.click(await screen.findByText('Copier une semaine vers une autre'));
    await userEvent.click(await screen.findByRole('button', { name: /^Copier \(Seconde\)/ }));
    expect(await screen.findByText(/cases? copiées?/)).toBeInTheDocument();
  });

  it('crée automatiquement l’intervention d’un contrôle préventif échu', async () => {
    await openWith('admin', 'maintenance', async () => {
      const [sys] = await api.select<{ id: string }>('systems');
      await api.insert('maintenance_plans', { system_id: sys.id, title: 'Contrôle isolement', every_days: 90, next_due: '2020-01-01', checklist: ['Mesure', 'Visuel'] });
    });
    expect(await screen.findByText('Contrôle isolement')).toBeInTheDocument();
    const m = (await api.select<{ title: string; kind: string; description: string }>('maintenance')).find((x) => x.title === 'Contrôle isolement')!;
    expect(m.kind).toBe('prev');
    expect(m.description).toContain('- Mesure');
    expect((await api.select<{ next_due: string }>('maintenance_plans'))[0].next_due > '2025-01-01').toBe(true);
  });

  it('PFMP : ajoute une période pour un élève', async () => {
    await open('prof', 'pfmp');
    await userEvent.click(await screen.findByText('Ajouter une période de PFMP'));
    const sel = (await screen.findByLabelText('Élève *')) as HTMLSelectElement;
    await userEvent.selectOptions(sel, sel.options[1].value);
    await userEvent.type(screen.getByLabelText('Début *'), '2026-12-01');
    await userEvent.type(screen.getByLabelText('Fin *'), '2026-12-19');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByText('Période ajoutée.')).toBeInTheDocument();
    expect((await screen.findAllByText(/Prévue|En cours|Terminée/)).length).toBeGreaterThan(0);
  });

  it('l’historique liste les modifications et permet de les annuler', async () => {
    await openWith('admin', 'admin', async () => { await api.insert('systems', { name: 'Système éphémère' }); });
    await adminTo('Historique');
    expect(await screen.findByText('Système éphémère')).toBeInTheDocument();
    const btn = screen.getAllByRole('button', { name: 'Annuler' })[0];
    await userEvent.click(btn);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    await waitFor(async () => expect((await api.select<{ name: string }>('systems')).some((s) => s.name === 'Système éphémère')).toBe(false));
  });

  it('les systèmes ne sont plus dans la barre d’onglets mais dans Administration', async () => {
    await open('admin', 'accueil');
    const nav = within(await screen.findByRole('navigation', { name: 'Sections' }));
    expect(nav.queryByRole('button', { name: 'Systèmes' })).toBeNull();
    await userEvent.click(nav.getByRole('button', { name: 'Administration' }));
    await adminTo('Systèmes');
    expect(await screen.findByRole('heading', { name: 'Systèmes pédagogiques' })).toBeInTheDocument();
  });

  it('un enseignant ne voit pas l’historique', async () => {
    await open('prof', 'admin');
    expect(screen.queryByRole('button', { name: 'Historique' })).toBeNull();
  });

  it('le budget s’affiche dans les achats avec l’alerte de dépassement', async () => {
    await openWith('admin', 'achats', async () => { await api.upsert('settings', [{ key: 'budget_mat', value: '100' }], 'key'); });
    expect(await screen.findByText('Budget de l’année')).toBeInTheDocument();
    expect(await screen.findByText(/en attente de validation/)).toBeInTheDocument();
  });

  it('suivi par compétence', async () => {
    await open('prof', 'eleves');
    await userEvent.click(await screen.findByRole('button', { name: 'Par compétence' }));
    expect(await screen.findByText('Élèves au moins PA')).toBeInTheDocument();
  });

  it('propose des TP tournants selon l’effectif, les postes et les binômes', async () => {
    await open('prof', 'planning');
    await userEvent.click(await screen.findByRole('button', { name: 'Rotations des groupes' }));
    await userEvent.selectOptions(await screen.findByLabelText('Groupe'), '2PB1.1');
    await userEvent.click(await screen.findByLabelText(/P1 ·/));
    await userEvent.click(screen.getByLabelText(/P2 ·/));
    const postes = await screen.findByLabelText(/^Postes, P1/);
    await userEvent.clear(postes);
    await userEvent.type(postes, '6');
    await userEvent.selectOptions(screen.getByLabelText(/^Équipes, P1/), '2');
    expect(await screen.findByText('Groupe 1')).toBeInTheDocument();
    expect(screen.getByText('Groupe 2')).toBeInTheDocument();
    expect(screen.getAllByText(/Séance/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: 'Exporter en Excel' })).toBeInTheDocument();
  });

  it('dépose une image pour un système', async () => {
    await open('admin', 'systemes');
    await userEvent.click(await screen.findByText('Ajouter un système'));
    await userEvent.upload(await screen.findByLabelText('Déposer une image : Image du système'), new File(['x'], 'banc.png', { type: 'image/png' }));
    await waitFor(() => expect((screen.getByLabelText('Image du système') as HTMLInputElement).value).toContain('demo.local/images'));
  });

  it('refuse une image trop lourde ou d’un mauvais format', async () => {
    await open('admin', 'systemes');
    await userEvent.click(await screen.findByText('Ajouter un système'));
    const input = await screen.findByLabelText('Déposer une image : Image du système');
    fireEvent.change(input, { target: { files: [new File(['x'], 'doc.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText(/n’est pas une image/)).toBeInTheDocument();
    expect((screen.getByLabelText('Image du système') as HTMLInputElement).value).toBe('');
  });

  it('la banque liste les ressources marquées réutilisables', async () => {
    await openWith('prof', 'banque', async () => {
      const tp = (await api.select<{ id: string }>('tps'))[0];
      await api.update('tps', { id: tp.id }, { reusable: true });
    });
    expect(await screen.findByText('Réutilisable')).toBeInTheDocument();
  });

  it('duplique un TP', async () => {
    await open('prof', 'catalogue');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Dupliquer' }))[0]);
    expect(await screen.findByText('TP dupliqué.')).toBeInTheDocument();
    expect((await api.select<{ code: string }>('tps')).some((t) => /\(copie\)/.test(t.code ?? ''))).toBe(true);
  });

  it('le bilan de l’année est accessible aux gestionnaires', async () => {
    await open('admin', 'admin');
    await adminTo('Bilan');
    expect(await screen.findByText('cases de TP au semainier')).toBeInTheDocument();
  });

  it('les réglages des jours du semainier restent mémorisés', async () => {
    await open('admin', 'semainier');
    await userEvent.click(await screen.findByRole('button', { name: 'Terminale' }));
    expect(window.localStorage.getItem('parc:sem-level')).toBe('Terminale');
  });
});

describe('interface', () => {
  it('regroupe les pages par rubrique avec fil d’Ariane', async () => {
    await open('admin', 'accueil');
    const nav = within(await screen.findByRole('navigation', { name: 'Sections' }));
    expect(nav.getAllByRole('button').map((b) => b.textContent)).toEqual(['Accueil', 'Planifier', 'Pédagogie', 'Atelier', 'Aide', 'Administration']);
    await userEvent.click(nav.getByRole('button', { name: 'Atelier' }));
    const sub = within(await screen.findByRole('navigation', { name: 'Pages de la rubrique' }));
    await userEvent.click(sub.getByRole('button', { name: 'Achats' }));
    const crumbs = screen.getByLabelText('Fil d’Ariane');
    expect(crumbs).toHaveTextContent('Atelier');
    expect(crumbs).toHaveTextContent('Achats');
    await userEvent.click(nav.getByRole('button', { name: 'Atelier' }));
    expect(window.location.hash).toBe('#achats');
  });

  it('la page Aide change le thème et la taille du texte', async () => {
    await open('prof', 'aide');
    await userEvent.selectOptions(await screen.findByLabelText('Thème'), 'dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    await userEvent.selectOptions(screen.getByLabelText('Taille du texte'), 'large');
    expect(document.documentElement.getAttribute('data-size')).toBe('large');
    await userEvent.selectOptions(screen.getByLabelText('Thème'), 'auto');
    await userEvent.selectOptions(screen.getByLabelText('Taille du texte'), 'normal');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(screen.getByText('Questions fréquentes')).toBeInTheDocument();
  });

  it('les formulaires s’ouvrent dans un panneau latéral fermé par Échap', async () => {
    await open('admin', 'admin');
    await adminTo('Systèmes');
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter un système' }));
    expect(await screen.findByRole('dialog', { name: 'Ajouter un système' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('la suppression demande une confirmation qui détaille les conséquences', async () => {
    await open('admin', 'admin');
    await adminTo('Systèmes');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Supprimer' }))[0]);
    const dlg = await screen.findByRole('alertdialog');
    expect(dlg).toHaveTextContent(/Supprimer «/);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect((await api.select('systems')).length).toBeGreaterThan(0);
  });

  it('modifie le nombre de postes directement dans la liste et affiche l’enregistrement', async () => {
    await open('admin', 'admin');
    await adminTo('Systèmes');
    const input = (await screen.findAllByLabelText(/^Postes de /))[0] as HTMLInputElement;
    const name = input.getAttribute('aria-label')!.replace('Postes de ', '');
    await userEvent.clear(input);
    await userEvent.type(input, '7{Enter}');
    await waitFor(async () => expect((await api.select<{ name: string; qty: number }>('systems')).find((s) => s.name === name)!.qty).toBe(7));
    expect(await screen.findByText('✓ Enregistré')).toBeInTheDocument();
  });

  it('importe des systèmes collés depuis Excel', async () => {
    await open('admin', 'admin');
    await adminTo('Systèmes');
    await userEvent.click(await screen.findByText('Coller une liste depuis Excel'));
    const area = await screen.findByLabelText('Lignes à importer');
    await userEvent.click(area);
    await userEvent.paste('Nom\tRéférence\tPostes\nBanc collé\tZ9\t3\nAutre banc\t\t2');
    await userEvent.click(await screen.findByRole('button', { name: /^Importer 2 lignes/ }));
    await waitFor(async () => expect((await api.select<{ name: string; qty: number }>('systems')).filter((s) => ['Banc collé', 'Autre banc'].includes(s.name))).toHaveLength(2));
  });

  it('importe des TP collés depuis Excel et signale les valeurs inconnues', async () => {
    await open('prof', 'catalogue');
    await userEvent.click(await screen.findByText('Coller une liste de TP depuis Excel'));
    const area = await screen.findByLabelText('Lignes à importer');
    await userEvent.click(area);
    await userEvent.paste('Code\tTitre\tNiveau\tDomaine\tDurée (h)\tEnseignant\tSéquence\tObjectif\tCompétences\tSystèmes\nXT1\tTP importé un\t1ère\tTertiaire\t4\tMarc M.\tSéq A\tObjectif\tC1-C3 - C99\tSystème inexistant\nXT2\tTP importé deux\t\t\t\t\t\t\t\t\n\tSans niveau valide\tCM2\t\t\t\t\t\t\t');
    expect(await screen.findByText(/compétence « C99 » inconnue/)).toBeInTheDocument();
    expect(screen.getByText(/niveau « CM2 » inconnu/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /^Importer 3 lignes/ }));
    await waitFor(async () => {
      const t = (await api.select<{ code: string; level: string; domain: string; competences: string[]; teacher_id: string | null }>('tps')).filter((x) => x.code?.startsWith('XT'));
      expect(t).toHaveLength(2);
      const one = t.find((x) => x.code === 'XT1')!;
      expect([one.level, one.domain, one.competences.join(','), !!one.teacher_id]).toEqual(['Première', 'ter', 'C1,C3', true]);
    });
  });

  it('ajoute un domaine dans Administration et le propose dans le catalogue', async () => {
    await open('admin', 'admin');
    await adminTo('Domaines');
    await userEvent.type(await screen.findByLabelText('Nom du domaine *'), 'Froid et clim');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter le domaine' }));
    expect(await screen.findByText('Domaine ajouté.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('cell', { name: 'Froid et clim' })).toHaveLength(2));
    await userEvent.type(screen.getByLabelText('Nom du domaine *'), 'Industriel');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter le domaine' }));
    expect(await screen.findByText('Ce domaine existe déjà.')).toBeInTheDocument();
    window.location.hash = 'catalogue';
    await userEvent.click(await screen.findByText('Ajouter un TP'));
    expect(await screen.findByRole('option', { name: 'Froid et clim' })).toBeInTheDocument();
  });

  it('importe les vacances de la zone A puis prépare la nouvelle année', async () => {
    const y = new Date().getMonth() >= 7 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const rec = (description: string, s: string, e: string) => ({ description, start_date: s, end_date: e, population: '-', zones: 'Zone A' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ results: [rec('Vacances de Noël', `${y}-12-19`, `${y + 1}-01-04`)] }) })));
    await open('admin', 'admin');
    await adminTo('Calendrier');
    await userEvent.click((await screen.findAllByRole('button', { name: new RegExp(`Importer les vacances ${y}-${y + 1}`) }))[0]);
    expect(await screen.findByText(/Vacances de la zone A trouvées/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Ajouter ces 1 périodes/ }));
    expect(await screen.findByText('1 période de vacances ajoutée.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Prévisualiser et préremplir' }));
    const dlg = await screen.findByRole('dialog', { name: 'Préparer la nouvelle année' });
    expect(dlg).toHaveTextContent(/case/);
    expect(dlg).toHaveTextContent(/aucune vacance n’est enregistrée pour la nouvelle année/);
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    vi.unstubAllGlobals();
  });

  it('propose de restaurer le brouillon d’une fiche', async () => {
    window.localStorage.setItem('parc:draft:fiche:new-seance', JSON.stringify({ title: 'Brouillon séance', level: '', d: { activites: [] }, sequenceId: '' }));
    await open('prof', 'fiches');
    await userEvent.click(await screen.findByRole('button', { name: '+ Fiche séance' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Restaurer le brouillon' }));
    expect(await screen.findByDisplayValue('Brouillon séance')).toBeInTheDocument();
  });

  it('l’accueil d’un gestionnaire liste ce qui est à traiter', async () => {
    await open('admin', 'accueil');
    expect(await screen.findByRole('region', { name: 'À traiter' })).toBeInTheDocument();
  });
});

describe('fonctions élèves désactivées', () => {
  it('grise Suivi des élèves et PFMP avec une info-bulle, et bloque les pages', async () => {
    await open('admin', 'eleves', false);
    const btn = await screen.findByRole('button', { name: 'PFMP' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('title', 'Désactivé en attente validation RGPD');
    expect(screen.getByRole('button', { name: 'Suivi des élèves' })).toHaveAttribute('title', 'Désactivé en attente validation RGPD');
    expect(await screen.findByRole('heading', { name: 'Fonction désactivée' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    await userEvent.click(btn);
    expect(window.location.hash).toBe('#eleves');
  });
  it('désactive aussi la section Élèves de l’administration, réactivable dans Confidentialité', async () => {
    await open('admin', 'admin', false);
    await userEvent.click(await screen.findByRole('button', { name: 'Élèves et groupes' }));
    const sec = await screen.findByRole('button', { name: 'Élèves' });
    expect(sec).toHaveAttribute('title', 'Désactivé en attente validation RGPD');
    await userEvent.click(sec);
    expect(sec).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByLabelText('Prénom de l’élève à ajouter dans 2PB1.1')).toBeNull();
    await adminTo('Confidentialité');
    await userEvent.click(await screen.findByLabelText(/Activer le suivi des élèves/));
    await userEvent.click(await screen.findByRole('button', { name: 'Élèves et groupes' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Élèves' })).not.toHaveAttribute('aria-disabled'));
  });
});

describe('boîte à idées', () => {
  it('un enseignant propose et soutient une idée, un gestionnaire répond', async () => {
    await open('prof', 'idees');
    await userEvent.type(await screen.findByLabelText(/Votre idée en une phrase/), 'Exporter le semainier en PDF');
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer l’idée' }));
    expect(await screen.findByText('Exporter le semainier en PDF')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Soutenir/ }));
    expect(await screen.findByRole('button', { name: /Je soutiens · 1/ })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Statut de l’idée/)).toBeNull();
  });
  it('un gestionnaire change le statut et répond', async () => {
    await open('admin', 'idees');
    await userEvent.type(await screen.findByLabelText(/Votre idée en une phrase/), 'Mode sombre automatique');
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer l’idée' }));
    await userEvent.selectOptions(await screen.findByLabelText(/Statut de l’idée « Mode sombre automatique »/), 'retenue');
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Statut de l’idée « Mode sombre automatique »/ })).toHaveValue('retenue'));
    await userEvent.type(screen.getByLabelText(/Réponse à « Mode sombre automatique »/), 'Prévu en décembre');
    await userEvent.tab();
    expect(await screen.findByText(/Prévu en décembre/)).toBeInTheDocument();
  });
});

describe('demi-journées, salle et carrousel', () => {
  it('permet de choisir la salle d’une case du semainier', async () => {
    await open('prof', 'semainier');
    const room = (await screen.findAllByRole('combobox', { name: /^Salle, 2PB1\.1,/ }))[0];
    await userEvent.selectOptions(room, 'A101');
    await waitFor(() => expect((screen.getAllByRole('combobox', { name: /^Salle, 2PB1\.1,/ })[0] as HTMLSelectElement).selectedOptions[0].textContent).toBe('A101'));
    // le TP n'a pas de salle conseillée : le choix est proposé à l'affectation
    await userEvent.click(await screen.findByRole('button', { name: 'Affecter au TP' }));
    expect(await screen.findByText(/Salle conseillée du TP : A101/)).toBeInTheDocument();
  });
  it('génère le carrousel d’une demi-journée et remplit le semainier', async () => {
    await open('admin', 'edt');
    await userEvent.click(await screen.findByText(/Générer une demi-journée/));
    await userEvent.type(screen.getByLabelText(/Intitulé \*/), 'REM');
    await userEvent.selectOptions(screen.getByLabelText('Salle de l’activité 1'), 'B201');
    await userEvent.selectOptions(screen.getByLabelText('Salle de l’activité 2'), 'B202');
    await userEvent.selectOptions(screen.getByLabelText('Salle de l’activité 3'), 'A103');
    const preview = await screen.findByRole('table', { name: /Aperçu de la rotation/ });
    expect(within(preview).getAllByText(/^TP · B201/).length).toBeGreaterThan(0);
    expect(within(preview).getByText('13:10')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Générer \d+ créneaux?/ }));
    expect(await screen.findByText(/créneaux? créés?, \d+ cases? du semainier/)).toBeInTheDocument();
  });
  it('propose matin et après-midi pour chaque jour dans le calendrier', async () => {
    await open('admin', 'admin');
    await adminTo('Calendrier');
    const sel = (await screen.findAllByLabelText(/^Partie de la journée, lundi Seconde/i))[0];
    await userEvent.selectOptions(sel, 'MA');
    expect(await screen.findByText('Enregistré.')).toBeInTheDocument();
  });
});

describe('couleurs des domaines', () => {
  it('un gestionnaire change la couleur d’un domaine prédéfini et peut la rétablir', async () => {
    await open('admin', 'admin');
    await adminTo('Domaines');
    const input = (await screen.findByLabelText('Couleur de Industriel')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '#ff8800' } });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(await screen.findByText('Couleur modifiée.')).toBeInTheDocument();
    await waitFor(() => expect(document.getElementById('domain-colors')?.textContent).toContain('.dom-ind{--cbg:#ff8800;'));
    await userEvent.click(await screen.findByRole('button', { name: 'Couleur d’origine' }));
    await waitFor(() => expect(document.getElementById('domain-colors')?.textContent).not.toContain('#ff8800'));
  });
  it('colore toute la case du cours dans le semainier', async () => {
    await open('prof', 'semainier');
    const cell = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ })).find((c) => (c as HTMLSelectElement).value.startsWith('tp:'))!;
    expect(cell.closest('.course')?.className).toMatch(/cc dom-/);
  });
});

describe('en-tête d’impression', () => {
  it('affiche le logo du lycée à la place du titre du site', async () => {
    await openWith('admin', '', async () => {
      await api.upsert('settings', [{ key: 'school_logo_url', value: 'https://example.com/logo-lycee.png' }], 'key');
    });
    await screen.findByText('Tableau de bord');
    await waitFor(() => expect(document.querySelector('.print-head img')).not.toBeNull());
    expect(document.querySelector('.print-head b')).toBeNull();
    expect(document.querySelector('.print-head')?.textContent).toMatch(/Imprimé le/);
  });
  it('garde le titre du site tant qu’aucun logo n’est renseigné', async () => {
    await open('admin', '');
    await screen.findByText('Tableau de bord');
    expect(document.querySelector('.print-head b')?.textContent).toBe('Parc MELEC');
  });
});

describe('planning du mardi', () => {
  it('la première séance décide et les suivantes tournent entre les groupes', async () => {
    await openWith('admin', 'semainier', async () => { for (const t of ['timetable_slots', 'sessions'] as const) await api.remove(t, { group_code: ['1PB1.1', '1PB1.2', '1PB2'] }); }); // libère créneaux et séances de la démo
    await userEvent.click(await screen.findByRole('button', { name: 'Première' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mardi' }));
    const cell = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;
    const names = (await screen.findByLabelText(/Enseignant, 1PB1.1, 07:45/) as HTMLSelectElement).options;
    const free = [...names].filter((o) => o.value).at(-1)!; // un enseignant sans cours le lundi dans les données de démonstration
    await userEvent.selectOptions(cell('Enseignant, 1PB1.1, 07:45'), free.value);
    await waitFor(() => expect(screen.getByText('Première séance enregistrée, rotation appliquée aux suivantes.')).toBeInTheDocument());
    const table = await screen.findByRole('table', { name: /Planning du mardi/ });
    // le groupe suivant reprend la séance à l'heure suivante, puis le dernier à la troisième
    await waitFor(() => {
      const rows = [...table.querySelectorAll('tbody tr')];
      expect(rows[1].querySelectorAll('td')[1].textContent).toContain(free.textContent);
      expect(rows[2].querySelectorAll('td')[2].textContent).toContain(free.textContent);
    });
  });
  it('en mode à construire, chaque séance se règle séparément', async () => {
    await open('admin', 'semainier');
    await userEvent.click(await screen.findByRole('button', { name: 'Première' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mardi' }));
    await userEvent.click(screen.getByRole('button', { name: 'À construire' }));
    expect(await screen.findByLabelText('Salle, 1PB1.1, 09:50')).toBeEnabled();
    await userEvent.selectOptions(screen.getByLabelText('Activité, 1PB1.1, 09:50'), 'À construire');
    expect(await screen.findByText('Séance enregistrée.')).toBeInTheDocument();
  });
  it('un lecteur voit le planning sans pouvoir le modifier', async () => {
    await open('lecture', 'semainier');
    await userEvent.click(await screen.findByRole('button', { name: 'Première' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mardi' }));
    expect(await screen.findByRole('table', { name: /Planning du mardi/ })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Enseignant, 1PB1.1/)).toBeNull();
  });
});

describe('planning du mardi : proposition et impression', () => {
  it('propose un carrousel d’après le semainier de l’année et permet de l’imprimer', async () => {
    const { mondayOf, iso } = await import('@/lib/dates');
    const { addDays } = await import('@/lib/dates');
    const monday = iso(addDays(mondayOf(new Date()), 1));
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    await openWith('admin', 'semainier', async () => {
      const [t1, t2] = (await api.select<{ id: string }>('tps')).filter((t: any) => t.objective && t.competences?.length).slice(0, 2);
      await api.upsert('planning_cells', [
        { day: monday, group_code: '1PB1.1', part: 'M', tp_id: t1.id, label: null },
        { day: monday, group_code: '1PB1.2', part: 'M', tp_id: t2.id, label: null },
        { day: monday, group_code: '1PB2', part: 'M', tp_id: null, label: 'REM' },
      ], 'day,group_code,part');
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Première' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mardi' }));
    expect(await screen.findByText(/Proposition d’après le semainier de l’année/)).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: /Planning du mardi/ });
    const rows = [...table.querySelectorAll('tbody tr')];
    expect((screen.getByLabelText('Activité, 1PB2, 07:45') as HTMLSelectElement).value).toBe('lab:REM');
    expect(rows[1].querySelectorAll('td')[0].textContent).toContain('REM'); // la séance suivante a tourné
    // chaque case détaille domaine, enseignant, TP, objectif et compétences comme la vue Semaine
    const text = table.textContent ?? '';
    for (const word of ['Domaine', 'Enseignant', 'Objectif', 'Compétences']) expect(text).toContain(word);
    await userEvent.click(screen.getByRole('button', { name: 'Imprimer le planning du mardi' }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });
});

describe('catalogue des TP : recherche et tri', () => {
  it('filtre par recherche, par niveau et peut être réinitialisé', async () => {
    await open('prof', 'catalogue');
    const body = async () => (await screen.findAllByRole('row')).length - 1;
    const total = await body();
    expect(total).toBeGreaterThan(2);
    await userEvent.type(screen.getByLabelText('Rechercher un TP'), 'zzzintrouvable');
    expect(await screen.findByText('Aucun TP ne correspond à cette recherche.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' }));
    expect(await body()).toBe(total);
    await userEvent.click(within(screen.getByRole('group', { name: 'Niveau' })).getByRole('button', { name: 'Terminale' }));
    await waitFor(() => expect(Math.max(0, screen.queryAllByRole('row').length - 1)).toBeLessThan(total));
  });
  it('trie en cliquant sur un en-tête', async () => {
    await open('prof', 'catalogue');
    const durHeader = await screen.findByRole('columnheader', { name: /Durée/ });
    expect(durHeader).toHaveAttribute('aria-sort', 'none');
    await userEvent.click(within(durHeader).getByRole('button'));
    expect(screen.getByRole('columnheader', { name: /Durée/ })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(within(screen.getByRole('columnheader', { name: /Durée/ })).getByRole('button'));
    expect(screen.getByRole('columnheader', { name: /Durée/ })).toHaveAttribute('aria-sort', 'descending');
  });
});

describe('occupation des salles et semainier', () => {
  it('la salle renseignée dans le semainier apparaît comme occupée et n’est plus proposée', async () => {
    const { mondayOf, iso, addDays } = await import('@/lib/dates');
    const monday = iso(addDays(mondayOf(new Date()), 7)); // lundi prochain : pas d'autre séance dans les données de démonstration
    await openWith('admin', 'occupation', async () => {
      const rooms = await api.select<{ id: string; name: string }>('rooms');
      const room = rooms.find((r) => r.name === 'B202')!;
      await api.upsert('planning_cells', [{ day: monday, group_code: 'TPB1.1', part: 'M', label: 'REM', room_id: room.id }], 'day,group_code,part');
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Suivante →' }));
    const row = (await screen.findByRole('button', { name: 'B202' })).closest('tr')!;
    await waitFor(() => expect(within(row).getAllByRole('cell')[1].textContent).toBe('3 h')); // 8h40 à 11h40
  });
});

describe('horaires de TP et plusieurs cours', () => {
  it('un gestionnaire règle les horaires par jour retenu dans le calendrier', async () => {
    await open('admin', 'admin');
    await adminTo('Horaires de TP');
    const table = await screen.findByRole('table', { name: 'Horaires par jour' });
    expect(within(table).getByText('lundi', { exact: false })).toBeInTheDocument();
    const debut = screen.getByLabelText('lundi matin, début') as HTMLInputElement;
    expect(debut.value).toBe('08:40');
    fireEvent.change(debut, { target: { value: '09:00' } });
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
    expect(await screen.findByText('Horaires enregistrés.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('lundi matin, fin'), { target: { value: '08:00' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/la fin doit être après le début/);
    expect(screen.getByRole('button', { name: 'Enregistrer les horaires' })).toBeDisabled();
  });
  it('permet d’ajouter un deuxième cours dans une demi-journée du semainier', async () => {
    await open('prof', 'semainier');
    const first = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ })).find((c) => (c as HTMLSelectElement).value.startsWith('tp:'))!;
    const where = first.getAttribute('aria-label')!;
    await userEvent.click(screen.getAllByRole('button', { name: /^Ajouter un cours, 2PB1\.1/ })[0]);
    const second = await screen.findAllByRole('combobox', { name: /, cours 2$/ });
    expect(second.length).toBeGreaterThan(0);
    await userEvent.selectOptions(second[0], 'Évaluation');
    expect(await screen.findByText('Case modifiée.')).toBeInTheDocument();
    expect(where).toMatch(/^2PB1\.1,/);
  });
});

describe('import de planning', () => {
  it('propose de créer le TP inconnu puis écrit la case avec deux enseignants', async () => {
    await open('admin', 'semainier');
    const csv = 'Date;Groupe;Partie;TP;Enseignant;Salle\n2026-11-03;TPB1.1;Matin;ZZ9 Nouveau;Sophie S. / Zoe Inconnue;Salle Z\n';
    const file = new File([csv], 'planning.csv', { type: 'text/csv' });
    const input = await screen.findByLabelText('Fichier de planning');
    await userEvent.upload(input, file);
    await userEvent.click(await screen.findByRole('button', { name: /Continuer/ }));
    expect(await screen.findByRole('dialog', { name: 'Éléments inconnus' })).toBeInTheDocument();
    expect(screen.getByLabelText('Action pour ZZ9 Nouveau')).toHaveValue('create');
    expect(screen.getByLabelText('Enseignant Zoe Inconnue')).toHaveValue('label');
    await userEvent.click(screen.getByRole('button', { name: 'Importer' }));
    expect(await screen.findByText('Planning importé.')).toBeInTheDocument();
  });
});

describe('salles multiples et séquences de Première', () => {
  it('propose les séquences en Première, pas en Seconde, et des salles supplémentaires', async () => {
    const { api } = await import('@/lib/api');
    configureDemo({ as: 'admin' as never, studentsOn: true });
    await api.insert('fiches', { kind: 'sequence', title: 'Séquence moteur asynchrone', level: 'Première', data: {} });
    window.location.hash = 'semainier';
    render(<App />);
    const second = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ }))[0];
    expect(within(second).queryByRole('option', { name: 'Séquence moteur asynchrone' })).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Première' }));
    const first = (await screen.findAllByRole('combobox', { name: /^1PB1\.1,/ }))[0];
    expect(within(first).getByRole('option', { name: 'Séquence moteur asynchrone' })).toBeInTheDocument();
  });
});

describe('sous-TP', () => {
  it('le semainier ne propose que le principal ; la rotation coche le principal et ses sous-TP', async () => {
    const { api } = await import('@/lib/api');
    configureDemo({ as: 'admin' as never, studentsOn: true });
    const [main] = await api.insert<{ id: string }>('tps', { code: 'ZMAIN', title: 'Principal Z', level: 'Seconde' });
    await api.insert('tps', { code: 'ZSUB1', title: 'Sous Z1', level: 'Seconde', parent_id: main.id });
    await api.insert('tps', { code: 'ZSUB2', title: 'Sous Z2', level: 'Seconde', parent_id: main.id });
    window.location.hash = 'semainier';
    const { unmount } = render(<App />);
    const cell = (await screen.findAllByRole('combobox', { name: /^2PB1\.1,/ }))[0];
    const names = within(cell).getAllByRole('option').map((o) => o.textContent);
    expect(names).toContain('ZMAIN');
    expect(names).not.toContain('ZSUB1');
    unmount();
    window.location.hash = 'planning';
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Rotations des groupes' }));
    await userEvent.selectOptions(await screen.findByLabelText('Groupe'), '2PB1.1');
    await userEvent.click(await screen.findByLabelText(/^ZMAIN/));
    expect(screen.getByLabelText(/^↳ ZSUB1/)).toBeChecked();
    expect(screen.getByLabelText(/^↳ ZSUB2/)).toBeChecked();
    expect(await screen.findByLabelText(/^Postes, ZSUB1/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Postes, ZMAIN/)).toBeNull();
  });
});

describe('effectifs', () => {
  it('l’administrateur ajoute un départ daté et l’effectif à la date baisse', async () => {
    await open('admin', 'admin');
    await adminTo('Effectifs');
    expect(await screen.findByLabelText('Effectif initial 2PB1.1')).toHaveValue(24);
    const form = screen.getByRole('form', { name: 'Ajouter un mouvement' });
    await userEvent.type(within(form).getByLabelText('Note (facultatif)'), 'Réorientation');
    await userEvent.click(within(form).getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByText('Mouvement enregistré.')).toBeInTheDocument();
    expect(await screen.findByText('Réorientation')).toBeInTheDocument();
  });
});

describe('base de données', () => {
  it('indique que tout est à jour et permet de copier le SQL', async () => {
    await open('admin', 'admin');
    await adminTo('Base de données');
    expect(await screen.findByText(/Toutes les migrations vérifiables sont appliquées/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copier le SQL de la migration 0015/ })).toBeInTheDocument();
  });
});

describe('fiche système (QR code)', () => {
  it('ouvre la fiche du système depuis son adresse et permet de signaler une panne', async () => {
    const { api } = await import('@/lib/api');
    configureDemo({ as: 'prof' as never, studentsOn: true });
    const [sys] = await api.select<{ id: string; name: string }>('systems');
    window.location.hash = `systeme/${sys.id}/2`;
    render(<App />);
    expect(await screen.findByRole('heading', { name: new RegExp(`${sys.name} · Poste 2`) })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: /Signaler une panne/ })[0]);
    expect(await screen.findByRole('dialog', { name: 'Signaler une panne' })).toBeInTheDocument();
  });
});

describe('menu de l’administration', () => {
  it('garde Comptes isolé, regroupe le reste en listes déroulantes fermées par Échap', async () => {
    await open('admin', 'admin');
    const bar = await waitFor(() => { const el = document.querySelector('.menubar') as HTMLElement; expect(el).not.toBeNull(); return el; });
    const ui = within(bar);
    expect(ui.getByRole('button', { name: /^Comptes/ })).not.toHaveAttribute('aria-haspopup');
    expect(ui.queryByRole('button', { name: 'Salles' })).toBeNull();
    await userEvent.click(ui.getByRole('button', { name: 'Matériel' }));
    expect(ui.getByRole('button', { name: 'Salles' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(ui.queryByRole('button', { name: 'Salles' })).toBeNull();
    await userEvent.click(ui.getByRole('button', { name: 'Matériel' }));
    await userEvent.click(ui.getByRole('button', { name: 'Outils' }));
    expect(ui.getByRole('button', { name: /Matériel/ })).toHaveTextContent('Outils');
  });
});

describe('lien de connexion', () => {
  it('l’administrateur envoie un lien de connexion à un enseignant', async () => {
    const { sentLinks } = await import('@/lib/api.fake');
    sentLinks.length = 0;
    await open('admin', 'admin');
    const btn = await screen.findByRole('button', { name: /Envoyer un lien de connexion à marc/i });
    await userEvent.click(btn);
    expect(await screen.findByText(/Lien de connexion envoyé à marc/)).toBeInTheDocument();
    expect(sentLinks).toHaveLength(1);
  });
});

describe('invitation', () => {
  it('invite une adresse @lamache.org avec des groupes, refuse les autres adresses', async () => {
    const { sentLinks } = await import('@/lib/api.fake');
    sentLinks.length = 0;
    await open('admin', 'admin');
    const form = await screen.findByRole('form', { name: 'Inviter quelqu’un' });
    await userEvent.type(within(form).getByLabelText('Adresse e-mail'), 'nouvel.arrivant@lamache.org');
    await userEvent.click(within(form).getByLabelText('2PB1.1'));
    await userEvent.click(within(form).getByRole('button', { name: 'Inviter' }));
    expect(await screen.findByText('Invitation envoyée à nouvel.arrivant@lamache.org.')).toBeInTheDocument();
    expect(await screen.findByText(/Invitations en attente \(1\)/)).toBeInTheDocument();
    expect(sentLinks).toEqual(['nouvel.arrivant@lamache.org']);
    await userEvent.click(screen.getByRole('button', { name: /Annuler l’invitation de nouvel/ }));
    expect(await screen.findByText('Invitation annulée.')).toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText('Adresse e-mail'), 'x@gmail.com');
    fireEvent.submit(form);
    expect((await screen.findAllByText(/Seules les adresses @lamache.org/)).length).toBeGreaterThan(1);
  });
});

describe('jour dédié par niveau et « Mes TP uniquement »', () => {
  it('l’onglet du jour change avec le niveau : Lundi, Mardi, Mercredi', async () => {
    await open('prof', 'semainier');
    expect(await screen.findByRole('button', { name: 'Lundi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mardi' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Première' }));
    expect(screen.getByRole('button', { name: 'Mardi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lundi' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Terminale' }));
    expect(screen.getByRole('button', { name: 'Mercredi' })).toBeInTheDocument();
  });
  it('Première : l’heure de technologie commune remplit la première plage de tous les groupes', async () => {
    await openWith('admin', 'semainier', async () => { for (const t of ['timetable_slots', 'sessions'] as const) await api.remove(t, { group_code: ['1PB1.1', '1PB1.2', '1PB2'] }); });
    await userEvent.click(await screen.findByRole('button', { name: 'Première' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mardi' }));
    await userEvent.click(await screen.findByLabelText(/1re heure : Technologie/));
    await waitFor(() => expect((screen.getByLabelText('Activité, 1PB1.1, 07:45') as HTMLSelectElement).value).toBe('lab:Technologie'));
    expect((screen.getByLabelText('Activité, 1PB2, 07:45') as HTMLSelectElement).value).toBe('lab:Technologie');
  });
  it('« Mes TP uniquement » : décochée par défaut dans le semainier, cochée dans le catalogue', async () => {
    window.localStorage.removeItem('parc:cat-mine');
    await open('prof', 'semainier');
    const box = (await screen.findByLabelText('Mes TP uniquement')) as HTMLInputElement;
    expect(box.checked).toBe(false);
    await userEvent.click(box);
    expect(box.checked).toBe(true);
  });
  it('catalogue : « Mes TP uniquement » est cochée par défaut et masque les TP des autres', async () => {
    window.localStorage.removeItem('parc:cat-mine');
    await open('prof', 'catalogue');
    const box = (await screen.findByLabelText('Mes TP uniquement')) as HTMLInputElement;
    expect(box.checked).toBe(true);
    const count = () => Number(/\((\d+)/.exec(screen.getAllByRole('heading', { name: /^Catalogue \(/ })[0].textContent ?? '')?.[1]);
    const mine = count();
    await userEvent.click(box);
    await waitFor(() => expect(count()).toBeGreaterThan(mine));
  });
});

describe('vue d’un autre utilisateur', () => {
  it('un gestionnaire voit l’application comme un enseignant, en lecture seule, et revient à sa vue', async () => {
    await open('admin', 'accueil');
    await screen.findByText('Tableau de bord'); await userEvent.click(document.querySelector('.user-btn')!);
    const sel = await screen.findByLabelText('Voir comme un autre utilisateur') as HTMLSelectElement;
    const prof = [...sel.options].find((o) => /Enseignant/.test(o.textContent ?? ''))!;
    await userEvent.selectOptions(sel, prof.value);
    expect(await screen.findByText(/lecture seule : rien n’est modifié/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Administration' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Revenir à ma vue' }));
    await waitFor(() => expect(screen.queryByText(/lecture seule : rien n’est modifié/)).toBeNull());
  });
  it('un enseignant n’a pas ce choix', async () => {
    await open('prof', 'accueil');
    await screen.findByText('Tableau de bord'); await userEvent.click(document.querySelector('.user-btn')!);
    expect(screen.queryByLabelText('Voir comme un autre utilisateur')).toBeNull();
  });
});

describe('mardi en Première : bloc de 3 h avec un enseignant', () => {
  it('la première plage est reconduite sur les suivantes après l’heure de technologie', async () => {
    await openWith('admin', 'semainier', async () => { for (const t of ['timetable_slots', 'sessions'] as const) await api.remove(t, { group_code: ['1PB1.1', '1PB1.2', '1PB2'] }); });
    await userEvent.click(await screen.findByRole('button', { name: 'Première' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mardi' }));
    await userEvent.click(await screen.findByLabelText(/1re heure : Technologie/));
    await userEvent.click(await screen.findByRole('button', { name: /Bloc de 3 h/ }));
    await waitFor(() => expect((screen.getByLabelText('Activité, 1PB1.1, 08:40') as HTMLSelectElement)).toBeEnabled());
    const opt = [...(screen.getByLabelText('Activité, 1PB1.1, 08:40') as HTMLSelectElement).options].find((o) => o.value.startsWith('lab:REM'))!;
    await userEvent.selectOptions(screen.getByLabelText('Activité, 1PB1.1, 08:40'), opt.value);
    const table = await screen.findByRole('table', { name: /Planning du mardi/ });
    await waitFor(() => {
      const rows = [...table.querySelectorAll('tbody tr')];
      expect(rows).toHaveLength(4);
      expect(rows[3].querySelectorAll('td')[0].textContent).toContain('REM');
      expect(rows[2].querySelectorAll('td')[0].textContent).toContain('REM');
    });
  });
});

describe('mes niveaux uniquement', () => {
  it('le semainier ne propose que les niveaux de l’enseignant, avec une case pour voir les autres', async () => {
    window.localStorage.removeItem('parc:sem-levels');
    await open('prof', 'semainier');
    const box = await screen.findByLabelText('Mes niveaux uniquement') as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(screen.queryByRole('button', { name: 'Seconde' }) && screen.queryByRole('button', { name: 'Première' }) && screen.queryByRole('button', { name: 'Terminale' })).toBeNull();
    await userEvent.click(box);
    expect(screen.getByRole('button', { name: 'Seconde' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Première' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Terminale' })).toBeInTheDocument();
  });
});

describe('mises à jour du site', () => {
  it('une note active s’affiche en pop-up une seule fois par personne', async () => {
    const { iso } = await import('@/lib/dates');
    const { serializeNotes } = await import('@/lib/releaseNotes');
    const d = new Date(); const e = new Date(); e.setDate(e.getDate() + 3);
    await openWith('admin', 'accueil', async () => { await api.upsert('settings', [{ key: 'release_notes', value: serializeNotes([{ id: 'n1', title: 'Nouveau semainier', body: '- Mardi pour la Première', start: iso(d), end: iso(e), enabled: true, rev: 1 }]) }], 'key'); });
    const dlg = await screen.findByRole('dialog', { name: /Nouveau semainier/ });
    expect(dlg).toHaveTextContent('Mardi pour la Première');
    await userEvent.click(screen.getByRole('button', { name: 'Compris' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Nouveau semainier/ })).toBeNull());
    expect(window.localStorage.getItem('parc:note-vue-n1-1')).toBe('1');
  });
  it('un gestionnaire crée une note et voit l’historique dans Administration', async () => {
    await open('admin', 'admin');
    await adminTo('Mises à jour');
    expect(await screen.findByText(/Historique des mises à jour du site/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Nouvelle note' }));
    await userEvent.type(await screen.findByLabelText('Titre'), 'Bienvenue');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('cell', { name: 'Bienvenue' })).toBeInTheDocument();
  });
});

describe('notes sur un TP', () => {
  it('ajoute une note de vigilance depuis le catalogue, la filtre et la supprime', async () => {
    await open('prof', 'catalogue');
    const btns = await screen.findAllByRole('button', { name: /^Noter$/ });
    await userEvent.click(btns[0]);
    const form = await screen.findByRole('form', { name: 'Note sur le TP' });
    await userEvent.type(within(form).getByLabelText('Note'), 'Consigner avant de câbler');
    await userEvent.click(within(form).getByRole('button', { name: 'Ajouter la note' }));
    expect(await screen.findByText('Consigner avant de câbler')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Point de vigilance \(1\)/ })).toBeInTheDocument();
    expect((await api.select('tp_notes'))).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer', hidden: false }));
  });
  it('un lecteur lit les notes sans pouvoir en ajouter', async () => {
    await openWith('lecture', 'catalogue', async () => {});
    expect(screen.queryByRole('button', { name: /^Noter$/ })).toBeNull();
  });
});

describe('accueil personnalisable et notes depuis « Ma semaine »', () => {
  it('masque et réaffiche un bloc, et mémorise le choix', async () => {
    await open('prof', 'accueil');
    expect(await screen.findByRole('region', { name: 'Ma semaine' })).toBeInTheDocument();
    await openHomeEditor();
    await userEvent.click(screen.getByRole('checkbox', { name: /Ma semaine/ }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Ma semaine' })).toBeNull());
    expect(JSON.parse(window.localStorage.getItem('parc:home-layout')!).hidden).toContain('semaine');
    await userEvent.click(screen.getByRole('button', { name: 'Rétablir la disposition par défaut' }));
    expect(await screen.findByRole('region', { name: 'Ma semaine' })).toBeInTheDocument();
  });
  it('un bloc se déplace avec les flèches', async () => {
    await open('prof', 'accueil');
    await openHomeEditor();
    await userEvent.click(screen.getByRole('button', { name: 'Monter Chiffres clés' }));
    const order = JSON.parse(window.localStorage.getItem('parc:home-layout')!).order as string[];
    expect(order.indexOf('kpis')).toBe(order.indexOf('journee') - 1);
  });
  it('« Noter » ouvre les notes du TP dans une fenêtre', async () => {
    await openWith('prof', 'accueil', async () => {
      const me = (await api.select<{ id: string; email: string }>('profiles')).find((p) => p.email === 'collegue@lamache.org') ?? (await api.select<{ id: string; role: string }>('profiles')).find((p) => p.role === 'prof')!;
      const [tp] = await api.insert<{ id: string }>('tps', { title: 'TP du jour', level: 'Seconde', teacher_id: me.id });
      await api.insert('planning_cells', { day: new Date().toISOString().slice(0, 10), group_code: '2PB1.1', part: 'M', seq: 1, tp_id: tp.id, teacher_ids: [me.id], teacher_labels: [] });
    });
    const region = await screen.findByRole('region', { name: 'Ma semaine' });
    const btns = within(region).queryAllByRole('button', { name: 'Noter' });
    expect(btns.length).toBeGreaterThan(0);
    await userEvent.click(btns[0]);
    const dlg = await screen.findByRole('dialog', { name: /Notes du TP/ });
    await userEvent.type(within(dlg).getByLabelText('Note'), 'RAS');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Ajouter la note' }));
    await waitFor(() => expect(within(dlg).getByText('RAS')).toBeInTheDocument());
  });
});

async function openHomeEditor() {
  await screen.findByText('Tableau de bord');
  await userEvent.click(document.querySelector('.user-btn')!);
  await userEvent.click(await screen.findByRole('menuitem', { name: /Personnaliser l’accueil/ }));
  await screen.findByRole('region', { name: 'Personnaliser l’accueil' });
}

describe('fonctions et pictogrammes', () => {
  it('un gestionnaire masque une fonction et ajoute un pictogramme ; le menu suit', async () => {
    await open('admin', 'admin');
    await adminTo('Fonctions et pictogrammes');
    await userEvent.selectOptions(await screen.findByLabelText('Pictogramme de Maintenance'), '🔧');
    await waitFor(async () => expect(JSON.parse(await settingsRaw()).icons.maintenance).toBe('🔧'));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Afficher Achats' }));
    await waitFor(async () => expect(JSON.parse(await settingsRaw()).hidden).toContain('achats'));
    expect((screen.getByRole('checkbox', { name: 'Afficher Accueil' }) as HTMLInputElement).disabled).toBe(true);
  });
});
async function settingsRaw() { return ((await api.select<{ key: string; value: string }>('settings')).find((r) => r.key === 'nav_config')?.value ?? '{}'); }

describe('fonction masquée', () => {
  it('une fonction masquée disparaît du menu, un pictogramme s’affiche devant sa rubrique', async () => {
    await openWith('admin', 'accueil', async () => { await api.upsert('settings', [{ key: 'nav_config', value: JSON.stringify({ hidden: ['occupation'], icons: { planifier: '🛠️' } }) }], 'key'); });
    const nav = await screen.findByRole('navigation', { name: 'Sections' });
    await waitFor(() => expect(nav.textContent).toContain('🛠️'));
    await userEvent.click(within(nav).getByRole('button', { name: 'Planifier' }));
    const sub = await screen.findByRole('navigation', { name: 'Pages de la rubrique' });
    expect(within(sub).queryByRole('button', { name: 'Occupation' })).toBeNull();
    expect(within(sub).getByRole('button', { name: 'Semainier' })).toBeInTheDocument();
  });
});

describe('titre et icône de l’onglet', () => {
  it('le titre du site et l’icône choisis s’appliquent à l’onglet du navigateur', async () => {
    await openWith('admin', 'accueil', async () => { await api.upsert('settings', [{ key: 'site_title', value: 'Atelier MELEC' }, { key: 'site_favicon_url', value: 'https://exemple.fr/icone.png' }], 'key'); });
    await waitFor(() => expect(document.title).toBe('Atelier MELEC'));
    await waitFor(() => expect(document.querySelector<HTMLLinkElement>('link[rel~="icon"]')?.href).toBe('https://exemple.fr/icone.png'));
  });
});

describe('PFMP en parcours Y', () => {
  it('l’option n’apparaît que pour la Terminale', async () => {
    await open('admin', 'admin');
    await adminTo('PFMP');
    expect(await screen.findByRole('button', { name: 'Ajouter' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Parcours Y/)).toBeNull();
    const target = document.querySelector<HTMLSelectElement>('select[name="target"]')!;
    await userEvent.selectOptions(target, 'Terminale');
    expect(await screen.findByLabelText(/Parcours Y/)).toBeInTheDocument();
    await userEvent.selectOptions(target, 'Première');
    await waitFor(() => expect(screen.queryByLabelText(/Parcours Y/)).toBeNull());
  });
});

describe('Google Drive : boutons des champs d’image', () => {
  it('les boutons Drive n’apparaissent qu’une fois l’accès réglé par un gestionnaire', async () => {
    await open('admin', 'admin');
    await adminTo('Apparence');
    await screen.findByLabelText('Logo du site');
    expect(screen.queryByRole('button', { name: /Parcourir le Drive/ })).toBeNull();
    await adminTo('Google Drive');
    await userEvent.type(await screen.findByLabelText(/Identifiant client Google/), 'cid.apps.googleusercontent.com');
    await userEvent.type(screen.getByLabelText(/Clé d’API Google/), 'AIzaTest');
    await userEvent.type(screen.getByLabelText(/Dossier ou Drive partagé/), 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await adminTo('Apparence');
    expect((await screen.findAllByRole('button', { name: /Parcourir le Drive/ })).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText(/Déposer dans le Drive/).length).toBeGreaterThan(0);
  });
});
