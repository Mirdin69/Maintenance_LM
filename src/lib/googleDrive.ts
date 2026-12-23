import { shrinkImage } from '@/lib/richText';

/** Réglages de l'accès au Drive partagé du lycée (images des TP et des systèmes) */
export interface DriveConfig { clientId: string; apiKey: string; folderId: string }

/** Réglages complets, ou null tant que l'administrateur ne les a pas renseignés */
export function driveConfig(settings: Record<string, string | undefined>): DriveConfig | null {
  const clientId = (settings.gdrive_client_id ?? '').trim();
  const apiKey = (settings.gdrive_api_key ?? '').trim();
  if (!clientId || !apiKey) return null;
  return { clientId, apiKey, folderId: folderIdOf(settings.gdrive_folder ?? '') };
}

/** Identifiant d'un dossier ou d'un Drive partagé, à partir de son lien ou de l'identifiant seul */
export function folderIdOf(raw: string): string {
  const t = raw.trim();
  const m = t.match(/\/folders\/([\w-]{10,})/) ?? t.match(/[?&]id=([\w-]{10,})/) ?? t.match(/^([\w-]{10,})$/);
  return m ? m[1] : '';
}

/** Lien d'un fichier image du Drive, reconnu et converti en miniature par le site */
export const driveImageLink = (id: string) => `https://drive.google.com/file/d/${id}/view`;

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
/* eslint-disable @typescript-eslint/no-explicit-any */
const G = () => window as any;

const loaded = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  let p = loaded.get(src);
  if (!p) {
    p = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => ok();
      s.onerror = () => { loaded.delete(src); ko(new Error('Google est inaccessible (réseau ou bloqueur de publicités).')); };
      document.head.appendChild(s);
    });
    loaded.set(src, p);
  }
  return p;
}

let token: { value: string; until: number; clientId: string } | null = null;

/** Autorisation Google (fenêtre de connexion au premier usage) : accès limité aux fichiers choisis ou déposés par le site */
export async function driveToken(cfg: DriveConfig): Promise<string> {
  if (token && token.clientId === cfg.clientId && token.until > Date.now() + 30_000) return token.value;
  await loadScript('https://accounts.google.com/gsi/client');
  return new Promise((ok, ko) => {
    const client = G().google.accounts.oauth2.initTokenClient({
      client_id: cfg.clientId,
      scope: SCOPE,
      callback: (r: { access_token?: string; expires_in?: number; error?: string }) => {
        if (!r.access_token) return ko(new Error(r.error === 'access_denied' ? 'Connexion à Google refusée.' : 'Connexion à Google impossible.'));
        token = { value: r.access_token, until: Date.now() + (r.expires_in ?? 3000) * 1000, clientId: cfg.clientId };
        ok(r.access_token);
      },
      error_callback: () => ko(new Error('Fenêtre de connexion Google fermée.')),
    });
    client.requestAccessToken();
  });
}

/** Fenêtre de choix d'une image dans le Drive (ouverte sur le dossier ou Drive partagé réglé) ; rend le lien, ou null si annulé */
export async function pickDriveImage(cfg: DriveConfig): Promise<string | null> {
  const access = await driveToken(cfg);
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise<void>((ok) => G().gapi.load('picker', () => ok()));
  const gp = G().google.picker;
  return new Promise((ok) => {
    const view = new gp.DocsView(gp.ViewId.DOCS_IMAGES).setIncludeFolders(true).setSelectFolderEnabled(false).setEnableDrives(true);
    if (cfg.folderId) view.setParent(cfg.folderId);
    new gp.PickerBuilder()
      .addView(view)
      .enableFeature(gp.Feature.SUPPORT_DRIVES)
      .setOAuthToken(access)
      .setDeveloperKey(cfg.apiKey)
      .setLocale('fr')
      .setCallback((d: any) => {
        if (d.action === gp.Action.PICKED && d.docs?.[0]?.id) ok(driveImageLink(d.docs[0].id));
        else if (d.action === gp.Action.CANCEL) ok(null);
      })
      .build()
      .setVisible(true);
  });
}

/** Corps d'un envoi « multipart » vers l'API Drive : description JSON puis contenu du fichier */
export function multipartBody(meta: object, file: Blob, boundary: string): Blob {
  return new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${boundary}\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
    file,
    `\r\n--${boundary}--`,
  ]);
}

/** Dépose une image (réduite à 1600 px) dans le dossier ou Drive partagé réglé, l'ouvre à « toute personne ayant le lien » et rend son lien */
export async function uploadDriveImage(cfg: DriveConfig, file: File): Promise<{ link: string; shared: boolean }> {
  if (!cfg.folderId) throw new Error('Aucun dossier du Drive partagé n’est réglé (Administration > Google Drive).');
  const access = await driveToken(cfg);
  const small = await shrinkImage(file);
  const boundary = `parc${crypto.randomUUID()}`;
  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipartBody({ name: small.name, parents: [cfg.folderId] }, small, boundary),
  });
  if (!res.ok) throw new Error(res.status === 404 || res.status === 403 ? 'Dépôt refusé : vérifiez l’accès au dossier du Drive partagé.' : `Dépôt dans le Drive impossible (erreur ${res.status}).`);
  const { id } = (await res.json()) as { id: string };
  const perm = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/permissions?supportsAllDrives=true`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  });
  return { link: driveImageLink(id), shared: perm.ok };
}
