import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { folderIdOf } from '@/lib/googleDrive';

/** Accès au Drive partagé du lycée : « Parcourir le Drive » et « Déposer dans le Drive » sur les champs d'image */
export default function DriveAdmin() {
  const { settings } = useStore();
  const act = useAct();
  const [clientId, setClientId] = useState(settings.gdrive_client_id ?? '');
  const [apiKey, setApiKey] = useState(settings.gdrive_api_key ?? '');
  const [folder, setFolder] = useState(settings.gdrive_folder ?? '');
  const folderId = folderIdOf(folder);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (folder.trim() && !folderId) return void act(() => Promise.reject(new Error('Lien ou identifiant de dossier non reconnu.')));
    void act(() => api.upsert('settings', [
      { key: 'gdrive_client_id', value: clientId.trim() },
      { key: 'gdrive_api_key', value: apiKey.trim() },
      { key: 'gdrive_folder', value: folderId },
    ], 'key'), { ok: clientId.trim() && apiKey.trim() ? 'Accès au Drive enregistré : les champs d’image proposent le Drive.' : 'Accès au Drive désactivé.', tables: ['settings'] });
  };

  return (
    <section className="panel stack">
      <h2>Google Drive (images)</h2>
      <p className="muted">Une fois réglé, chaque champ d’image (TP, systèmes, outils, pannes, logos) propose « Parcourir le Drive » pour choisir une image du Drive partagé, et « Déposer dans le Drive » pour y envoyer une image. Chaque personne se connecte avec son compte Google ; le site ne voit que les images choisies ou déposées.</p>
      <form className="stack" onSubmit={submit} aria-label="Accès au Drive">
        <label className="f"><span className="lab">Identifiant client Google (OAuth)</span><input className="in" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="123456789-abc….apps.googleusercontent.com" /></label>
        <label className="f"><span className="lab">Clé d’API Google (Picker)</span><input className="in" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="AIza…" /></label>
        <label className="f"><span className="lab">Dossier ou Drive partagé des images (lien ou identifiant)</span><input className="in" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" />
          <span className="muted small">{folderId ? `Identifiant reconnu : ${folderId}` : 'Sans dossier, « Déposer dans le Drive » n’est pas proposé ; « Parcourir » s’ouvre sur « Mon Drive ».'}</span></label>
        <div className="actions"><button className="btn" type="submit">Enregistrer</button></div>
      </form>
      <h3>Mise en place (une seule fois, dans la console Google Cloud)</h3>
      <ol>
        <li>Sur <b>console.cloud.google.com</b>, créez un projet (par exemple « Parc MELEC »), avec le compte Google du lycée de préférence.</li>
        <li><b>API et services &gt; Bibliothèque</b> : activez <b>Google Drive API</b> et <b>Google Picker API</b>.</li>
        <li><b>Écran de consentement OAuth</b> : type « Interne » si le lycée a Google Workspace (sinon « Externe » en test, avec les adresses des enseignants). Ajoutez l’étendue <code>…/auth/drive.file</code>.</li>
        <li><b>Identifiants &gt; Créer &gt; ID client OAuth</b>, type « Application Web ». Dans « Origines JavaScript autorisées », ajoutez <code>{origin}</code>. Copiez l’identifiant client ci-dessus.</li>
        <li><b>Identifiants &gt; Créer &gt; Clé d’API</b>. Limitez-la aux API Picker et Drive, et aux sites web <code>{origin}/*</code>. Copiez-la ci-dessus.</li>
        <li>Collez le lien du dossier du Drive partagé (clic droit sur le dossier &gt; Partager &gt; Copier le lien). Les enseignants doivent pouvoir y ajouter des fichiers (rôle « Contributeur » au moins).</li>
      </ol>
      <p className="muted small">Ces valeurs ne sont pas secrètes : l’identifiant client et la clé d’API sont faits pour figurer dans une page web, et leur usage est limité à l’adresse du site par les restrictions ci-dessus.</p>
    </section>
  );
}
