import { describe, expect, it } from 'vitest';
import { driveConfig, driveImageLink, folderIdOf, multipartBody } from '../src/lib/googleDrive';
import { imageSrc } from '../src/lib/images';

describe('Google Drive', () => {
  it('reconnaît l’identifiant d’un dossier à partir de son lien', () => {
    expect(folderIdOf('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=sharing')).toBe('1AbCdEfGhIjKlMnOp');
    expect(folderIdOf('https://drive.google.com/drive/u/0/folders/0ABCdefghijk')).toBe('0ABCdefghijk');
    expect(folderIdOf('1AbCdEfGhIjKlMnOp')).toBe('1AbCdEfGhIjKlMnOp');
    expect(folderIdOf('n’importe quoi')).toBe('');
    expect(folderIdOf('')).toBe('');
  });
  it('n’active le Drive que si l’identifiant client et la clé sont réglés', () => {
    expect(driveConfig({})).toBeNull();
    expect(driveConfig({ gdrive_client_id: 'x.apps.googleusercontent.com' })).toBeNull();
    expect(driveConfig({ gdrive_client_id: ' c ', gdrive_api_key: ' k ', gdrive_folder: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp' })).toEqual({ clientId: 'c', apiKey: 'k', folderId: '1AbCdEfGhIjKlMnOp' });
  });
  it('le lien d’une image du Drive devient une miniature affichable', () => {
    expect(imageSrc(driveImageLink('1AbCdEfGhIjKlMnOp'))).toBe('https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOp&sz=w800');
  });
  it('construit l’envoi multipart : description, puis fichier', async () => {
    const b = multipartBody({ name: 'a.png', parents: ['F'] }, new Blob(['xyz'], { type: 'image/png' }), 'BND');
    const t = await b.text();
    expect(t).toContain('--BND\r\nContent-Type: application/json');
    expect(t).toContain('{"name":"a.png","parents":["F"]}');
    expect(t).toContain('Content-Type: image/png\r\n\r\nxyz');
    expect(t.endsWith('--BND--')).toBe(true);
  });
});
