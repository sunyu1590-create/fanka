import assert from "node:assert/strict";
import test from "node:test";
import { detectAndSplitMotionPhoto } from "../lib/motion-photo.ts";

function u32be(value) {
  const b = new Uint8Array(4);
  b[0] = (value >>> 24) & 0xff;
  b[1] = (value >>> 16) & 0xff;
  b[2] = (value >>> 8) & 0xff;
  b[3] = value & 0xff;
  return b;
}

function concatBytes(...parts) {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function ascii(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) out[i] = str.charCodeAt(i);
  return out;
}

function isoBox(type, payload = new Uint8Array(0)) {
  const size = 8 + payload.length;
  return concatBytes(u32be(size), ascii(type), payload);
}

function buildFtyp(brand = "mp42", compat = ["isom", "mp42"]) {
  const payload = concatBytes(ascii(brand), u32be(0), ...compat.map(ascii));
  return isoBox("ftyp", payload);
}

function buildMp4({ brand = "mp42", fragmented = false, extraBoxes = 0, payloadBytes = 1400 } = {}) {
  const boxes = [buildFtyp(brand)];
  for (let i = 0; i < extraBoxes; i += 1) {
    boxes.push(isoBox("free", new Uint8Array(4)));
  }
  if (fragmented) {
    boxes.push(isoBox("sidx", new Uint8Array(24)));
    boxes.push(isoBox("moof", new Uint8Array(96)));
    boxes.push(isoBox("mdat", new Uint8Array(payloadBytes)));
  } else {
    boxes.push(isoBox("mdat", new Uint8Array(payloadBytes)));
    boxes.push(isoBox("moov", new Uint8Array(128)));
  }
  return concatBytes(...boxes);
}

function buildApp1Segment(prefix, xmlBytes) {
  const payload = concatBytes(ascii(prefix), xmlBytes);
  const segLen = payload.length + 2;
  return concatBytes(new Uint8Array([0xff, 0xe1, (segLen >> 8) & 0xff, segLen & 0xff]), payload);
}

function buildJpeg({ xmpXml = null, extXmpXml = null, bodyBytes = 1400 } = {}) {
  const segments = [new Uint8Array([0xff, 0xd8])];
  if (xmpXml) {
    segments.push(buildApp1Segment("http://ns.adobe.com/xap/1.0/\0", ascii(xmpXml)));
  }
  if (extXmpXml) {
    const guid = "0123456789ABCDEF0123456789ABCDEF";
    const full = ascii(extXmpXml);
    const half = Math.ceil(full.length / 2);
    const part1 = full.subarray(0, half);
    const part2 = full.subarray(half);
    const hdr1 = concatBytes(ascii(guid), u32be(full.length), u32be(0));
    const hdr2 = concatBytes(ascii(guid), u32be(full.length), u32be(half));
    segments.push(buildApp1Segment("http://ns.adobe.com/xmp/extension/\0", concatBytes(hdr1, part1)));
    segments.push(buildApp1Segment("http://ns.adobe.com/xmp/extension/\0", concatBytes(hdr2, part2)));
  }
  const entropy = new Uint8Array(bodyBytes);
  entropy.fill(0x42);
  // Start of Scan marker + payload + End of Image
  segments.push(new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]));
  segments.push(entropy);
  segments.push(new Uint8Array([0xff, 0xd9]));
  return concatBytes(...segments);
}

function buildHeic({ metaXml = null, bodyBytes = 1400 } = {}) {
  const ftyp = buildFtyp("heic", ["mif1", "heic"]);
  const metaPayload = metaXml
    ? concatBytes(u32be(0), ascii(`<x:xmpmeta>${metaXml}</x:xmpmeta>`))
    : new Uint8Array(32);
  const meta = isoBox("meta", metaPayload);
  const mdat = isoBox("mdat", new Uint8Array(bodyBytes));
  return concatBytes(ftyp, meta, mdat);
}

test("OPPO/OnePlus olive:/opCamera:OLivePhotoOffset JPEG+MP4", async () => {
  const mp4 = buildMp4({ brand: "mp42", payloadBytes: 1500 });
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description olive:OLivePhoto="1" opCamera:OLivePhotoOffset="${mp4.length}" olive:MotionPhotoPresentationTimestampUs="1234567" />
  </rdf:RDF></x:xmpmeta>`;
  const jpg = buildJpeg({ xmpXml: xmp, bodyBytes: 1600 });
  const combined = concatBytes(jpg, mp4);
  const file = new File([combined], "OPPO_OLive.jpg", { type: "image/jpeg" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.ok(res && res.kind === "motion_photo", "expected motion_photo detection");
  assert.equal(res.coverFile.type, "image/jpeg");
  assert.equal(res.motionFile.type, "video/mp4");
  assert.equal(res.presentationTimestampUs, 1234567);

  const coverBytes = new Uint8Array(await res.coverFile.arrayBuffer());
  const motionBytes = new Uint8Array(await res.motionFile.arrayBuffer());
  assert.deepEqual(coverBytes, jpg);
  assert.deepEqual(motionBytes, mp4);
});

test("Google Motion Photo v2 Container:Directory with Primary + GainMap + MotionPhoto + Item:Padding (GainMap before MotionPhoto)", async () => {
  const gainMap = buildJpeg({ bodyBytes: 400 });
  const mp4 = buildMp4({ brand: "isom", payloadBytes: 1600 });
  const paddingBeforeMotion = new Uint8Array(16);
  const paddingAfterMotion = new Uint8Array(24);
  const xmp = `<x:xmpmeta><rdf:RDF><rdf:Description>
    <Container:Directory>
      <rdf:Seq>
        <rdf:li><Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg" /></rdf:li>
        <rdf:li><Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${gainMap.length}" Item:Padding="${paddingBeforeMotion.length}" /></rdf:li>
        <rdf:li><Container:Item Item:Semantic="MotionPhoto" Item:Mime="video/mp4" Item:Length="${mp4.length}" Item:Padding="${paddingAfterMotion.length}" /></rdf:li>
      </rdf:Seq>
    </Container:Directory>
  </rdf:Description></rdf:RDF></x:xmpmeta>`;
  const primary = buildJpeg({ xmpXml: xmp, bodyBytes: 1500 });
  const combined = concatBytes(primary, gainMap, paddingBeforeMotion, mp4, paddingAfterMotion);
  const file = new File([combined], "UltraHDR_Live.jpg", { type: "image/jpeg" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.ok(res && res.kind === "motion_photo", "expected motion_photo detection");
  const coverBytes = new Uint8Array(await res.coverFile.arrayBuffer());
  const motionBytes = new Uint8Array(await res.motionFile.arrayBuffer());
  assert.equal(coverBytes[coverBytes.length - 2], 0xff);
  assert.equal(coverBytes[coverBytes.length - 1], 0xd9);
  assert.deepEqual(coverBytes, concatBytes(primary, gainMap));
  assert.deepEqual(motionBytes, mp4);
});

test("Google Motion Photo v2 Container:Directory with Primary + MotionPhoto + GainMap + Item:Padding (GainMap after MotionPhoto)", async () => {
  const gainMap = buildJpeg({ bodyBytes: 350 });
  const mp4 = buildMp4({ brand: "mp42", payloadBytes: 1600 });
  const motionPadding = new Uint8Array(12);
  const gainMapPadding = new Uint8Array(8);
  const xmp = `<x:xmpmeta><rdf:RDF><rdf:Description>
    <Container:Directory>
      <rdf:Seq>
        <rdf:li><Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg" /></rdf:li>
        <rdf:li><Container:Item Item:Semantic="MotionPhoto" Item:Mime="video/mp4" Item:Length="${mp4.length}" Item:Padding="${motionPadding.length}" /></rdf:li>
        <rdf:li><Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${gainMap.length}" Item:Padding="${gainMapPadding.length}" /></rdf:li>
      </rdf:Seq>
    </Container:Directory>
  </rdf:Description></rdf:RDF></x:xmpmeta>`;
  const primary = buildJpeg({ xmpXml: xmp, bodyBytes: 1500 });
  const combined = concatBytes(primary, mp4, motionPadding, gainMap, gainMapPadding);
  const file = new File([combined], "GainMap_After.jpg", { type: "image/jpeg" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.ok(res && res.kind === "motion_photo", "expected motion_photo detection");
  const coverBytes = new Uint8Array(await res.coverFile.arrayBuffer());
  const motionBytes = new Uint8Array(await res.motionFile.arrayBuffer());
  assert.deepEqual(coverBytes, primary);
  assert.deepEqual(motionBytes, mp4);
});

test("vivo JPEG+MP4 with trailing vendor footer bytes cleanly trimmed", async () => {
  const mp4 = buildMp4({ brand: "mp42", payloadBytes: 1500 });
  const footer = ascii("VIVO_LIVE_PHOTO_END");
  const xmp = `<x:xmpmeta><rdf:RDF><rdf:Description vivo:MicroVideoOffset="${mp4.length + footer.length}" vivo:MicroVideoPresentationTimestampUs="900000" /></rdf:RDF></x:xmpmeta>`;
  const jpg = buildJpeg({ xmpXml: xmp, bodyBytes: 1500 });
  const combined = concatBytes(jpg, mp4, footer);
  const file = new File([combined], "vivo_OriginOS.jpg", { type: "image/jpeg" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.ok(res && res.kind === "motion_photo", "expected motion_photo detection");
  assert.equal(res.presentationTimestampUs, 900000);
  const motionBytes = new Uint8Array(await res.motionFile.arrayBuffer());
  assert.equal(motionBytes.length, mp4.length, "vendor footer must be trimmed");
  assert.deepEqual(motionBytes, mp4);
});

test("HEIC/HEIF (ftyp=heic) + trailing MP4 preserves image/heic cover", async () => {
  const heic = buildHeic({ metaXml: `<rdf:RDF><rdf:Description olive:OliveVideoLength="0" /></rdf:RDF>`, bodyBytes: 1600 });
  const mp4 = buildMp4({ brand: "mp42", payloadBytes: 1500 });
  const footer = ascii("OPLUS");
  const combined = concatBytes(heic, mp4, footer);
  const file = new File([combined], "ColorOS_Live.heic", { type: "image/heic" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.ok(res && res.kind === "motion_photo", "expected HEIC motion_photo detection");
  assert.equal(res.coverFile.type, "image/heic");
  assert.ok(res.coverFile.name.endsWith(".heic"));
  assert.equal(res.motionFile.type, "video/mp4");

  const coverBytes = new Uint8Array(await res.coverFile.arrayBuffer());
  const motionBytes = new Uint8Array(await res.motionFile.arrayBuffer());
  assert.deepEqual(coverBytes, heic);
  assert.deepEqual(motionBytes, mp4);
});

test("Fragmented MP4 (moof + mdat) trailing clip with >64 padding boxes", async () => {
  const jpg = buildJpeg({ bodyBytes: 1500 });
  const fmp4 = buildMp4({ brand: "iso7", fragmented: true, extraBoxes: 70, payloadBytes: 1500 });
  const footer = ascii("LIVE_PHOTO");
  const combined = concatBytes(jpg, fmp4, footer);
  const file = new File([combined], "Fragmented_Live.jpg", { type: "image/jpeg" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.ok(res && res.kind === "motion_photo", "expected fragmented MP4 detection");
  const motionBytes = new Uint8Array(await res.motionFile.arrayBuffer());
  assert.deepEqual(motionBytes, fmp4);
});

test("ExtendedXMP multi-chunk metadata referencing OLivePhoto item", async () => {
  const mp4 = buildMp4({ brand: "av01", payloadBytes: 1400 });
  const extXmp = `<x:xmpmeta><rdf:RDF><rdf:Description><Container:Directory><rdf:Seq>
    <rdf:li Item:Semantic="Primary" Item:Mime="image/jpeg" />
    <rdf:li Item:Semantic="OLivePhoto" Item:Mime="video/mp4" Item:Length="${mp4.length}" />
  </rdf:Seq></Container:Directory></rdf:Description></rdf:RDF></x:xmpmeta>`;
  const jpg = buildJpeg({ extXmpXml: extXmp, bodyBytes: 1400 });
  const combined = concatBytes(jpg, mp4);
  const file = new File([combined], "ExtendedXMP_OLive.jpg", { type: "image/jpeg" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.ok(res && res.kind === "motion_photo", "expected ExtendedXMP OLivePhoto detection");
  const motionBytes = new Uint8Array(await res.motionFile.arrayBuffer());
  assert.deepEqual(motionBytes, mp4);
});

test("Regular static JPEG returns null", async () => {
  const jpg = buildJpeg({ bodyBytes: 2400 });
  const file = new File([jpg], "static_photo.jpg", { type: "image/jpeg" });

  const res = await detectAndSplitMotionPhoto(file);
  assert.equal(res, null);
});
