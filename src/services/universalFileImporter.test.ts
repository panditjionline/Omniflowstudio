import test from 'node:test';
import assert from 'node:assert/strict';
import {
  importCsvToBlueprint,
  importRasterBytesToAsset,
  importSrtOrVttToBlueprint,
  importSvgAsset,
  importTxtOrMdToBlueprint,
  importUniversalFile,
  injectVisualAssetIntoBlueprintJson,
  parseCsvMatrixStrict,
  sanitizeSvgMarkupStrict,
  validateRasterImageBinary,
} from './universalFileImporter';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { resolveBlueprintAssetLibraryShots } from './blueprintContractSanitizer';
import { parseAndValidatePresetJson } from './cinemaStyleStore';

function buildMinimalPngBytes(width: number, height: number, colorType = 6): Uint8Array {
  const buf = new Uint8Array(33);
  // PNG 8-byte signature
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false); // IHDR length
  buf.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  buf[24] = 8; // bit depth
  buf[25] = colorType; // 6 = RGBA
  return buf;
}

function buildMinimalWebpVp8xBytes(width: number, height: number, hasAlpha = true): Uint8Array {
  const buf = new Uint8Array(30);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  const view = new DataView(buf.buffer);
  view.setUint32(4, 22, true);
  buf.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  buf.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  view.setUint32(16, 10, true);
  buf[20] = hasAlpha ? 0x10 : 0x00;
  const wm1 = width - 1;
  const hm1 = height - 1;
  buf[24] = wm1 & 0xff;
  buf[25] = (wm1 >> 8) & 0xff;
  buf[26] = (wm1 >> 16) & 0xff;
  buf[27] = hm1 & 0xff;
  buf[28] = (hm1 >> 8) & 0xff;
  buf[29] = (hm1 >> 16) & 0xff;
  return buf;
}

test('1. TXT & MD importer splits paragraphs cleanly, strips markdown syntax, and emits valid JSON blueprint', () => {
  const md = `# Morning Discipline\n\n## Wake Up Early\nStart your **day** with *clarity* and [focus](https://example.com).\n\n- Drink warm water.\n- Plan three priorities before checking notifications.\n`;
  const res = importTxtOrMdToBlueprint(md, 'discipline.md', 'md');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.preset.presetName, 'Morning Discipline');
  assert.ok(res.shotCount >= 2);
  const firstShot = res.preset.shots?.[0];
  assert.ok(firstShot);
  assert.equal(firstShot.title, 'Wake Up Early');
  assert.ok(!firstShot.narration.includes('**'));
  assert.ok(!firstShot.narration.includes('https://example.com'));
  assert.ok((firstShot.durationSec || 0) >= 1.8);
  assert.equal(firstShot.captionText, firstShot.narration);

  const schemaCheck = validateAndAutoFixBlueprint(res.preset);
  assert.equal(schemaCheck.ok, true);
  assert.equal(schemaCheck.errors.length, 0);

  // Confirm round-trip through StudioPresetBar validator
  const presetCheck = parseAndValidatePresetJson(JSON.stringify(res.preset));
  assert.equal(presetCheck.ok, true);
});

test('2. TXT importer rejects empty or binary-polluted text files', () => {
  const emptyRes = importTxtOrMdToBlueprint('   \n  ', 'empty.txt', 'txt');
  assert.equal(emptyRes.ok, false);

  const binaryRes = importTxtOrMdToBlueprint('hello\u0000world', 'fake.txt', 'txt');
  assert.equal(binaryRes.ok, false);
});

test('3. CSV importer maps columns (title,narration,duration,mood), quotes & newlines into sequential shots', () => {
  const csv = `\uFEFFtitle,narration,duration,mood,speaker\n"Opening ""Hook""","Line one,\nwith comma",4.5s,dramatic_night,female\n"Core Lesson",Stay consistent every day.,00:06,serene_flute,male\n`;
  const res = importCsvToBlueprint(csv, 'episode_batch.csv');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.shotCount, 2);
  const shots = res.preset.shots || [];
  assert.equal(shots[0].title, 'Opening "Hook"');
  assert.equal(shots[0].narration, 'Line one,\nwith comma');
  assert.equal(shots[0].durationSec, 4.5);
  assert.equal(shots[0].lightingMood, 'dramatic_night');
  assert.equal(shots[0].speaker, 'female');

  assert.equal(shots[1].title, 'Core Lesson');
  assert.equal(shots[1].durationSec, 6);
  assert.equal(shots[1].audioMood, 'vedic_tanpura');
  assert.equal(shots[1].speaker, 'male');

  const schemaCheck = validateAndAutoFixBlueprint(res.preset);
  assert.equal(schemaCheck.ok, true);
  assert.equal(schemaCheck.errors.length, 0);
});

test('4. CSV parser strictly rejects malformed quotes and missing text columns', () => {
  const unclosedQuote = parseCsvMatrixStrict('title,narration\n"Broken,Hello');
  assert.equal(unclosedQuote.ok, false);

  const trailingGarbage = parseCsvMatrixStrict('title,narration\n"Foo"bar,Hello');
  assert.equal(trailingGarbage.ok, false);

  const missingTextCol = importCsvToBlueprint('id,score\n1,99\n', 'bad_cols.csv');
  assert.equal(missingTextCol.ok, false);

  const headerOnly = importCsvToBlueprint('title,narration,duration\n', 'header_only.csv');
  assert.equal(headerOnly.ok, false);
});

test('5. SRT & VTT importer parses exact timestamps, strips cue HTML, and extracts speaker dialogueTurns', () => {
  const vtt = `\uFEFFWEBVTT - Sample Episode\n\nNOTE Internal comment block to ignore\n\n00:00:00.500 --> 00:00:04.500 align:start position:10%\n<v Swara><i>Namaste</i>! Welcome to today's lesson.</v>\n\n00:00:04.500 --> 00:00:09.000\nMadhur: <c.gold>Let us break down</c> the key insight.\n\n00:00:12.000 --> 00:00:10.000\nInverted broken cue should be skipped cleanly\n\n00:00:12.000 --> 00:00:12.800\nShort cue clamped safely.\n`;
  const res = importSrtOrVttToBlueprint(vtt, 'captions.vtt', 'vtt');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.shotCount, 3);
  const shots = res.preset.shots || [];
  assert.equal(shots[0].durationSec, 4);
  assert.equal(shots[0].captionText, "Namaste! Welcome to today's lesson.");
  assert.equal(shots[0].speaker, 'female');
  assert.equal(shots[0].dialogueTurns?.[0]?.speaker, 'female');
  assert.equal(shots[0].dialogueTurns?.[0]?.speakerCharacterId, 'swara');

  assert.equal(shots[1].durationSec, 4.5);
  assert.equal(shots[1].captionText, 'Let us break down the key insight.');
  assert.equal(shots[1].speaker, 'male');

  // Short cue (0.8s >= unified contract minimum 0.5s) is preserved without forced stretching
  assert.equal(shots[2].durationSec, 0.8);
  assert.ok(res.warnings.length >= 1);

  const srt = `1\n00:00:01,000 --> 00:00:04,500\n<b>First</b> line\nsecond line\n\n2\n00:00:05,000 --> 00:00:08,000\nSecond cue\n`;
  const srtRes = importSrtOrVttToBlueprint(srt, 'sub.srt', 'srt');
  assert.equal(srtRes.ok, true);
  if (srtRes.ok) {
    assert.equal(srtRes.shotCount, 2);
    assert.equal(srtRes.preset.shots?.[0].durationSec, 3.5);
    assert.equal(srtRes.preset.shots?.[0].captionText, 'First line second line');
  }

  const corruptSrt = importSrtOrVttToBlueprint('not a subtitle file at all', 'bad.srt', 'srt');
  assert.equal(corruptSrt.ok, false);
});

test('6. SVG sanitizer strips XSS/XXE/external SSRF refs while preserving safe gradients & shapes', () => {
  const maliciousSvg = `<?xml version="1.0"?>
<!DOCTYPE svg [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
<svg viewBox="0 0 320 180" onload="alert(1)">
  <defs>
    <linearGradient id="goldGrad"><stop offset="0%" stop-color="#F59E0B"/></linearGradient>
    <style>@import url(https://evil.test/x.css); .box { fill: url(#goldGrad); background: url(https://evil.test/track.png); }</style>
  </defs>
  <script>fetch('https://evil.test')</script>
  <foreignObject width="100" height="100"><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(2)"/></body></foreignObject>
  <a xlink:href="javascript:alert(3)"><rect class="box" x="10" y="10" width="120" height="80" onclick="steal()" /></a>
  <image href="https://evil.test/pixel.png" width="10" height="10"/>
  <use href="#goldGrad"/>
</svg>`;

  const clean = sanitizeSvgMarkupStrict(maliciousSvg);
  assert.equal(clean.ok, true);
  if (!clean.ok) return;

  assert.ok(!/<script/i.test(clean.svg));
  assert.ok(!/<foreignObject/i.test(clean.svg));
  assert.ok(!/<!DOCTYPE|<!ENTITY/i.test(clean.svg));
  assert.ok(!/\bon(?:load|click|error)=/i.test(clean.svg));
  assert.ok(!/javascript:/i.test(clean.svg));
  assert.ok(!/https:\/\/evil\.test/i.test(clean.svg));
  assert.ok(clean.svg.includes('url(#goldGrad)'));
  assert.ok(clean.svg.includes('href="#goldGrad"'));
  assert.ok(clean.svg.includes('width="320"') && clean.svg.includes('height="180"'));
  assert.ok(clean.warnings.length >= 4);

  const htmlDisguise = sanitizeSvgMarkupStrict('<!DOCTYPE html><html><body>hi</body></html>');
  assert.equal(htmlDisguise.ok, false);

  const assetRes = importSvgAsset(maliciousSvg, 'Hero Badge.svg');
  assert.equal(assetRes.ok, true);
  if (assetRes.ok) {
    assert.equal(assetRes.vaultItem.category, 'props');
    const mediaDep = assetRes.vaultItem.mediaDeps?.[assetRes.mediaKey];
    assert.ok(mediaDep && typeof mediaDep === 'object' && mediaDep.svg);
    assert.equal(assetRes.propSpec.customShapes?.[0]?.src, `#/assetLibrary/media/${assetRes.mediaKey}`);
  }
});

test('7. PNG & WebP importer validates magic bytes, rejects spoofed binaries, and emits overlay/background layer coordinates', () => {
  const pngBytes = buildMinimalPngBytes(640, 320, 6);
  const webpBytes = buildMinimalWebpVp8xBytes(1080, 1920, true);

  const pngCheck = validateRasterImageBinary(pngBytes, 'png');
  assert.equal(pngCheck.ok, true);
  if (pngCheck.ok) {
    assert.equal(pngCheck.width, 640);
    assert.equal(pngCheck.height, 320);
    assert.equal(pngCheck.hasAlpha, true);
  }

  const webpCheck = validateRasterImageBinary(webpBytes, 'webp');
  assert.equal(webpCheck.ok, true);
  if (webpCheck.ok) {
    assert.equal(webpCheck.width, 1080);
    assert.equal(webpCheck.height, 1920);
    assert.equal(webpCheck.hasAlpha, true);
  }

  // Spoofed plain text masquerading as PNG must fail
  const fakePngBytes = new TextEncoder().encode('This is plain text pretending to be PNG');
  const spoofCheck = validateRasterImageBinary(fakePngBytes, 'png');
  assert.equal(spoofCheck.ok, false);

  const overlayAsset = importRasterBytesToAsset(pngBytes, 'cutout-hero.png', 'png', {
    visualPlacement: { role: 'overlay', x: 0.25, y: 0.6, w: 0.4, opacity: 0.9 },
  });
  assert.equal(overlayAsset.ok, true);
  if (!overlayAsset.ok) return;
  assert.equal(overlayAsset.layerSpec.zDepth, 55);
  assert.equal(overlayAsset.layerSpec.x, 0.25);
  assert.equal(overlayAsset.layerSpec.y, 0.6);
  assert.equal(overlayAsset.layerSpec.opacity, 0.9);
  assert.equal(overlayAsset.layerSpec.fit, 'contain');

  const bgAsset = importRasterBytesToAsset(webpBytes, 'temple-backdrop.webp', 'webp', {
    visualPlacement: { role: 'background' },
  });
  assert.equal(bgAsset.ok, true);
  if (!bgAsset.ok) return;
  assert.equal(bgAsset.layerSpec.zDepth, -10);
  assert.equal(bgAsset.layerSpec.w, 1);
  assert.equal(bgAsset.layerSpec.h, 1);
  assert.equal(bgAsset.layerSpec.fit, 'cover');
});

test('8. Visual asset injects cleanly into blueprint JSON, passes strict schema validator, and resolves media refs', async () => {
  const scriptRes = importTxtOrMdToBlueprint('Shot one text.\nShot two text.', 'story.txt', 'txt');
  assert.equal(scriptRes.ok, true);
  if (!scriptRes.ok) return;

  const pngBytes = buildMinimalPngBytes(400, 400, 6);
  const pngAsset = await importUniversalFile({
    name: 'logo_cutout.png',
    type: 'image/png',
    size: pngBytes.byteLength,
    text: async () => '',
    arrayBuffer: async () => {
      const ab = new ArrayBuffer(pngBytes.byteLength);
      new Uint8Array(ab).set(pngBytes);
      return ab;
    },
  });
  assert.equal(pngAsset.ok, true);
  if (!pngAsset.ok || pngAsset.kind !== 'visual_asset') return;

  const injected = injectVisualAssetIntoBlueprintJson({
    currentJsonText: JSON.stringify(scriptRes.preset),
    asset: pngAsset,
    placement: { role: 'overlay', x: 0.72, y: 0.35, w: 0.3, targetShot: 'current' },
    activeShotIndex: 1,
  });
  assert.equal(injected.ok, true);
  if (!injected.ok) return;
  assert.deepEqual(injected.targetShotIndices, [1]);

  const check = validateAndAutoFixBlueprint(injected.nextJsonText);
  assert.equal(check.ok, true);
  assert.equal(check.errors.length, 0);

  const parsed = JSON.parse(injected.nextJsonText) as {
    assetLibrary?: { media?: Record<string, { dataUri?: string }> };
    shots?: Array<{ layers?: Array<{ imageUrl?: string; zDepth?: number }> }>;
  };
  const resolvedShots = resolveBlueprintAssetLibraryShots(
    (parsed.shots || []) as never[],
    parsed.assetLibrary as never,
  );
  assert.equal(resolvedShots[0].layers?.length || 0, 0);
  assert.ok(resolvedShots[1].layers?.[0]?.imageUrl?.startsWith('data:image/png;base64,'));
  assert.equal(resolvedShots[1].layers?.[0]?.zDepth, 55);
});
