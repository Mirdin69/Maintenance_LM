// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

describe('texte riche des notes', () => {
  it('nettoie le HTML : scripts, événements et liens dangereux retirés, mise en forme gardée', async () => {
    const { sanitizeHtml } = await import('@/lib/richText');
    const out = sanitizeHtml('<h1>Titre</h1><p onclick="x()">Un <b>gras</b> <i>it</i><script>alert(1)</script></p><a href="javascript:alert(1)">mal</a> <a href="https://a.fr">bien</a><iframe src="https://x"></iframe><img src="javascript:x"><img src="https://a.fr/i.png" onerror="x()" data-size="l"><font color="#c0392b">rouge</font><span style="color:red;background:url(x)">non</span><div style="text-align:center">c</div>');
    expect(out).not.toMatch(/script|onclick|onerror|javascript:|iframe|background/i);
    expect(out).toContain('<h2>Titre</h2>');
    expect(out).toContain('<strong>gras</strong>');
    expect(out).toContain('<em>it</em>');
    expect(out).toContain('href="https://a.fr"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('<img src="https://a.fr/i.png" alt="" data-size="l">');
    expect(out).toMatch(/<span style="color: ?(rgb\(192, ?57, ?43\)|#c0392b);?">rouge<\/span>/i);
    expect(out).toMatch(/text-align: ?center/);
    expect(out).toContain('mal');
  });
  it('une image sans taille est moyenne ; seules les tailles petit, moyen, grand existent', async () => {
    const { sanitizeHtml } = await import('@/lib/richText');
    expect(sanitizeHtml('<img src="https://a.fr/i.png">')).toContain('data-size="m"');
    expect(sanitizeHtml('<img src="https://a.fr/i.png" data-size="xxl">')).toContain('data-size="m"');
    expect(sanitizeHtml('<img src="https://a.fr/i.png" data-size="s">')).toContain('data-size="s"');
  });
  it('réduit une grande image sans jamais agrandir', async () => {
    const { fitWithin } = await import('@/lib/richText');
    expect(fitWithin(4000, 3000)).toEqual({ w: 1600, h: 1200 });
    expect(fitWithin(3000, 6000, 1600)).toEqual({ w: 800, h: 1600 });
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
  });
  it('les anciennes notes en texte simple restent lisibles', async () => {
    const { noteHtml } = await import('@/lib/richText');
    expect(noteHtml('Intro <b>\n- un\n- deux')).toBe('<p>Intro &lt;b&gt;</p><ul><li>un</li><li>deux</li></ul>');
    expect(noteHtml('<p>Déjà <u>riche</u></p>')).toBe('<p>Déjà <u>riche</u></p>');
  });
});

describe('mise en forme en style (copier-coller)', () => {
  it('gras, italique, souligné et barré écrits en style deviennent des balises', async () => {
    const { sanitizeHtml } = await import('@/lib/richText');
    expect(sanitizeHtml('<span style="font-weight: bold;">g</span>')).toBe('<strong>g</strong>');
    expect(sanitizeHtml('<span style="font-style: italic; text-decoration: underline">x</span>')).toBe('<u><em>x</em></u>');
    expect(sanitizeHtml('<span style="color:#c0392b;font-weight:700">r</span>')).toMatch(/<span style="color: ?(rgb\(192, ?57, ?43\)|#c0392b);?"><strong>r<\/strong><\/span>/);
  });
});
