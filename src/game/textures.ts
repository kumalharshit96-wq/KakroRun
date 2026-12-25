import * as THREE from 'three';

export interface TextureLibrary {
  road: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  crate: THREE.CanvasTexture;
  barricade: THREE.CanvasTexture;
  slideSign: THREE.CanvasTexture;
  kakraSkin: THREE.CanvasTexture;
  heroShirtBack: THREE.CanvasTexture;
  heroShirtFront: THREE.CanvasTexture;
  babuShirt: THREE.CanvasTexture;
  kakraKingShirt: THREE.CanvasTexture;
  babuKingShirt: THREE.CanvasTexture;
  kakraKingTag: THREE.CanvasTexture;
  babuKingTag: THREE.CanvasTexture;
  shopSigns: THREE.CanvasTexture[];
  contactShadow: THREE.CanvasTexture;
  skyGradient: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function makeRoadTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Warm dusty asphalt base
  ctx.fillStyle = '#5c5956';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle dusty side gradients near curbs
  const leftDust = ctx.createLinearGradient(0, 0, 90, 0);
  leftDust.addColorStop(0, 'rgba(155, 134, 108, 0.55)');
  leftDust.addColorStop(1, 'rgba(155, 134, 108, 0)');
  ctx.fillStyle = leftDust;
  ctx.fillRect(0, 0, 90, 512);

  const rightDust = ctx.createLinearGradient(422, 0, 512, 0);
  rightDust.addColorStop(0, 'rgba(155, 134, 108, 0)');
  rightDust.addColorStop(1, 'rgba(155, 134, 108, 0.55)');
  ctx.fillStyle = rightDust;
  ctx.fillRect(422, 0, 90, 512);

  // Dark tire wear streaks down the 3 lanes
  const laneCenters = [102, 256, 410];
  ctx.fillStyle = 'rgba(42, 39, 37, 0.28)';
  for (const cx of laneCenters) {
    ctx.fillRect(cx - 28, 0, 14, 512);
    ctx.fillRect(cx + 14, 0, 14, 512);
  }

  // Asphalt aggregate speckle noise
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const bright = Math.random() > 0.5 ? 210 : 40;
    const a = 0.04 + Math.random() * 0.07;
    ctx.fillStyle = `rgba(${bright},${bright - 5},${bright - 12},${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp edge lines
  ctx.fillStyle = 'rgba(245, 236, 212, 0.65)';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  // Dashed lane dividers between the 3 lanes (x ≈ 179 and 333)
  ctx.fillStyle = '#f3e9ce';
  for (const divX of [176, 328]) {
    for (let y = 18; y < 512; y += 128) {
      ctx.fillRect(divX, y, 10, 68);
    }
  }

  const tex = finalizeColorTex(c, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSidewalkTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Warm stone tile base
  ctx.fillStyle = '#c8baa2';
  ctx.fillRect(0, 0, 256, 512);

  // Tile grid
  ctx.strokeStyle = 'rgba(92, 78, 60, 0.35)';
  ctx.lineWidth = 3;
  for (let y = 0; y < 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    for (let x = 0; x < 256; x += 64) {
      const shade = ((x / 64 + y / 64) % 2 === 0 ? 12 : -8);
      ctx.fillStyle = shade > 0 ? 'rgba(255,248,230,0.14)' : 'rgba(90,70,50,0.08)';
      ctx.fillRect(x + 2, y + 2, 60, 60);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
  }

  // Painted yellow/charcoal curb stripe along edge
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#eab308' : '#32302d';
    ctx.fillRect(0, y, 22, 64);
  }

  return finalizeColorTex(c, anisotropy, 1, 1);
}

function makeCrateTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#b4773e';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal planks
  for (let y = 0; y < 256; y += 42) {
    ctx.fillStyle = (y / 42) % 2 === 0 ? '#bc8044' : '#a96e37';
    ctx.fillRect(0, y, 256, 40);
    ctx.fillStyle = 'rgba(60, 34, 14, 0.45)';
    ctx.fillRect(0, y + 40, 256, 2);
  }

  // Subtle wood grain
  ctx.strokeStyle = 'rgba(82, 48, 20, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    const gy = Math.random() * 256;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(256, gy + (Math.random() - 0.5) * 6);
    ctx.stroke();
  }

  // Diagonal brace & thick frame border
  ctx.strokeStyle = '#7e4d23';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 234);

  ctx.beginPath();
  ctx.moveTo(22, 22);
  ctx.lineTo(234, 234);
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#8b5628';
  ctx.stroke();

  // Corner nail dots
  ctx.fillStyle = '#2d2926';
  const corners = [
    [22, 22], [234, 22], [22, 234], [234, 234],
    [128, 128],
  ];
  for (const [nx, ny] of corners) {
    ctx.beginPath();
    ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeColorTex(c, anisotropy);
}

function makeBarricadeTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = '#dc2626';
  for (let x = -128; x < 640; x += 92) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x - 16, 128);
    ctx.lineTo(x - 64, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Slight weathered border
  ctx.strokeStyle = 'rgba(30, 30, 30, 0.35)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);

  return finalizeColorTex(c, anisotropy);
}

function makeSlideSignTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;

  // Deep teal signboard matching reference
  const grad = ctx.createLinearGradient(0, 0, 0, 160);
  grad.addColorStop(0, '#1f6a63');
  grad.addColorStop(1, '#124642');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 160);

  // Hazard yellow-black bottom lip
  for (let x = 0; x < 512; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? '#facc15' : '#1e293b';
    ctx.fillRect(x, 142, 32, 18);
  }

  // Crisp inner border
  ctx.strokeStyle = '#99f6e4';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 124);

  // Text
  ctx.fillStyle = '#fefce8';
  ctx.font = '900 72px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('↓ SLIDE ↓', 256, 74);

  return finalizeColorTex(c, anisotropy);
}

function makeKakraTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#368a1e');
  grad.addColorStop(0.5, '#65c428');
  grad.addColorStop(1, '#317e1b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Cucumber stripes
  ctx.fillStyle = 'rgba(189, 245, 118, 0.36)';
  for (let x = 14; x < 256; x += 44) {
    ctx.fillRect(x, 0, 12, 256);
  }

  // Speckles / bumps
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.4 ? 'rgba(217, 255, 160, 0.55)' : 'rgba(22, 82, 18, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, 2 + Math.random() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeColorTex(c, anisotropy);
}

function makeHeroShirtBackTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Navy polo fabric
  ctx.fillStyle = '#183b61';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle fabric weave
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 256; y += 6) {
    ctx.fillRect(0, y, 256, 2);
  }

  // White/yellow back print
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 58px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillText('BABU #1', 128, 108);

  ctx.fillStyle = '#a3e635';
  ctx.font = '800 20px "Barlow Condensed", sans-serif';
  ctx.fillText('AUNXA GAME!', 128, 140);

  // Subtle green stripe
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(58, 156, 140, 6);

  return finalizeColorTex(c, anisotropy);
}

function makeHeroShirtFrontTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#183b61';
  ctx.fillRect(0, 0, 256, 256);

  // Polo collar placket
  ctx.fillStyle = '#0f2744';
  ctx.fillRect(114, 0, 28, 72);
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(128, 28, 4, 0, Math.PI * 2);
  ctx.arc(128, 52, 4, 0, Math.PI * 2);
  ctx.fill();

  // Green chest badge cross (nod to reference clip)
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(148, 86, 40, 12);
  ctx.fillRect(162, 72, 12, 40);

  return finalizeColorTex(c, anisotropy);
}

function makeBabuShirtTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 256, 256);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#1e293b';
  ctx.font = '900 54px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillText('BABU', 128, 114);

  ctx.fillStyle = '#dc2626';
  ctx.font = '800 22px "Barlow Condensed", sans-serif';
  ctx.fillText('KAKRA CHOR', 128, 146);

  return finalizeColorTex(c, anisotropy);
}

function makeBotShirtTexture(
  anisotropy: number,
  bgHex: string,
  stripeHex: string,
  topText: string,
  bottomText: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 3);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 52px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.fillText(topText, 128, 106);

  ctx.fillStyle = '#fef08a';
  ctx.font = '900 30px "Barlow Condensed", sans-serif';
  ctx.fillText(bottomText, 128, 144);

  ctx.fillStyle = stripeHex;
  ctx.fillRect(48, 160, 160, 10);

  return finalizeColorTex(c, anisotropy);
}

function makeBotTagTexture(label: string, bgHex: string, borderHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 72);
  ctx.fillStyle = bgHex;
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  const r = 22;
  ctx.moveTo(10 + r, 8);
  ctx.lineTo(246 - r, 8);
  ctx.quadraticCurveTo(246, 8, 246, 8 + r);
  ctx.lineTo(246, 64 - r);
  ctx.quadraticCurveTo(246, 64, 246 - r, 64);
  ctx.lineTo(10 + r, 64);
  ctx.quadraticCurveTo(10, 64, 10, 64 - r);
  ctx.lineTo(10, 8 + r);
  ctx.quadraticCurveTo(10, 8, 10 + r, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 37);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeShopSignTexture(
  anisotropy: number,
  bg: string,
  text: string,
  fg: string,
  accent: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 84);

  ctx.fillStyle = fg;
  ctx.font = '900 34px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);

  return finalizeColorTex(c, anisotropy);
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(20, 14, 10, 0.58)');
  grad.addColorStop(0.55, 'rgba(20, 14, 10, 0.25)');
  grad.addColorStop(1, 'rgba(20, 14, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeSkyGradientTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#5a94c9');
  grad.addColorStop(0.45, '#a8c8dc');
  grad.addColorStop(0.75, '#e8dbc2');
  grad.addColorStop(1, '#d8c5a0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTextureLibrary(renderer: THREE.WebGLRenderer): TextureLibrary {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const shopSigns = [
    makeShopSignTexture(anisotropy, '#155e47', 'TAJA KAKRA', '#fef08a', '#facc15'),
    makeShopSignTexture(anisotropy, '#991b1b', 'BABU PHARMACY', '#fef2f2', '#fde047'),
    makeShopSignTexture(anisotropy, '#1e3a8a', 'CITY STORE', '#f8fafc', '#38bdf8'),
    makeShopSignTexture(anisotropy, '#b45309', 'CHAI PASAL', '#fffbeb', '#fde68a'),
    makeShopSignTexture(anisotropy, '#0f766e', 'HELMET HOUSE', '#ecfeff', '#2dd4bf'),
    makeShopSignTexture(anisotropy, '#6d28d9', 'JERSEY SHOP', '#f5f3ff', '#facc15'),
  ];

  const lib: TextureLibrary = {
    road: makeRoadTexture(anisotropy),
    sidewalk: makeSidewalkTexture(anisotropy),
    crate: makeCrateTexture(anisotropy),
    barricade: makeBarricadeTexture(anisotropy),
    slideSign: makeSlideSignTexture(anisotropy),
    kakraSkin: makeKakraTexture(anisotropy),
    heroShirtBack: makeHeroShirtBackTexture(anisotropy),
    heroShirtFront: makeHeroShirtFrontTexture(anisotropy),
    babuShirt: makeBabuShirtTexture(anisotropy),
    kakraKingShirt: makeBotShirtTexture(anisotropy, '#15803d', '#bef264', 'KAKRA', 'KING'),
    babuKingShirt: makeBotShirtTexture(anisotropy, '#ea580c', '#fde047', 'BABU', 'KING'),
    kakraKingTag: makeBotTagTexture('KAKRA KING', 'rgba(20,83,45,0.92)', '#4ade80'),
    babuKingTag: makeBotTagTexture('BABU KING', 'rgba(124,45,18,0.92)', '#fb923c'),
    shopSigns,
    contactShadow: makeContactShadowTexture(),
    skyGradient: makeSkyGradientTexture(),
    dispose() {
      this.road.dispose();
      this.sidewalk.dispose();
      this.crate.dispose();
      this.barricade.dispose();
      this.slideSign.dispose();
      this.kakraSkin.dispose();
      this.heroShirtBack.dispose();
      this.heroShirtFront.dispose();
      this.babuShirt.dispose();
      this.kakraKingShirt.dispose();
      this.babuKingShirt.dispose();
      this.kakraKingTag.dispose();
      this.babuKingTag.dispose();
      this.contactShadow.dispose();
      this.skyGradient.dispose();
      this.shopSigns.forEach((s) => s.dispose());
    },
  };

  return lib;
}
